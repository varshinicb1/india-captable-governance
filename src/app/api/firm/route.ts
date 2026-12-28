import { realDate } from "@/lib/input";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission, type AccessContext } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import type { Permission } from "@/lib/access/rbac";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { checkUdin } from "@/lib/firm/udin";
import { ENGAGEMENT_KEYS } from "@/lib/firm/workspace";
import {
  addReferral,
  addUdin,
  createRequests,
  ensureReferralCode,
  getBranding,
  listAssignments,
  listEngagement,
  listFirmClients,
  listFirmRequests,
  listFirmStaff,
  listReferrals,
  listUdins,
  saveBranding,
  setAssignments,
  setEngagementItem,
  startupsInFirm,
} from "@/lib/firm/store";
import { watchAssignedStaff } from "@/lib/books/access";
import { notifyClientUsers } from "@/lib/firm/notify";
import { listDirectorsForCompanies } from "@/lib/registers/g2-store";

export const dynamic = "force-dynamic";

const noStore = { "cache-control": "no-store" };

/**
 * The CA/CS firm workspace for the caller's active organisation: clients, staff, who owns each client,
 * document requests, the onboarding checklist, UDIN log, branding and referrals. Organisation members only;
 * a company-only user (founder, investor) has no organisation role here and gets 403.
 */
export async function GET(req: Request) {
  try {
    const g = await requirePermission(req, "company:read");
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;
    const p = g.ctx.permissions;
    // A member the primary user limited to some clients sees only those clients' rows.
    const allowed = g.ctx.allowedStartupIds;
    // Rows filed under no client belong to the whole firm, so a limited member doesn't see those either.
    const keep = <T,>(rows: T[], id: (r: T) => string | null | undefined) => (allowed ? rows.filter((r) => allowed.has(id(r) ?? "")) : rows);
    const [allClients, staff, allAssignments, allRequests, allEngagement, allUdins, branding, referrals] = await Promise.all([
      listFirmClients(firmId),
      listFirmStaff(firmId),
      listAssignments(firmId),
      listFirmRequests(firmId),
      listEngagement(firmId),
      p.has("filings:read") ? listUdins(firmId) : Promise.resolve([]),
      getBranding(firmId),
      p.has("members:invite") ? listReferrals(firmId) : Promise.resolve([]),
    ]);
    const clients = keep(allClients, (c) => c.id);
    const assignments = keep(allAssignments, (a) => a.startupId);
    const requests = keep(allRequests, (r) => r.startupId);
    const engagement = keep(allEngagement, (e) => e.startupId);
    const udins = keep(allUdins, (u) => u.startupId);
    // Directors' DSC and KYC dates live in the filings group's director register; only this firm's clients are passed.
    const directors = p.has("filings:read") ? await listDirectorsForCompanies(clients.map((c) => c.id)) : [];
    const firmName = g.ctx.memberships.orgs.find((o) => o.firmId === firmId)?.firmName ?? "";
    const firmKind = g.ctx.memberships.orgs.find((o) => o.firmId === firmId)?.firmKind ?? "practice";
    return NextResponse.json(
      {
        firm: { id: firmId, name: firmName, kind: firmKind },
        me: { userId: g.ctx.userId, role: g.ctx.orgRole },
        can: {
          assign: p.has("members:manage"),
          request: p.has("documents:write"),
          engagement: p.has("company:update"),
          udin: p.has("filings:write"),
          udinRead: p.has("filings:read"),
          branding: p.has("org:update"),
          refer: p.has("members:invite"),
          onboard: p.has("company:create") && !g.ctx.allowedStartupIds,
          filings: p.has("filings:write"),
        },
        clients,
        staff,
        assignments,
        requests,
        engagement,
        udins,
        branding,
        referrals,
        directors: directors
          .filter((d) => d.active)
          .map((d) => ({ startupId: d.startupId, name: d.name, din: d.din, designation: d.designation, kycLastFiled: d.kycLastFiled, dscExpiry: d.dscExpiry })),
      },
      { headers: noStore },
    );
  } catch (err) {
    return serverError(err, "Load firm workspace");
  }
}

/** Drops companies the member was not given (per-member access set by the primary user). */
function onlyAllowed(ids: Set<string>, ctx: Pick<AccessContext, "allowedStartupIds">): Set<string> {
  const allowed = ctx.allowedStartupIds;
  return allowed ? new Set([...ids].filter((i) => allowed.has(i))) : ids;
}

const ids = z.array(z.string().uuid()).min(1).max(200);
const isoDate = realDate();
const userIdOrNull = z.string().uuid().nullable().optional();

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign"), startupIds: ids, leadUserId: userIdOrNull, reviewerUserId: userIdOrNull }),
  z.object({
    action: z.literal("request"),
    startupIds: ids,
    title: z.string().trim().min(2, "Say what you need").max(160),
    details: z.string().trim().max(2000).default(""),
    dueDate: isoDate,
  }),
  z.object({ action: z.literal("engagement"), startupId: z.string().uuid(), itemKey: z.string().max(40), done: z.boolean() }),
  z.object({
    action: z.literal("udin"),
    udin: z.string().trim().min(6).max(30),
    body: z.enum(["icai", "icsi", "icmai", "other"]),
    certType: z.string().trim().min(2).max(80),
    issuedOn: isoDate,
    memberName: z.string().trim().min(2).max(120),
    membershipNo: z.string().trim().max(20).default(""),
    description: z.string().trim().max(500).default(""),
    startupId: z.string().uuid().nullable().optional(),
  }),
  z.object({
    action: z.literal("branding"),
    displayName: z.string().trim().max(120),
    // Logo is a small PNG/JPEG/WebP/SVG data URL (about 150 KB at most).
    logoDataUrl: z
      .string()
      .max(200_000, "Use a logo under 150 KB")
      .refine((v) => v === "" || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v), "Use a PNG, JPEG or WebP logo"),
    brandColor: z.string().refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), "Pick a colour"),
    tagline: z.string().trim().max(140),
    supportEmail: z.string().trim().max(200).refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Check the email"),
  }),
  z.object({ action: z.literal("referral-code") }),
  z.object({ action: z.literal("referral"), email: z.string().trim().email("Check the email").max(200), name: z.string().trim().max(120).default("") }),
]);

const PERM: Record<z.infer<typeof actionSchema>["action"], Permission> = {
  assign: "members:manage",
  request: "documents:write",
  engagement: "company:update",
  udin: "filings:write",
  branding: "org:update",
  "referral-code": "members:invite",
  referral: "members:invite",
};

export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, actionSchema);
    if (!parsed.ok) return parsed.response;
    const d = parsed.data;
    const g = await requirePermission(req, PERM[d.action]);
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;
    const actor = g.ctx.actor;
    const notFound = () => NextResponse.json({ error: "Company not found.", code: "not_found" }, { status: 404 });

    switch (d.action) {
      case "assign": {
        const mine = onlyAllowed(await startupsInFirm(firmId, d.startupIds), g.ctx);
        if (mine.size !== new Set(d.startupIds).size) return notFound();
        const staff = new Set((await listFirmStaff(firmId)).map((s) => s.userId));
        for (const u of [d.leadUserId, d.reviewerUserId]) {
          if (u && !staff.has(u)) return NextResponse.json({ error: "That person isn't in your team." }, { status: 400 });
        }
        const endBooks = await watchAssignedStaff(firmId, [...mine]);
        await setAssignments(firmId, [...mine], { leadUserId: d.leadUserId, reviewerUserId: d.reviewerUserId }, actor);
        await endBooks();
        await appendAuditEntry({
          actor,
          action: "firm.assigned",
          resourceType: "firm",
          resourceId: firmId,
          summary: `Assigned staff on ${mine.size} client${mine.size === 1 ? "" : "s"}`,
          metadata: { startupIds: [...mine], leadUserId: d.leadUserId ?? null, reviewerUserId: d.reviewerUserId ?? null },
          silentRealtime: true,
        });
        return NextResponse.json({ ok: true, updated: mine.size });
      }
      case "request": {
        const mine = onlyAllowed(await startupsInFirm(firmId, d.startupIds), g.ctx);
        if (mine.size !== new Set(d.startupIds).size) return notFound();
        // Keep each call small for the Workers subrequest limit; the browser sends big batches in chunks.
        if (mine.size > 20) return NextResponse.json({ error: "Send at most 20 clients at a time." }, { status: 400 });
        const created = await createRequests(firmId, [...mine], d, { actor, userId: g.ctx.userId });
        for (const r of created) {
          await notifyClientUsers(r.startupId, {
            kind: "document_request",
            dedupeKey: `docreq:new:${r.id}`,
            title: `Your CA/CS asked for: ${r.title}`,
            body: `Due ${r.dueDate}`,
            url: "/requests",
            severity: "info",
          }, { deliverNow: created.length === 1 });
        }
        return NextResponse.json({ ok: true, created }, { status: 201 });
      }
      case "engagement": {
        if (!ENGAGEMENT_KEYS.has(d.itemKey)) return NextResponse.json({ error: "Unknown checklist item." }, { status: 400 });
        if (!onlyAllowed(await startupsInFirm(firmId, [d.startupId]), g.ctx).has(d.startupId)) return notFound();
        await setEngagementItem(firmId, d.startupId, d.itemKey, d.done, actor);
        return NextResponse.json({ ok: true });
      }
      case "udin": {
        const check = checkUdin(d.udin, d.body, d.membershipNo);
        if (!check.ok) return NextResponse.json({ error: check.problem }, { status: 400 });
        if (!d.startupId && g.ctx.allowedStartupIds) return NextResponse.json({ error: "Pick the client this UDIN is for." }, { status: 400 });
        if (d.startupId && !onlyAllowed(await startupsInFirm(firmId, [d.startupId]), g.ctx).has(d.startupId)) return notFound();
        const saved = await addUdin(
          firmId,
          { ...d, udin: check.udin, startupId: d.startupId ?? null, membershipNo: d.membershipNo.replace(/\D/g, "") },
          actor,
        );
        if (saved === "duplicate") return NextResponse.json({ error: "This UDIN is already in your log." }, { status: 409 });
        await appendAuditEntry({
          startupId: saved.startupId,
          actor,
          action: "firm.udin_logged",
          resourceType: "udin",
          resourceId: saved.id,
          summary: `Logged UDIN ${saved.udin} for ${saved.certType}`,
          silentRealtime: true,
        });
        return NextResponse.json({ ok: true, entry: saved }, { status: 201 });
      }
      case "branding": {
        await saveBranding(firmId, d);
        return NextResponse.json({ ok: true, branding: await getBranding(firmId) });
      }
      case "referral-code": {
        return NextResponse.json({ ok: true, code: await ensureReferralCode(firmId) });
      }
      case "referral": {
        const added = await addReferral(firmId, d.email, d.name, actor);
        if (!added) return NextResponse.json({ error: "You've already referred this email." }, { status: 409 });
        return NextResponse.json({ ok: true, code: await ensureReferralCode(firmId) }, { status: 201 });
      }
    }
  } catch (err) {
    return serverError(err, "Firm workspace action");
  }
}
