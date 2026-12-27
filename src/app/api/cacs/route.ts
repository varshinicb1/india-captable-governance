import { realDate } from "@/lib/input";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { requireOpsAccess } from "@/lib/access/ops-guard";
import { parseJson, serverError } from "@/lib/access/http";
import { createOrganisation } from "@/lib/access/accounts";
import { getEntitlementsReadOnly, planBlockedResponse } from "@/lib/billing/entitlements";
import { appBaseUrl, sendEmail } from "@/lib/email/mailer";
import { insertNotifications } from "@/lib/notifications/store";
import { isPlatformAdmin } from "@/lib/filings/platform-admin";
import { getBranding, listFirmClients, startupsInFirm, addUdin, rowsOf } from "@/lib/firm/store";
import { notifyClientUsers } from "@/lib/firm/notify";
import { normaliseCin } from "@/lib/firm/cin";
import { getInstruments } from "@/lib/queries";
import { listDirectorsForCompanies } from "@/lib/registers/g2-store";
import { createOpsDocument, getLetterhead } from "@/lib/ops/store";
import { createEnvelope, sendEnvelope } from "@/lib/esign/store";
import { aiResolutionDraft, polishDraft } from "@/lib/ai";
import { DISCLAIMER } from "@/lib/drafts";
import { clientIpFromRequest } from "@/lib/security/auth";
import { companyLinksForFirm, ensureOpsForStartup, opsCompanyForStartup } from "@/lib/ops/company-link";
import { getDb } from "@/db";
import { sql } from "drizzle-orm";
import { auditCacs } from "@/lib/cacs/audit";
import { lookupCin } from "@/lib/cacs/mca";
import { buildPending, companyCanCancel, EMAIL_RE, firmCanMove, firmHasPremium, isOpen } from "@/lib/cacs/rules";
import {
  acceptInvite,
  assignHire,
  cancelTask,
  createTask,
  findInvite,
  findPracticeByEmail,
  getDeadline,
  getTask,
  hashInviteToken,
  isLinked,
  linkFirm,
  listCompanyFirms,
  listCompanyTasks,
  listDeadlinesFor,
  listFirmDeadlines,
  listFirmOpsCompanies,
  listFirmTasks,
  listHireRequests,
  listLinkedCompanies,
  markDeadlineFiled,
  newInviteToken,
  setFirmTaskStatus,
  type CacsTask,
} from "@/lib/cacs/store";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
const indiaToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Drafting, signing and certificates are paid CA/CS features; assigned client tasks stay free. */
/**
 * Per-member client limits (a firm owner can limit a staff member to some clients).
 * null = all clients. Read loosely so this works before and after the guard carries it.
 */
function memberScope(ctx: object): Set<string> | null {
  const v = (ctx as { allowedStartupIds?: Set<string> | string[] | null }).allowedStartupIds;
  if (!v) return null;
  return v instanceof Set ? v : new Set(v);
}

/** The firm's companies as the dashboard lists them, already cut to the member's scope. */
async function firmCompanies(firmId: string, firmName: string | undefined, scope: Set<string> | null) {
  const [clients, opsCompanies, linked, links] = await Promise.all([
    listFirmClients(firmId),
    listFirmOpsCompanies(firmId),
    listLinkedCompanies(firmId),
    companyLinksForFirm(firmId),
  ]);
  // A client is its cap-table record plus (usually) the operations profile linked to it.
  const opsByStartup = new Map(opsCompanies.filter((o) => links.has(o.id)).map((o) => [links.get(o.id)!, o]));
  const usedOps = new Set<string>();
  const all = [
    ...clients.map((s) => {
      const o = opsByStartup.get(s.id);
      if (o) usedOps.add(o.id);
      return { key: o?.id ?? `s:${s.id}`, name: s.name, cin: s.cin || o?.cin || "", startupId: s.id as string | null, slug: s.slug as string | null, access: "client" as "client" | "assigned" };
    }),
    ...opsCompanies
      .filter((o) => !usedOps.has(o.id) && o.name !== firmName)
      .map((o) => ({ key: o.id, name: o.name, cin: o.cin, startupId: null, slug: null, access: "client" as const })),
    ...linked.map((l) => ({ key: l.opsCompanyId, name: l.name, cin: "", startupId: null, slug: null, access: "assigned" as const })),
  ];
  const companies = scope ? all.filter((c) => c.startupId !== null && scope.has(c.startupId)) : all;
  return companies.sort((a, b) => a.name.localeCompare(b.name));
}

async function premiumBlock(firmId: string): Promise<NextResponse | null> {
  const ent = await getEntitlementsReadOnly(firmId);
  if (firmHasPremium(ent)) return null;
  return planBlockedResponse({
    error: "Drafting, e-signing and certificates are on the CA/CS firm plans. Working on tasks your clients assign to you stays free.",
    code: "plan_required",
    plan: ent.plan,
    upgradeTo: "practice",
  });
}

function companyTaskView(t: CacsTask) {
  // The company never sees invite tokens; it sees who the work is with.
  return {
    id: t.id,
    deadlineId: t.deadlineId,
    source: t.source,
    title: t.title,
    dueDate: t.dueDate,
    mode: t.mode,
    status: t.status,
    assigneeName: t.assigneeName,
    inviteEmail: t.inviteEmail,
    inviteName: t.inviteName,
    note: t.note,
    firmNote: t.firmNote,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function firmTaskView(t: CacsTask) {
  return {
    id: t.id,
    opsCompanyId: t.opsCompanyId,
    companyName: t.companyName,
    deadlineId: t.deadlineId,
    source: t.source,
    title: t.title,
    authority: t.authority,
    dueDate: t.dueDate,
    mode: t.mode,
    status: t.status,
    note: t.note,
    firmNote: t.firmNote,
    createdBy: t.createdBy,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

async function firmLetterhead(firmId: string, firmName: string) {
  const db = await getDb();
  const r = rowsOf(
    await db.execute(
      sql`SELECT "id" FROM "company_letterheads" WHERE "firm_id" = ${firmId}::uuid AND "company_name" = ${firmName} LIMIT 1`,
    ),
  )[0];
  const lh = r ? await getLetterhead(String(r.id)).catch(() => null) : null;
  const b = await getBranding(firmId);
  return {
    name: b.displayName || lh?.companyName || firmName,
    tagline: b.tagline || lh?.tagline || "",
    address: lh?.registeredAddress ?? "",
    email: b.supportEmail || lh?.email || "",
    phone: lh?.phone ?? "",
    website: lh?.website ?? "",
    logoDataUrl: b.logoDataUrl || lh?.logoDataUrl || "",
    accent: b.brandColor || lh?.accentColor || "",
  };
}

// ------------------------------------------------------------------ GET

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const view = url.searchParams.get("view") ?? "firm";

    if (view === "company") {
      // A company's own view: its tasks and its CA/CS firms on Stakethread.
      const company = url.searchParams.get("company");
      const g = await requireOpsAccess(req, "read", company);
      if (!g.ok) return g.response;
      const [tasks, firms] = await Promise.all([listCompanyTasks(g.ctx.companyId), listCompanyFirms(g.ctx.companyId)]);
      return json({ companyId: g.ctx.companyId, tasks: tasks.map(companyTaskView), firms });
    }

    if (view === "invite") {
      // Anyone signed in may look at an invite they hold the token for (it was emailed to them).
      const g = await requirePermission(req, "org:read", {}, { skipPlanCheck: true });
      if (!g.ok) return g.response;
      const t = await findInvite(url.searchParams.get("token") ?? "");
      if (!t) return json({ error: "This invitation has expired or was already used." }, 404);
      const org = g.ctx.memberships.orgs.find((o) => o.firmId === g.ctx.firmId);
      return json({
        invite: { companyName: t.companyName, title: t.title, dueDate: t.dueDate, from: t.createdBy, name: t.inviteName },
        activeOrg: org ? { name: org.firmName, kind: org.firmKind } : null,
      });
    }

    const g = await requirePermission(req, "company:read", {}, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;

    if (view === "firm") {
      const today = indiaToday();
      const org = g.ctx.memberships.orgs.find((o) => o.firmId === firmId);
      const scope = memberScope(g.ctx);
      const [companies, allTasks, ent] = await Promise.all([
        firmCompanies(firmId, org?.firmName, scope),
        listFirmTasks(firmId),
        getEntitlementsReadOnly(firmId),
      ]);
      const keys = new Set(companies.map((c) => c.key));
      const tasks = scope ? allTasks.filter((t) => keys.has(t.opsCompanyId)) : allTasks;
      const deadlines = await listFirmDeadlines(firmId, plusDays(today, 60));
      // The firm's own workspace (its own TDS and ROC dates) is not a client: keep it off the client queue,
      // the same way firmCompanies() leaves it out of the client list.
      const clientDeadlines = deadlines.filter((d) => !org?.firmName || d.companyName !== org.firmName || keys.has(d.companyId));
      const pending = buildPending({ today, windowDays: 60, clientDeadlines, tasks }).filter((r) => !scope || keys.has(r.companyKey));
      const admin = isPlatformAdmin(g.ctx.user);
      return json({
        firm: { id: firmId, name: org?.firmName ?? "", kind: org?.firmKind ?? "practice" },
        premium: firmHasPremium(ent),
        plan: ent.plan,
        today,
        companies,
        pending,
        tasks: tasks.map(firmTaskView),
        hireRequests: admin ? (await listHireRequests()).map(firmTaskView) : null,
        can: { work: g.ctx.permissions.has("filings:write") || g.ctx.permissions.has("company:update") },
      });
    }

    if (view === "position") {
      // One company's compliance position, from the firm's side.
      const id = url.searchParams.get("id") ?? "";
      const scope = memberScope(g.ctx);
      if (scope) {
        const org = g.ctx.memberships.orgs.find((o) => o.firmId === firmId);
        const keys = new Set((await firmCompanies(firmId, org?.firmName, scope)).map((c) => c.key));
        if (!keys.has(id)) return json({ error: "Company not found." }, 404);
      }
      if (id.startsWith("s:")) {
        // A cap-table client with no operations profile (calendar) yet.
        const s = (await listFirmClients(firmId)).find((c) => c.id === id.slice(2));
        if (!s) return json({ error: "Company not found." }, 404);
        return json({ access: "client", name: s.name, cin: s.cin, deadlines: [], tasks: [] });
      }
      const own = (await listFirmOpsCompanies(firmId)).find((o) => o.id === id);
      const tasks = (await listFirmTasks(firmId)).filter((t) => t.opsCompanyId === id);
      if (own) {
        const deadlines = await listDeadlinesFor(id);
        return json({ access: "client", name: own.name, cin: own.cin, deadlines, tasks: tasks.map(firmTaskView) });
      }
      if (!(await isLinked(id, firmId)) && tasks.length === 0) return json({ error: "Company not found." }, 404);
      // Not the firm's client: only the tasks the company gave it (free tier). The rest of the company stays private.
      return json({ access: "assigned", name: tasks[0]?.companyName ?? "", cin: "", deadlines: [], tasks: tasks.map(firmTaskView) });
    }

    if (view === "cin") {
      const block = await premiumBlock(firmId);
      if (block) return block;
      const cin = normaliseCin(url.searchParams.get("cin") ?? "");
      if (cin.length < 8 || cin.length > 25) return json({ error: "Enter a 21-character CIN." }, 400);
      // An existing client: use what the firm already holds, never call MCA.
      const cinScope = memberScope(g.ctx);
      const clients = (await listFirmClients(firmId)).filter((c) => !cinScope || cinScope.has(c.id));
      const ops = cinScope ? [] : await listFirmOpsCompanies(firmId);
      const match = clients.find((c) => c.cin.toUpperCase() === cin) ?? null;
      const linkedOps = match ? await opsCompanyForStartup(firmId, match.id) : null;
      const opsMatch = ops.find((o) => o.id === linkedOps) ?? ops.find((o) => o.cin.toUpperCase() === cin) ?? null;
      if (match || opsMatch) {
        const lh = opsMatch ? await getLetterhead(opsMatch.id).catch(() => null) : null;
        const directors = match ? (await listDirectorsForCompanies([match.id])).filter((d) => d.active) : [];
        return json({
          source: "client",
          startupId: match?.id ?? null,
          company: {
            cin,
            name: match?.name ?? opsMatch?.name ?? "",
            address: lh?.registeredAddress ?? "",
            city: match?.city ?? "",
            email: lh?.email ?? "",
            directors: directors.map((d) => ({ name: d.name, din: d.din ?? "", designation: d.designation, email: d.email ?? "" })),
          },
        });
      }
      const r = await lookupCin(cin, { firmId, userId: g.ctx.userId });
      if (r.connected && r.ok) {
        await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: "mca.lookup", resourceType: "mca_company", resourceId: r.company.cin, summary: `Looked up ${r.company.name} (${r.company.cin}) on MCA master data` });
        return json({
          source: "mca",
          startupId: null,
          company: {
            cin: r.company.cin,
            name: r.company.name,
            address: r.company.registeredAddress,
            city: "",
            email: r.company.email,
            status: r.company.status,
            asOf: r.asOf,
            stale: r.stale,
            incorporatedOn: r.company.incorporatedOn,
            authorisedCapitalInr: r.company.authorisedCapitalInr,
            paidUpCapitalInr: r.company.paidUpCapitalInr,
            directors: r.company.directors.map((d) => ({ name: d.name, din: d.din, designation: d.designation, email: "" })),
          },
        });
      }
      return json({
        source: "none",
        startupId: null,
        connected: r.connected,
        message: r.connected ? r.error : r.needs,
        decoded: r.decoded,
      });
    }

    if (view === "cert") {
      const block = await premiumBlock(firmId);
      if (block) return block;
      const startupId = url.searchParams.get("startupId") ?? "";
      const allowed = await startupsInFirm(firmId, [startupId]);
      const certScope = memberScope(g.ctx);
      if (!allowed.has(startupId) || (certScope && !certScope.has(startupId))) return json({ error: "Company not found." }, 404);
      const client = (await listFirmClients(firmId)).find((c) => c.id === startupId)!;
      const opsId = await opsCompanyForStartup(firmId, client.id);
      const lh = opsId ? await getLetterhead(opsId).catch(() => null) : null;
      const [instruments, directors] = await Promise.all([
        g.ctx.permissions.has("captable:read") ? getInstruments(startupId) : Promise.resolve([]),
        listDirectorsForCompanies([startupId]),
      ]);
      const org = g.ctx.memberships.orgs.find((o) => o.firmId === firmId);
      return json({
        company: { name: client.name, cin: client.cin || lh?.cin || "", address: lh?.registeredAddress ?? "" },
        holdings: instruments.map((i) => ({ holder: i.holder, holderType: i.holderType, kind: i.kind, shares: i.shares })),
        directors: directors.map((d) => ({ name: d.name, din: d.din, designation: d.designation, appointedOn: d.appointedOn, active: d.active })),
        letterhead: await firmLetterhead(firmId, org?.firmName ?? ""),
        canUdin: g.ctx.permissions.has("filings:write"),
      });
    }

    return json({ error: "Unknown view." }, 400);
  } catch (err) {
    return serverError(err, "Load CA/CS work");
  }
}

// ------------------------------------------------------------------ POST

const isoDate = realDate();
const signer = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().email().max(200), role: z.string().trim().max(60).optional() });

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("assign"),
    company: z.string().min(1).max(80),
    deadlineId: z.string().max(120).nullable().optional(),
    title: z.string().trim().max(200).optional(),
    dueDate: isoDate.nullable().optional(),
    route: z.enum(["firm", "email", "hire"]),
    firmId: z.string().uuid().optional(),
    email: z.string().trim().max(200).optional(),
    name: z.string().trim().max(120).default(""),
    note: z.string().trim().max(1000).default(""),
  }),
  z.object({ action: z.literal("cancel"), company: z.string().min(1).max(80), taskId: z.string().max(60) }),
  z.object({
    action: z.literal("client_request"),
    slug: z.string().min(1).max(120),
    title: z.string().trim().min(3, "Say which compliance you need").max(200),
    dueDate: isoDate.nullable().optional(),
    note: z.string().trim().max(1000).default(""),
  }),
  z.object({ action: z.literal("task_status"), taskId: z.string().max(60), to: z.enum(["in_progress", "done", "declined", "assigned"]), note: z.string().trim().max(1000).optional() }),
  z.object({ action: z.literal("accept_invite"), token: z.string().min(20).max(80) }),
  z.object({ action: z.literal("hire_assign"), taskId: z.string().max(60), email: z.string().trim().email() }),
  z.object({ action: z.literal("ai_draft"), instruction: z.string().trim().min(10, "Describe the resolution in a sentence or two").max(1500), facts: z.string().max(3000).default("") }),
  z.object({ action: z.literal("polish"), body: z.string().min(20).max(40_000) }),
  z.object({
    action: z.literal("send_sign"),
    startupId: z.string().uuid(),
    title: z.string().trim().min(3).max(200),
    body: z.string().min(20).max(60_000),
    signers: z.array(signer).min(1).max(20),
    kind: z.enum(["document", "circular_resolution"]).default("document"),
  }),
  z.object({ action: z.literal("share"), startupId: z.string().uuid(), title: z.string().trim().min(3).max(200), body: z.string().min(20).max(60_000) }),
  z.object({
    action: z.literal("certificate"),
    startupId: z.string().uuid(),
    kind: z.enum(["shareholding", "directors", "loans", "turnover", "networth"]),
    udin: z.string().trim().max(30).default(""),
    memberName: z.string().trim().max(120).default(""),
    membershipNo: z.string().trim().max(20).default(""),
    body: z.enum(["icai", "icsi"]).default("icai"),
    issuedOn: isoDate,
  }),
]);

export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, schema);
    if (!parsed.ok) return parsed.response;
    const d = parsed.data;

    // ---------------- Company side ----------------
    if (d.action === "assign") {
      const g = await requireOpsAccess(req, "write", d.company, "secretarial");
      if (!g.ok) return g.response;
      const opsId = g.ctx.companyId;
      const lh = await getLetterhead(opsId);
      let title = d.title?.trim() ?? "";
      let authority = "";
      let dueDate = d.dueDate ?? null;
      if (d.deadlineId) {
        const dl = await getDeadline(opsId, d.deadlineId);
        if (!dl) return json({ error: "That compliance item isn't in this company's calendar." }, 404);
        if (dl.status === "filed") return json({ error: "This item is already filed." }, 409);
        title = dl.title;
        authority = dl.authority;
        dueDate = dl.dueDate;
      }
      if (title.length < 3) return json({ error: "Say which compliance this is." }, 400);
      const base = {
        companyFirmId: g.ctx.firmId!,
        opsCompanyId: opsId,
        companyName: lh.companyName,
        deadlineId: d.deadlineId ?? null,
        source: (d.deadlineId ? "calendar" : "request") as "calendar" | "request",
        title,
        authority,
        dueDate,
        note: d.note,
        createdBy: g.ctx.actor,
        createdById: g.ctx.userId,
      };
      let task: CacsTask | "duplicate";
      let outcome: string;
      if (d.route === "firm") {
        if (!d.firmId || !(await isLinked(opsId, d.firmId))) return json({ error: "Pick one of your CA/CS firms." }, 400);
        task = await createTask({ ...base, mode: "platform", status: "assigned", assigneeFirmId: d.firmId, inviteEmail: null, inviteName: "", inviteTokenHash: null });
        outcome = "assigned";
      } else if (d.route === "email") {
        const email = (d.email ?? "").toLowerCase();
        if (!EMAIL_RE.test(email)) return json({ error: "Enter your CA/CS's email address." }, 400);
        const practice = await findPracticeByEmail(email);
        if (practice && practice.firmId !== g.ctx.firmId) {
          task = await createTask({ ...base, mode: "platform", status: "assigned", assigneeFirmId: practice.firmId, inviteEmail: email, inviteName: d.name, inviteTokenHash: null });
          if (task !== "duplicate") await linkFirm(opsId, practice.firmId, g.ctx.firmId!);
          outcome = "assigned";
        } else {
          const token = newInviteToken();
          task = await createTask({ ...base, mode: "invite", status: "invited", assigneeFirmId: null, inviteEmail: email, inviteName: d.name, inviteTokenHash: hashInviteToken(token) });
          if (task !== "duplicate") {
            const link = `${appBaseUrl(req)}/practice?invite=${encodeURIComponent(token)}`;
            const sent = await sendEmail({
              kind: "invite",
              to: email,
              subject: `${lh.companyName} asks you to handle ${title}`,
              text: `Hello${d.name ? ` ${d.name}` : ""},\n\n${g.ctx.name} at ${lh.companyName} has asked you to handle "${title}"${dueDate ? `, due ${dueDate}` : ""} on Stakethread.${d.note ? `\n\nTheir note: ${d.note}` : ""}\n\nJoining is free for work your clients assign to you. The link is private to you and works for 30 days.`,
              action: { label: "Open the task", url: link },
            }).catch(() => ({ delivered: false }));
            outcome = sent.delivered ? "invited" : "invite_link";
            await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: g.ctx.firmId, userId: g.ctx.userId, action: "cacs.invite_sent", resourceType: "cacs_task", resourceId: task.id, summary: `Invited ${email} to handle "${title}" for ${lh.companyName}` });
            return json({ outcome, task: companyTaskView(task), link: sent.delivered ? null : link }, 201);
          }
          outcome = "invited";
        }
      } else {
        task = await createTask({ ...base, mode: "hire", status: "hire_requested", assigneeFirmId: null, inviteEmail: null, inviteName: "", inviteTokenHash: null });
        outcome = "hire_requested";
        if (task !== "duplicate") {
          const team = (process.env.CACS_HIRE_EMAIL || process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "info@mldynamic.com").trim();
          await sendEmail({
            kind: "account",
            to: team,
            subject: `Hire a CA/CS: ${lh.companyName} needs ${title}`,
            text: `${g.ctx.actor} at ${lh.companyName} asked Stakethread to find a CA/CS for "${title}"${dueDate ? ` (due ${dueDate})` : ""}.${d.note ? `\n\nNote: ${d.note}` : ""}\n\nAssign a firm from the Practice page (Hire requests).`,
          }).catch(() => null);
        }
      }
      if (task === "duplicate") return json({ error: "This item is already with a CA/CS. Withdraw it first to send it elsewhere." }, 409);
      if (task.assigneeFirmId) await notifyFirm(task.assigneeFirmId, task, `${lh.companyName} assigned you ${title}`);
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: g.ctx.firmId, userId: g.ctx.userId, action: `cacs.${outcome}`, resourceType: "cacs_task", resourceId: task.id, summary: `${title} for ${lh.companyName}: ${outcome.replace(/_/g, " ")}` });
      return json({ outcome, task: companyTaskView(task) }, 201);
    }

    if (d.action === "cancel") {
      const g = await requireOpsAccess(req, "write", d.company, "secretarial");
      if (!g.ok) return g.response;
      const t = await getTask(d.taskId);
      if (!t || t.opsCompanyId !== g.ctx.companyId) return json({ error: "Not found." }, 404);
      if (!companyCanCancel(t.status)) return json({ error: "This task is already finished." }, 409);
      await cancelTask(t.id, g.ctx.companyId);
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: g.ctx.firmId, userId: g.ctx.userId, action: "cacs.withdrawn", resourceType: "cacs_task", resourceId: t.id, summary: `Withdrew "${t.title}"` });
      return json({ ok: true });
    }

    if (d.action === "client_request") {
      // A client company's own user asks its CA/CS firm for a compliance (works without the company's own plan).
      const g = await requirePermission(req, "documents:write", { startupSlug: d.slug }, { skipPlanCheck: true });
      if (!g.ok) return g.response;
      const s = g.ctx.startup!;
      const db = await getDb();
      const firm = rowsOf(await db.execute(sql`SELECT "kind" FROM "firms" WHERE "id" = ${s.firmId}::uuid LIMIT 1`))[0];
      if (String(firm?.kind) !== "practice") return json({ error: "This company isn't managed by a CA/CS firm on Stakethread." }, 409);
      const opsId = await ensureOpsForStartup(s.firmId, { id: s.id, name: s.name, cin: s.cin, country: s.country });
      const task = await createTask({
        companyFirmId: s.firmId,
        opsCompanyId: opsId,
        companyName: s.name,
        deadlineId: null,
        source: "request",
        title: d.title,
        authority: "",
        dueDate: d.dueDate ?? null,
        mode: "platform",
        status: "assigned",
        assigneeFirmId: s.firmId,
        inviteEmail: null,
        inviteName: "",
        inviteTokenHash: null,
        note: d.note,
        createdBy: g.ctx.actor,
        createdById: g.ctx.userId,
      });
      if (task === "duplicate") return json({ error: "Already requested." }, 409);
      await notifyFirm(s.firmId, task, `${s.name} requested ${d.title}`);
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: s.firmId, userId: g.ctx.userId, action: "cacs.client_request", resourceType: "cacs_task", resourceId: task.id, summary: `${s.name} requested "${d.title}"`, startupId: s.id });
      return json({ task: companyTaskView(task) }, 201);
    }

    if (d.action === "accept_invite") {
      const g = await requirePermission(req, "org:read", {}, { skipPlanCheck: true });
      if (!g.ok) return g.response;
      const t = await findInvite(d.token);
      if (!t) return json({ error: "This invitation has expired or was already used." }, 404);
      let firmId = g.ctx.firmId;
      const org = g.ctx.memberships.orgs.find((o) => o.firmId === firmId);
      const canOwnWork = org && org.firmKind === "practice" && ["owner", "admin", "professional", "company_secretary"].includes(org.role);
      if (!canOwnWork) {
        // No CA/CS workspace yet: make one (free for assigned tasks) and switch to it.
        const name = t.inviteName.trim() ? `${t.inviteName.trim()} (CA/CS)` : `${g.ctx.name.split(/\s+/)[0] || "My"} CA/CS practice`;
        const created = await createOrganisation({ name, kind: "practice", ownerId: g.ctx.userId });
        firmId = created.id;
      }
      if (firmId === t.companyFirmId) return json({ error: "You can't accept work from your own company." }, 409);
      const ok = await acceptInvite(t, firmId!);
      if (!ok) return json({ error: "This invitation was already used." }, 409);
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: "cacs.invite_accepted", resourceType: "cacs_task", resourceId: t.id, summary: `Accepted "${t.title}" for ${t.companyName}` });
      if (t.createdById) {
        await insertNotifications(t.createdById, [
          { kind: "cacs", dedupeKey: `cacs-accepted-${t.id}`, title: `${t.inviteName || t.inviteEmail} accepted ${t.title}`, body: `${t.companyName}: your CA/CS is now on Stakethread and has the task.`, url: `/calendar?company=${encodeURIComponent(t.opsCompanyId)}`, severity: "info" },
        ]).catch(() => null);
      }
      return json({ ok: true, switched: firmId !== g.ctx.firmId });
    }

    // ---------------- Firm side ----------------
    const g = await requirePermission(req, "company:read", {}, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;

    if (d.action === "task_status") {
      if (!(g.ctx.permissions.has("filings:write") || g.ctx.permissions.has("company:update"))) return json({ error: "Your role can view tasks but not change them." }, 403);
      const t = await getTask(d.taskId);
      if (!t || t.assigneeFirmId !== firmId) return json({ error: "Not found." }, 404);
      const taskScope = memberScope(g.ctx);
      if (taskScope) {
        const org = g.ctx.memberships.orgs.find((o) => o.firmId === firmId);
        const keys = new Set((await firmCompanies(firmId, org?.firmName, taskScope)).map((c) => c.key));
        if (!keys.has(t.opsCompanyId)) return json({ error: "Not found." }, 404);
      }
      if (!firmCanMove(t.status, d.to)) return json({ error: "That step doesn't apply to this task now." }, 409);
      const next = await setFirmTaskStatus(t.id, firmId, d.to, d.note ?? null);
      if (d.to === "done" && t.deadlineId) await markDeadlineFiled(t.opsCompanyId, t.deadlineId);
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: `cacs.task_${d.to}`, resourceType: "cacs_task", resourceId: t.id, summary: `${t.companyName}: "${t.title}" ${d.to.replace("_", " ")}` });
      if (t.createdById && (d.to === "done" || d.to === "declined")) {
        await insertNotifications(t.createdById, [
          {
            kind: "cacs",
            dedupeKey: `cacs-${d.to}-${t.id}-${Date.now()}`,
            title: d.to === "done" ? `${t.title} is done` : `Your CA/CS declined ${t.title}`,
            body: `${t.companyName}${d.note ? `: ${d.note}` : ""}`,
            url: `/calendar?company=${encodeURIComponent(t.opsCompanyId)}`,
            severity: d.to === "done" ? "info" : "due",
          },
        ]).catch(() => null);
      }
      return json({ task: next ? firmTaskView(next) : null });
    }

    if (d.action === "hire_assign") {
      if (!isPlatformAdmin(g.ctx.user)) return json({ error: "Only the Stakethread team can assign hire requests." }, 403);
      const practice = await findPracticeByEmail(d.email);
      if (!practice) return json({ error: "No CA/CS firm on Stakethread uses that email (owner or admin)." }, 404);
      const t = await assignHire(d.taskId, practice.firmId);
      if (!t) return json({ error: "This request was already assigned." }, 409);
      await notifyFirm(practice.firmId, t, `New client from Stakethread: ${t.companyName}`);
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: "cacs.hire_assigned", resourceType: "cacs_task", resourceId: t.id, summary: `Assigned ${t.companyName} "${t.title}" to ${practice.name}` });
      return json({ task: firmTaskView(t), firm: practice.name });
    }

    // Everything below is a paid CA/CS feature.
    const block = await premiumBlock(firmId);
    if (block) return block;

    if (d.action === "ai_draft") {
      const out = await aiResolutionDraft(d.instruction, d.facts.slice(0, 3000) || "none given");
      if (!out) return json({ error: "AI drafting isn't available right now. Start from a template instead." }, 503);
      return json(out);
    }

    if (d.action === "polish") {
      const withDisclaimer = d.body.includes(DISCLAIMER.slice(0, 40)) ? d.body : `${DISCLAIMER}\n\n${d.body}`;
      const out = await polishDraft(withDisclaimer);
      return json(out);
    }

    if (d.action === "send_sign" || d.action === "share") {
      if (!g.ctx.permissions.has("documents:write")) return json({ error: "Your role can't send documents." }, 403);
      const allowed = await startupsInFirm(firmId, [d.startupId]);
      const sendScope = memberScope(g.ctx);
      if (sendScope && !sendScope.has(d.startupId)) return json({ error: "Company not found." }, 404);
      if (!allowed.has(d.startupId)) return json({ error: "Add this company as a client first, then send it from here." }, 404);
      const client = (await listFirmClients(firmId)).find((c) => c.id === d.startupId)!;
      const opsId = await ensureOpsForStartup(firmId, client);

      if (d.action === "share") {
        const doc = await createOpsDocument({ companyId: opsId, category: "cs", docType: "firm:shared", title: d.title, counterparty: g.ctx.memberships.orgs.find((o) => o.firmId === firmId)?.firmName ?? "", bodyText: d.body, createdBy: g.ctx.actor });
        await notifyClientUsers(d.startupId, { kind: "cacs", dedupeKey: `cacs-share-${doc.id}`, title: `Your CA/CS shared ${d.title}`, body: client.name, url: `/studio?company=${encodeURIComponent(opsId)}`, severity: "info" });
        await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: "cacs.document_shared", resourceType: "ops_document", resourceId: doc.id, summary: `Shared "${d.title}" with ${client.name}`, startupId: d.startupId });
        return json({ ok: true, documentId: doc.id });
      }

      const envId = await createEnvelope({
        companyId: opsId,
        kind: d.kind,
        rule: d.kind === "circular_resolution" ? "sec175" : "all_sign",
        title: d.title,
        body: d.body,
        signers: d.signers.map((s) => ({ name: s.name, email: s.email, role: s.role || "Director" })),
        createdBy: g.ctx.actor,
      });
      const links = await sendEnvelope(envId, opsId, g.ctx.actor, { ip: clientIpFromRequest(req), userAgent: req.headers.get("user-agent") ?? "" });
      const base = appBaseUrl(req);
      const delivery: Array<{ name: string; email: string; url: string | null; emailed: boolean }> = [];
      for (const l of links ?? []) {
        const signUrl = `${base}/sign/${l.token}`;
        const r = await sendEmail({
          kind: "esign_request",
          to: l.email,
          subject: `${client.name} asks you to sign: ${d.title}`,
          text: `Hello ${l.name},\n\n${g.ctx.name} has sent you "${d.title}" for ${client.name} to sign.\n\nThe link is private to you.`,
          action: { label: "Review and sign", url: signUrl },
        }).catch(() => ({ delivered: false }));
        delivery.push({ name: l.name, email: l.email, url: r.delivered ? null : signUrl, emailed: r.delivered });
      }
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: "cacs.sent_for_signature", resourceType: "esign_envelope", resourceId: envId, summary: `Sent "${d.title}" for ${client.name} to ${delivery.length} signer(s)`, startupId: d.startupId });
      return json({ envelopeId: envId, delivery, boardroom: `/boardroom?company=${encodeURIComponent(opsId)}` });
    }

    if (d.action === "certificate") {
      const allowed = await startupsInFirm(firmId, [d.startupId]);
      const certScope = memberScope(g.ctx);
      if (!allowed.has(d.startupId) || (certScope && !certScope.has(d.startupId))) return json({ error: "Company not found." }, 404);
      let udinLogged = false;
      if (d.udin && g.ctx.permissions.has("filings:write")) {
        const r = await addUdin(
          firmId,
          { startupId: d.startupId, udin: d.udin.toUpperCase(), body: d.body, certType: `${d.kind} certificate`, issuedOn: d.issuedOn, memberName: d.memberName || g.ctx.name, membershipNo: d.membershipNo, description: "Generated on Stakethread" },
          g.ctx.actor,
        );
        udinLogged = r !== "duplicate";
      }
      await auditCacs(req, g.ctx, { actor: g.ctx.actor, orgId: firmId, userId: g.ctx.userId, action: "cacs.certificate_generated", resourceType: "certificate", resourceId: `${d.kind}:${d.startupId}`, summary: `Generated ${d.kind} certificate${d.udin ? ` (UDIN ${d.udin})` : ""}`, startupId: d.startupId, metadata: { udin: d.udin || null }, document: { kind: `certificate_${d.kind}`, title: `${d.kind} certificate`, asOf: d.issuedOn || undefined } });
      return json({ ok: true, udinLogged });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (err) {
    return serverError(err, "CA/CS action");
  }
}

/** Tells the firm's owners and admins about new work. Never throws. */
async function notifyFirm(firmId: string, t: CacsTask, title: string): Promise<void> {
  try {
    const db = await getDb();
    const rows = rowsOf(
      await db.execute(sql`SELECT "user_id" FROM "org_memberships" WHERE "firm_id" = ${firmId}::uuid AND "role" IN ('owner', 'admin') LIMIT 5`),
    );
    for (const r of rows) {
      await insertNotifications(String(r.user_id), [
        { kind: "cacs", dedupeKey: `cacs-new-${t.id}`, title, body: t.dueDate ? `Due ${t.dueDate}` : "No due date given", url: "/practice", severity: isOpen(t.status) && t.dueDate && t.dueDate < indiaToday() ? "late" : "due" },
      ]);
    }
  } catch {
    // Notifications are best effort.
  }
}
