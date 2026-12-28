import { NextResponse } from "next/server";
import { z } from "zod";
import { inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { listGrants, revokeGrantInFirm } from "@/lib/agent/oauth";
import { requireSession } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { requireOrgSecurityAdmin } from "@/lib/security/admin-scope";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { isIpAllowed, normaliseAllowlist } from "@/lib/security/ip-allowlist";
import { getOrgPolicy, policyClientIp, saveOrgPolicy } from "@/lib/security/org-policy";
import {
  API_SCOPES,
  createApiKey,
  getCalendarFeed,
  listApiKeys,
  revokeApiKey,
  revokeCalendarFeed,
  rotateCalendarFeed,
  TokenLimitError,
} from "@/lib/security/tokens";
import { createWebhook, deleteWebhook, enableWebhook, listWebhooks, sendTestEvent, validateWebhookUrl, WebhookLimitError } from "@/lib/security/webhooks";

export const dynamic = "force-dynamic";

/**
 * Security settings, in one route file to keep the Worker small:
 *   /api/security/calendar-feed            GET status · POST new link · DELETE turn off   (signed-in user)
 *   /api/security/policy?org=              GET · PUT {requireMfa, ipAllowlist}            (org owner/admin)
 *   /api/security/api-keys?org=            GET · POST {name, scopes}
 *   /api/security/api-keys/{id}?org=       DELETE
 *   /api/security/ai-connections?org=      GET · /{id} DELETE (AI assistants connected by OAuth)
 *   /api/security/webhooks?org=            GET · POST {url}
 *   /api/security/webhooks/{id}?org=       POST {action: test|enable} · DELETE
 */
type Ctx = { params: Promise<{ path: string[] }> };
type Handler = (req: Request, id: string | undefined) => Promise<Response>;

const noStore = { "cache-control": "no-store" };
const notFound = () => NextResponse.json({ error: "Not found." }, { status: 404 });

function dispatch(method: "GET" | "POST" | "PUT" | "DELETE") {
  return async (req: Request, { params }: Ctx) => {
    const [area, id, extra] = (await params).path ?? [];
    if (extra !== undefined) return notFound();
    const h = (ROUTES[area ?? ""] ?? {})[method];
    if (!h) return notFound();
    try {
      return await h(req, id);
    } catch (err) {
      return serverError(err, `Security ${area} ${method}`);
    }
  };
}

export const GET = dispatch("GET");
export const POST = dispatch("POST");
export const PUT = dispatch("PUT");
export const DELETE = dispatch("DELETE");

const audit = (ctx: { actor: string; firmId: string | null }, action: string, summary: string, metadata: Record<string, unknown>) =>
  appendAuditEntry({ actor: ctx.actor, action, resourceType: "firm", resourceId: ctx.firmId!, summary, metadata, silentRealtime: true });

const appBase = () => (process.env.APP_BASE_URL || "https://stakethread.mldynamic.com").replace(/\/$/, "");

const policyBody = z.object({ requireMfa: z.boolean(), ipAllowlist: z.array(z.string().max(64)).max(50) });
const keyBody = z.object({
  name: z.string().trim().min(2, "Give the key a name").max(80),
  scopes: z.array(z.enum(API_SCOPES)).min(1, "Pick at least one permission"),
});

const ROUTES: Record<string, Partial<Record<"GET" | "POST" | "PUT" | "DELETE", Handler>>> = {
  "calendar-feed": {
    GET: async (req, id) => {
      if (id) return notFound();
      const g = await requireSession(req);
      if (!g.ok) return g.response;
      const feed = await getCalendarFeed(g.ctx.user.id);
      return NextResponse.json({ active: Boolean(feed), createdAt: feed?.createdAt ?? null, lastUsedAt: feed?.lastUsedAt ?? null }, { headers: noStore });
    },
    POST: async (req, id) => {
      if (id) return notFound();
      const g = await requireSession(req);
      if (!g.ok) return g.response;
      const { row, token } = await rotateCalendarFeed(g.ctx.user.id);
      const url = `${appBase()}/api/v1/calendar/${token}.ics`;
      return NextResponse.json({ url, webcal: url.replace(/^https?:/, "webcal:"), createdAt: row.createdAt }, { headers: noStore });
    },
    DELETE: async (req, id) => {
      if (id) return notFound();
      const g = await requireSession(req);
      if (!g.ok) return g.response;
      await revokeCalendarFeed(g.ctx.user.id);
      return NextResponse.json({ ok: true }, { headers: noStore });
    },
  },

  policy: {
    GET: async (req, id) => {
      if (id) return notFound();
      const g = await requireOrgSecurityAdmin(req);
      if (!g.ok) return g.response;
      return NextResponse.json({ policy: await getOrgPolicy(g.ctx.firmId!, true), yourIp: policyClientIp(req) }, { headers: noStore });
    },
    /** Refuses changes that would lock out the person making them. */
    PUT: async (req, id) => {
      if (id) return notFound();
      const g = await requireOrgSecurityAdmin(req);
      if (!g.ok) return g.response;
      const parsed = await parseJson(req, policyBody);
      if (!parsed.ok) return parsed.response;
      const { valid, invalid } = normaliseAllowlist(parsed.data.ipAllowlist);
      if (invalid.length > 0) {
        return NextResponse.json(
          { error: `These aren't valid addresses or ranges: ${invalid.slice(0, 5).join(", ")}. Use forms like 203.0.113.7 or 203.0.113.0/24.` },
          { status: 400 },
        );
      }
      if (parsed.data.requireMfa && !g.ctx.user.mfaEnabled) {
        return NextResponse.json({ error: "Turn on two-step verification for your own account first, so you aren't locked out." }, { status: 400 });
      }
      const ip = policyClientIp(req);
      if (valid.length > 0 && (!ip || !isIpAllowed(ip, valid))) {
        return NextResponse.json({ error: `Your current address (${ip ?? "unknown"}) isn't in the list. Add it first, so you aren't locked out.` }, { status: 400 });
      }
      const before = await getOrgPolicy(g.ctx.firmId!, true);
      const policy = await saveOrgPolicy(g.ctx.firmId!, { requireMfa: parsed.data.requireMfa, ipAllowlist: valid }, g.ctx.actor);
      await audit(
        g.ctx,
        "org.security_policy_updated",
        `Security rules updated: two-step verification ${policy.requireMfa ? "required" : "optional"}, ${policy.ipAllowlist.length ? `${policy.ipAllowlist.length} allowed network(s)` : "any network"}`,
        { before: { requireMfa: before.requireMfa, ipAllowlist: before.ipAllowlist }, after: { requireMfa: policy.requireMfa, ipAllowlist: policy.ipAllowlist } },
      );
      return NextResponse.json({ policy });
    },
  },

  "api-keys": {
    GET: async (req, id) => {
      if (id) return notFound();
      const g = await requireOrgSecurityAdmin(req);
      if (!g.ok) return g.response;
      const keys = await listApiKeys(g.ctx.firmId!);
      return NextResponse.json({ keys: keys.map(({ userId: _u, ...k }) => k) }, { headers: noStore });
    },
    /** The full key is in this response only. */
    POST: async (req, id) => {
      if (id) return notFound();
      const g = await requireOrgSecurityAdmin(req, { requireVerifiedEmail: true });
      if (!g.ok) return g.response;
      const parsed = await parseJson(req, keyBody);
      if (!parsed.ok) return parsed.response;
      try {
        const { row, token } = await createApiKey({ firmId: g.ctx.firmId!, userId: g.ctx.userId, name: parsed.data.name, scopes: parsed.data.scopes });
        await audit(g.ctx, "org.api_key_created", `API key "${row.name}" created (${row.prefix}…)`, { keyId: row.id, scopes: row.scopes });
        const { userId: _u, ...key } = row;
        return NextResponse.json({ key, token }, { status: 201, headers: noStore });
      } catch (e) {
        if (e instanceof TokenLimitError) return NextResponse.json({ error: e.message }, { status: 409 });
        throw e;
      }
    },
    DELETE: async (req, id) => {
      if (!id) return notFound();
      const g = await requireOrgSecurityAdmin(req);
      if (!g.ok) return g.response;
      if (!(await revokeApiKey(g.ctx.firmId!, id))) return NextResponse.json({ error: "Key not found." }, { status: 404 });
      await audit(g.ctx, "org.api_key_revoked", "API key revoked", { keyId: id });
      return NextResponse.json({ ok: true });
    },
  },

  /** AI assistants connected through OAuth (Claude, ChatGPT…): list and disconnect. */
  "ai-connections": {
    GET: async (req, id) => {
      if (id) return notFound();
      const g = await requireOrgSecurityAdmin(req);
      if (!g.ok) return g.response;
      const grants = await listGrants(g.ctx.firmId!);
      const db = await getDb();
      const ids = [...new Set(grants.map((x) => x.userId))];
      const people = ids.length ? await db.select({ id: schema.workspaceUsers.id, name: schema.workspaceUsers.name }).from(schema.workspaceUsers).where(inArray(schema.workspaceUsers.id, ids)) : [];
      const names = new Map(people.map((u) => [u.id, u.name]));
      return NextResponse.json(
        {
          connections: grants.map((x) => ({
            id: x.id,
            clientName: x.clientName,
            person: names.get(x.userId) ?? "Former member",
            scopes: x.scopes,
            createdAt: x.createdAt,
            lastUsedAt: x.lastUsedAt,
            expiresAt: x.expiresAt,
          })),
        },
        { headers: noStore },
      );
    },
    DELETE: async (req, id) => {
      if (!id) return notFound();
      const g = await requireOrgSecurityAdmin(req);
      if (!g.ok) return g.response;
      const gone = await revokeGrantInFirm(g.ctx.firmId!, id, "disconnected_by_admin");
      if (!gone) return NextResponse.json({ error: "Connection not found." }, { status: 404 });
      await audit(g.ctx, "agent.disconnected", `Disconnected ${gone.clientName}`, { grantId: id });
      return NextResponse.json({ ok: true });
    },
  },

  webhooks: {
    GET: async (req, id) => {
      if (id) return notFound();
      const g = await requireOrgSecurityAdmin(req);
      if (!g.ok) return g.response;
      return NextResponse.json({ webhooks: await listWebhooks(g.ctx.firmId!) }, { headers: noStore });
    },
    /** POST (no id) {url}: add a webhook; the signing secret is in this response only. POST /{id} {action}: test or resume. */
    POST: async (req, id) => {
      const g = await requireOrgSecurityAdmin(req, { requireVerifiedEmail: true });
      if (!g.ok) return g.response;
      if (id) {
        const parsed = await parseJson(req, z.object({ action: z.enum(["test", "enable"]) }));
        if (!parsed.ok) return parsed.response;
        if (parsed.data.action === "enable") {
          return (await enableWebhook(g.ctx.firmId!, id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Webhook not found." }, { status: 404 });
        }
        const status = await sendTestEvent(g.ctx.firmId!, id);
        if (status === null) return NextResponse.json({ error: "Webhook not found." }, { status: 404 });
        return NextResponse.json({ ok: status >= 200 && status < 300, status });
      }
      const parsed = await parseJson(req, z.object({ url: z.string().max(500) }));
      if (!parsed.ok) return parsed.response;
      const v = validateWebhookUrl(parsed.data.url);
      if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
      try {
        const { row, secret } = await createWebhook(g.ctx.firmId!, v.url, g.ctx.actor);
        await audit(g.ctx, "org.webhook_created", `Webhook added for ${new URL(row.url).host}`, { webhookId: row.id });
        return NextResponse.json({ webhook: row, secret }, { status: 201, headers: noStore });
      } catch (e) {
        if (e instanceof WebhookLimitError) return NextResponse.json({ error: e.message }, { status: 409 });
        throw e;
      }
    },
    DELETE: async (req, id) => {
      if (!id) return notFound();
      const g = await requireOrgSecurityAdmin(req);
      if (!g.ok) return g.response;
      if (!(await deleteWebhook(g.ctx.firmId!, id))) return NextResponse.json({ error: "Webhook not found." }, { status: 404 });
      await audit(g.ctx, "org.webhook_deleted", "Webhook removed", { webhookId: id });
      return NextResponse.json({ ok: true });
    },
  },
};
