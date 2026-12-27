import crypto from "node:crypto";
import { getDb, schema } from "@/db";
import { renderDraft, DRAFT_TYPES, type DraftInputs, type DraftType } from "@/lib/drafts";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { consumeRateLimit } from "@/lib/security/throttle";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import type { Permission } from "@/lib/access/rbac";
import { agentMay, type AgentContext } from "./auth";
import { capTable, companyView, deadlines, getDraft, listCompanies, listDrafts, shareLedger, type CompanyRow } from "./data";
import type { AgentScope } from "./oauth";

/**
 * Model Context Protocol server for Stakethread, stateless over Streamable HTTP (JSON responses, no SSE).
 * Dual-era: answers legacy clients that open with `initialize` (2024-11-05 … 2025-11-25) and modern clients that
 * send their version in `_meta` on every request (2026-07-28).
 *
 * The assistant can read; the only thing it can write is a draft board paper, and only when the person ticked
 * "drafting" when they connected. It can never file, sign, approve, delete or change the cap table.
 */

export const MODERN_VERSIONS = ["2026-07-28"];
export const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const SUPPORTED_VERSIONS = [...MODERN_VERSIONS, ...LEGACY_VERSIONS];
const SERVER_INFO = { name: "stakethread", title: "Stakethread", version: "1.0.0" };
const META_VERSION = "io.modelcontextprotocol/protocolVersion";

export const INSTRUCTIONS =
  "Stakethread is the equity and company-secretarial record for Indian private companies and their CA/CS firms: cap tables, the share ledger, " +
  "statutory deadlines (MCA/ROC, tax, labour) and secretarial drafts. Start with list_companies, then pass a company's slug to the other tools. " +
  "Amounts are in rupees. Everything you can see is limited to the organisation the person connected. " +
  "You cannot file, sign, approve or change records. draft_board_paper only saves a draft that a qualified CA/CS must review in Stakethread; " +
  "say so to the person and share the review link. Nothing here is legal advice.";

type Json = Record<string, unknown>;
interface Tool {
  name: string;
  title: string;
  description: string;
  scope: AgentScope;
  /** A permission the person needs on top of what the scope stands for. */
  permission?: Permission;
  readOnly: boolean;
  inputSchema: Json;
  run: (ctx: AgentContext, args: Json, env: { base: string }) => Promise<unknown>;
}

const companyArg = { type: "string", description: "Company slug from list_companies (the exact company name also works)." };

export class ToolError extends Error {}

async function companiesFor(ctx: AgentContext): Promise<CompanyRow[]> {
  const all = await listCompanies(ctx.firmId);
  return ctx.allowedStartupIds ? all.filter((c) => ctx.allowedStartupIds!.has(c.id)) : all;
}

async function resolveCompany(ctx: AgentContext, ref: unknown): Promise<CompanyRow> {
  const want = typeof ref === "string" ? ref.trim().toLowerCase() : "";
  if (!want) throw new ToolError("Pass `company`: a slug from list_companies.");
  const found = (await companiesFor(ctx)).find((c) => c.slug === want || c.name.toLowerCase() === want);
  if (!found) throw new ToolError(`No company "${String(ref).slice(0, 80)}" in ${ctx.firmName}. Call list_companies to see the slugs.`);
  return found;
}

/** Cap table and ledger reads go on the company's audit trail, at most once per connection per company every 10 minutes. */
async function auditRead(ctx: AgentContext, company: CompanyRow, what: string) {
  const gate = await consumeRateLimit(`agentread:${ctx.credentialId}:${company.id}:${what}`, 1, 10 * 60_000);
  if (!gate.allowed) return;
  await appendAuditEntry({
    startupId: company.id,
    startupSlug: company.slug,
    actor: ctx.actor,
    action: "agent.read",
    resourceType: "startup",
    resourceId: company.id,
    summary: `${ctx.clientName} read the ${what} of ${company.name} for ${ctx.userName}`,
    metadata: { via: ctx.via, credentialId: ctx.credentialId, what },
    silentRealtime: true,
  }).catch(() => undefined);
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export const TOOLS: Tool[] = [
  {
    name: "list_companies",
    title: "List companies",
    description: "Companies in the connected organisation, with CIN, stage, sector and authorised capital.",
    scope: "companies:read",
    readOnly: true,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (ctx) => ({ organisation: ctx.firmName, companies: (await companiesFor(ctx)).map(companyView) }),
  },
  {
    name: "get_cap_table",
    title: "Get cap table",
    description:
      "Current cap table of one company: every holder and instrument (equity, CCPS, ESOP, CCD, SAFE…), shares, vested shares, " +
      "percent of issued capital and fully diluted. Read-only.",
    scope: "captable:read",
    readOnly: true,
    inputSchema: { type: "object", properties: { company: companyArg }, required: ["company"], additionalProperties: false },
    run: async (ctx, args) => {
      const c = await resolveCompany(ctx, args.company);
      await auditRead(ctx, c, "cap table");
      return capTable(c);
    },
  },
  {
    name: "get_share_ledger",
    title: "Get share ledger",
    description: "The securities ledger of one company, oldest first: allotments, transfers, ESOP grants and exercises, buy-backs. Read-only.",
    scope: "captable:read",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: { company: companyArg, limit: { type: "integer", minimum: 1, maximum: 5000, description: "Most recent N events (default 500)." } },
      required: ["company"],
      additionalProperties: false,
    },
    run: async (ctx, args) => {
      const c = await resolveCompany(ctx, args.company);
      await auditRead(ctx, c, "share ledger");
      const all = await shareLedger(c);
      const n = typeof args.limit === "number" && args.limit > 0 ? Math.min(5000, Math.floor(args.limit)) : 500;
      return { company: all.company, total: all.data.length, data: all.data.slice(-n) };
    },
  },
  {
    name: "list_deadlines",
    title: "List compliance deadlines",
    description:
      "Statutory deadlines across the organisation's companies (MCA/ROC forms, income tax, GST, TDS, labour), soonest first, with authority, " +
      "status and penalty risk. Filter to one company or the next N days.",
    scope: "compliance:read",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        company: { type: "string", description: "Optional company slug or name." },
        within_days: { type: "integer", minimum: 1, maximum: 730, description: "Only deadlines due in the next N days (overdue ones are included)." },
        include_filed: { type: "boolean", description: "Also return deadlines already filed." },
      },
      additionalProperties: false,
    },
    run: async (ctx, args) => {
      const name = args.company ? (await resolveCompany(ctx, args.company)).name : null;
      const allowedNames = ctx.allowedStartupIds ? new Set((await companiesFor(ctx)).map((c) => c.name.toLowerCase())) : null;
      const rows = await deadlines(ctx.firmId, {
        includeFiled: args.include_filed === true,
        companyName: name,
        withinDays: typeof args.within_days === "number" ? Math.floor(args.within_days) : null,
      });
      const data = allowedNames ? rows.filter((d) => allowedNames.has(d.company.toLowerCase())) : rows;
      return { today: new Date().toISOString().slice(0, 10), count: data.length, data: data.slice(0, 300) };
    },
  },
  {
    name: "list_drafts",
    title: "List secretarial drafts",
    description: "Board notices, resolutions, minutes and filing checklists drafted for one company, with their review status.",
    scope: "compliance:read",
    permission: "drafts:read",
    readOnly: true,
    inputSchema: { type: "object", properties: { company: companyArg }, required: ["company"], additionalProperties: false },
    run: async (ctx, args) => {
      const c = await resolveCompany(ctx, args.company);
      return { company: c.slug, drafts: await listDrafts(c) };
    },
  },
  {
    name: "get_draft",
    title: "Read a draft",
    description: "The full text of one secretarial draft.",
    scope: "compliance:read",
    permission: "drafts:read",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: { company: companyArg, draft_id: { type: "string", description: "id from list_drafts" } },
      required: ["company", "draft_id"],
      additionalProperties: false,
    },
    run: async (ctx, args) => {
      const c = await resolveCompany(ctx, args.company);
      const d = await getDraft(c, str(args.draft_id, 64));
      if (!d) throw new ToolError("No such draft for this company.");
      return d;
    },
  },
  {
    name: "draft_board_paper",
    title: "Draft a board paper for review",
    description:
      "Saves a DRAFT board notice, board resolution, shareholder resolution, minutes skeleton or MCA filing checklist for one company, " +
      "from Stakethread's templates. It is never filed, signed or approved: a qualified CA/CS reviews it in Stakethread. " +
      "Needs the drafting permission the person can tick when connecting.",
    scope: "drafts:write",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        company: companyArg,
        type: { type: "string", enum: DRAFT_TYPES.map((t) => t.value), description: DRAFT_TYPES.map((t) => `${t.value}: ${t.label}`).join("; ") },
        meeting_date: { type: "string", description: "e.g. 2026-12-20" },
        meeting_time: { type: "string" },
        venue: { type: "string" },
        chair: { type: "string" },
        agenda: { type: "string", description: "One item per line." },
        instrument: { type: "string", description: "e.g. Series A CCPS" },
        shares_or_amount: { type: "string" },
        allottee: { type: "string" },
        issue_price: { type: "string" },
        signatory: { type: "string" },
        resolution_kind: { type: "string", enum: ["Special", "Ordinary"] },
      },
      required: ["company", "type"],
      additionalProperties: false,
    },
    run: async (ctx, args, env) => {
      const c = await resolveCompany(ctx, args.company);
      const type = str(args.type, 40) as DraftType;
      if (!DRAFT_TYPES.some((t) => t.value === type)) throw new ToolError(`type must be one of: ${DRAFT_TYPES.map((t) => t.value).join(", ")}.`);
      const { checkWritable, getEntitlementsReadOnly } = await import("@/lib/billing/entitlements");
      if (checkWritable(await getEntitlementsReadOnly(ctx.firmId))) {
        throw new ToolError("This workspace is read-only until a plan is active, so drafts can't be saved. Reading still works.");
      }
      const inputs: DraftInputs = {
        companyName: c.name,
        cin: c.cin ?? "",
        meetingDate: str(args.meeting_date, 40),
        meetingTime: str(args.meeting_time, 40),
        venue: str(args.venue, 240),
        chair: str(args.chair, 160),
        agenda: str(args.agenda, 2000),
        instrument: str(args.instrument, 160),
        sharesOrAmount: str(args.shares_or_amount, 160),
        allottee: str(args.allottee, 200),
        issuePrice: str(args.issue_price, 120),
        signatory: str(args.signatory, 160),
        ...(args.resolution_kind === "Special" || args.resolution_kind === "Ordinary" ? { resolutionKind: args.resolution_kind as "Special" | "Ordinary" } : {}),
      };
      const rendered = renderDraft(type, inputs);
      const id = crypto.randomUUID();
      const db = await getDb();
      await db.insert(schema.drafts).values({
        id,
        startupId: c.id,
        type,
        title: rendered.title,
        inputs: inputs as unknown as Record<string, string>,
        body: rendered.body,
        generator: "ai-connector",
        status: "draft",
      });
      await appendAuditEntry({
        startupId: c.id,
        startupSlug: c.slug,
        actor: ctx.actor,
        action: "draft.created",
        resourceType: "draft",
        resourceId: id,
        summary: `${ctx.clientName} saved draft "${rendered.title}" for ${c.name} for review (asked by ${ctx.userName})`,
        metadata: { type, generator: "ai-connector", via: ctx.via, credentialId: ctx.credentialId, humanReviewRequired: true },
        silentRealtime: true,
      });
      publishGovernanceEvent({ type: "draft.created", startupSlug: c.slug, summary: `AI draft "${rendered.title}" waiting for review on ${c.name}`, actor: ctx.actor });
      return {
        draftId: id,
        title: rendered.title,
        status: "draft",
        reviewUrl: `${env.base}/startups/${c.slug}?tab=drafts`,
        note: "Saved as an unreviewed draft. A qualified CA/CS must review it in Stakethread before anyone relies on it. Nothing was filed or signed.",
      };
    },
  },
];

const toolList = () =>
  TOOLS.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: { title: t.title, readOnlyHint: t.readOnly, destructiveHint: false, idempotentHint: t.readOnly, openWorldHint: false },
  }));

// ─── JSON-RPC ──────────────────────────────────────────────────────────────────────────────────

interface RpcReq {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Json;
}

export interface RpcOutcome {
  status: number;
  body: unknown | null;
}

const rpcError = (id: RpcReq["id"], code: number, message: string, data?: unknown, status = 200): RpcOutcome => ({
  status,
  body: { jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } },
});

/** The protocol version a request speaks: `_meta` (modern) first, then the HTTP header, else the legacy default. */
export function requestVersion(msg: RpcReq, header: string | null): string {
  const meta = (msg.params?._meta ?? {}) as Json;
  const v = typeof meta[META_VERSION] === "string" ? (meta[META_VERSION] as string) : header?.trim();
  return v || "2025-03-26";
}

export async function handleRpc(msg: RpcReq, ctx: AgentContext, env: { base: string; versionHeader: string | null; methodHeader: string | null }): Promise<RpcOutcome> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg?.id, -32600, "Invalid Request", undefined, 400);
  }
  const isNotification = msg.id === undefined;
  if (env.methodHeader && env.methodHeader !== msg.method) return rpcError(msg.id, -32020, "Mcp-Method header doesn't match the request body.", undefined, 400);

  if (msg.method === "initialize") {
    const asked = typeof msg.params?.protocolVersion === "string" ? (msg.params.protocolVersion as string) : "";
    const protocolVersion = LEGACY_VERSIONS.includes(asked) ? asked : LEGACY_VERSIONS[0]!;
    return {
      status: 200,
      body: { jsonrpc: "2.0", id: msg.id ?? null, result: { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS } },
    };
  }
  if (isNotification) return { status: 202, body: null };

  const version = requestVersion(msg, env.versionHeader);
  if (!SUPPORTED_VERSIONS.includes(version)) {
    return rpcError(msg.id, -32022, "Unsupported protocol version", { supported: SUPPORTED_VERSIONS, requested: version }, 400);
  }
  const modern = MODERN_VERSIONS.includes(version);
  const ok = (result: Json): RpcOutcome => ({
    status: 200,
    body: { jsonrpc: "2.0", id: msg.id, result: { resultType: "complete", ...result, ...(modern ? { _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO } } : {}) } },
  });

  switch (msg.method) {
    case "server/discover":
      return ok({ supportedVersions: SUPPORTED_VERSIONS, capabilities: { tools: {} }, instructions: INSTRUCTIONS, ttlMs: 3_600_000, cacheScope: "private" });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: toolList(), ttlMs: 3_600_000, cacheScope: "private" });
    case "resources/list":
      return ok({ resources: [], ttlMs: 3_600_000, cacheScope: "private" });
    case "prompts/list":
      return ok({ prompts: [], ttlMs: 3_600_000, cacheScope: "private" });
    case "tools/call": {
      const name = typeof msg.params?.name === "string" ? msg.params.name : "";
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return rpcError(msg.id, -32602, `Unknown tool: ${name.slice(0, 60)}`);
      const args = (msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {}) as Json;
      const text = (t: string, isError = false) => ok({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });
      if (!agentMay(ctx, tool.scope)) {
        return text(
          tool.scope === "drafts:write"
            ? "Drafting isn't allowed on this connection. The person can disconnect and connect again with \"Let it save drafts\" ticked, if their role allows drafting."
            : `This connection doesn't include the '${tool.scope}' permission.`,
          true,
        );
      }
      if (tool.permission && !ctx.permissions.has(tool.permission)) return text("Your role in this organisation doesn't include reading drafts.", true);
      try {
        const out = await tool.run(ctx, args, env);
        return ok({ content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out as Json });
      } catch (err) {
        if (err instanceof ToolError) return text(err.message, true);
        throw err;
      }
    }
    default:
      return rpcError(msg.id, -32601, `Method not found: ${msg.method.slice(0, 60)}`);
  }
}
