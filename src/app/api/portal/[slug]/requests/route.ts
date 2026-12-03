import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { upsertStakeholders } from "@/lib/registers/ledger";
import { loadHolderView } from "@/lib/portal/store";
import {
  companyManagerIds,
  createRequest,
  decideRequest,
  getRequest,
  listRequests,
  maskPayload,
  notifyUsers,
  requestInputSchema,
  type PortalRequest,
} from "@/lib/portal/requests";

const noStore = { "cache-control": "no-store" };
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const KIND_LABEL = { kyc: "KYC details", exercise: "Option exercise", transfer: "Share transfer" } as const;

/** Lists the caller's own requests, or (?scope=all, cap-table editors only) every request for the company. */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const all = new URL(req.url).searchParams.get("scope") === "all";
    const g = await requirePermission(req, all ? "captable:write" : "holdings:read_own", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const holder = g.ctx.holderName?.trim();
    const rows = all ? await listRequests(startup.id) : holder ? await listRequests(startup.id, holder) : [];
    return NextResponse.json({ requests: rows.map((r) => ({ ...r, payload: maskPayload(r.payload) })) }, { headers: noStore });
  } catch (err) {
    return serverError(err, "List portal requests");
  }
}

/** A holder starts a KYC, exercise or transfer request about their own holdings. */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "holdings:read_own", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, requestInputSchema);
    if (!parsed.ok) return parsed.response;
    const view = await loadHolderView(g.ctx);
    if (!view) {
      return NextResponse.json({ error: "Your account isn't linked to a holder on this company's cap table yet.", code: "not_linked" }, { status: 403 });
    }
    const p = parsed.data;
    let summary: string;
    if (p.kind === "exercise") {
      const grant = view.equity.grants.find((x) => x.id === p.grantId);
      if (!grant) return NextResponse.json({ error: "Grant not found.", code: "not_found" }, { status: 404 });
      const pending = (await listRequests(g.ctx.startup!.id, view.holder))
        .filter((r) => r.status === "submitted" && r.payload?.kind === "exercise" && r.payload.grantId === grant.id)
        .reduce((a, r) => a + (r.payload?.kind === "exercise" ? r.payload.options : 0), 0);
      if (pending + p.options > grant.exercisable) {
        if (pending > 0) {
          return NextResponse.json({ error: `You already asked to exercise ${pending.toLocaleString("en-IN")} options from this grant. Cancel that request or wait for the company's reply.` }, { status: 400 });
        }
        return NextResponse.json({ error: `You can exercise up to ${grant.exercisable.toLocaleString("en-IN")} vested options from this grant.` }, { status: 400 });
      }
      summary = `Exercise ${p.options.toLocaleString("en-IN")} options (${grant.series}) at ${inr(grant.strikeInr)}: ${inr(p.options * grant.strikeInr)} to pay`;
    } else if (p.kind === "transfer") {
      const holding = view.equity.shares.find((x) => x.id === p.holdingId && !x.pendingConversion && x.kind !== "phantom");
      if (!holding) return NextResponse.json({ error: "Holding not found.", code: "not_found" }, { status: 404 });
      if (p.shares > holding.shares) {
        return NextResponse.json({ error: `You hold ${holding.shares.toLocaleString("en-IN")} shares in ${holding.series}.` }, { status: 400 });
      }
      summary = `Transfer ${p.shares.toLocaleString("en-IN")} ${holding.series} shares to ${p.transferee} at ${inr(p.pricePerShareInr)} a share${p.transfereeResident ? "" : " (non-resident buyer: FC-TRS)"}`;
    } else {
      summary = `KYC details: PAN, address${p.dematAccount ? ", demat" : ""}${p.bankAccount ? ", bank" : ""}`;
    }

    const startup = g.ctx.startup!;
    const created = await createRequest({ startupId: startup.id, holder: view.holder, userId: g.ctx.userId, payload: p, summary });
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: g.ctx.actor,
      action: `portal_request.${p.kind}.submitted`,
      resourceType: "portal_request",
      resourceId: created.id,
      summary: `${view.holder}: ${summary}`,
    });
    await notifyUsers(await companyManagerIds(startup), {
      kind: "portal_request",
      dedupeKey: `portal_request:${created.id}`,
      title: `${KIND_LABEL[p.kind]} request from ${view.holder}`,
      body: summary,
      url: `/portal/${startup.slug}`,
      severity: "due",
    });
    return NextResponse.json({ request: { ...created, payload: maskPayload(created.payload) } }, { status: 201, headers: noStore });
  } catch (err) {
    return serverError(err, "Create portal request");
  }
}

const patchSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(["approve", "reject", "cancel"]),
  note: z.string().trim().max(1000).optional(),
});

/** Holders cancel their own waiting request; cap-table editors approve or reject. */
export async function PATCH(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const parsed = await parseJson(req, patchSchema);
    if (!parsed.ok) return parsed.response;
    const { id, action, note } = parsed.data;
    const g = await requirePermission(req, action === "cancel" ? "holdings:read_own" : "captable:write", { startupSlug: slug }, { skipPlanCheck: action === "cancel" });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const existing = await getRequest(startup.id, id);
    const holder = g.ctx.holderName?.trim().toLowerCase();
    const mine = existing && existing.userId === g.ctx.userId && holder === existing.holder.trim().toLowerCase();
    if (!existing || (action === "cancel" && !mine)) return NextResponse.json({ error: "Request not found.", code: "not_found" }, { status: 404 });

    const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "cancelled";
    const decided: PortalRequest | null = await decideRequest(startup.id, id, status, g.ctx.name, note ?? null);
    if (!decided) return NextResponse.json({ error: "This request was already dealt with.", code: "not_pending" }, { status: 409 });

    if (status === "approved" && decided.payload?.kind === "kyc") {
      const k = decided.payload;
      await upsertStakeholders(await getDb(), startup.id, [
        {
          name: decided.holder,
          pan: k.pan,
          address: k.address,
          nationality: k.nationality,
          residentStatus: k.residentStatus,
          fatherOrSpouseName: k.fatherOrSpouseName || null,
          occupation: k.occupation || null,
        },
      ]);
    }
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: g.ctx.actor,
      action: `portal_request.${decided.kind}.${status}`,
      resourceType: "portal_request",
      resourceId: id,
      summary: `${KIND_LABEL[decided.kind]} request from ${decided.holder} ${status}`,
    });
    if (action !== "cancel") {
      await notifyUsers([decided.userId], {
        kind: "portal_request",
        dedupeKey: `portal_request:${id}:${status}`,
        title: `${KIND_LABEL[decided.kind]} request ${status}`,
        body: note || decided.summary,
        url: "/me",
        severity: "info",
      });
    }
    return NextResponse.json({ request: { ...decided, payload: maskPayload(decided.payload) } }, { headers: noStore });
  } catch (err) {
    return serverError(err, "Update portal request");
  }
}
