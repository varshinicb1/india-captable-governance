import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, serverError } from "@/lib/access/http";
import { accessState, loadInvestorCompany } from "@/lib/investor/access";
import { noStore, requireInvestor } from "@/lib/investor/guard";
import { createRequest } from "@/lib/investor/store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

/** One company, as this investor sees it: own holdings and certificates, cap table access, updates, shared files. */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requireInvestor(req, slug);
    if (!g.ok) return g.response;
    return NextResponse.json({ company: await loadInvestorCompany(g.ctx.link, g.ctx.user.id) }, { headers: noStore });
  } catch (err) {
    return serverError(err, "Investor company view");
  }
}

const requestSchema = z.object({
  action: z.literal("request_access"),
  note: z.string().trim().max(500).optional(),
});

/** Asks the company for cap table access (companies that set this investor's category to "ask first"). */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requireInvestor(req, slug);
    if (!g.ok) return g.response;
    const parsed = await parseJson(req, requestSchema);
    if (!parsed.ok) return parsed.response;
    const { link, user } = g.ctx;
    if (!link.holder) return NextResponse.json({ error: "The company hasn't linked you to your holding yet." }, { status: 409, headers: noStore });
    const state = await accessState(link, user.id);
    if (state.capTable.state === "open") return NextResponse.json({ error: "You can already see the cap table." }, { status: 409, headers: noStore });
    if (state.capTable.state === "pending") return NextResponse.json({ error: "Your request is with the company." }, { status: 409, headers: noStore });
    if (state.capTable.state === "off") return NextResponse.json({ error: "This company doesn't share its cap table with your group of holders." }, { status: 403, headers: noStore });
    const request = await createRequest({ startupId: link.startup.id, userId: user.id, holder: link.holder, note: parsed.data.note || null });
    await appendAuditEntry({
      startupId: link.startup.id,
      startupSlug: link.startup.slug,
      actor: `${user.name} (investor)`,
      action: "investor.access_requested",
      resourceType: "cap_table_access",
      resourceId: request.id,
      summary: `${link.holder} asked to see the cap table`,
      metadata: { holder: link.holder, userId: user.id },
      silentRealtime: true,
    });
    const { notifyCompanyMembers } = await import("@/lib/notifications/sweep");
    await notifyCompanyMembers({
      startupId: link.startup.id,
      exceptUserId: user.id,
      perm: "captable:write",
      notification: {
        kind: "investor_access_request",
        dedupeKey: `inv-req:${request.id}`,
        title: `${link.holder} asked to see the cap table`,
        body: parsed.data.note || "Approve or decline on the investor access page.",
        url: `/portal/${link.startup.slug}/investors`,
        severity: "info",
      },
    });
    return NextResponse.json({ request: { id: request.id, status: request.status, requestedAt: request.requestedAt } }, { status: 201, headers: noStore });
  } catch (err) {
    return serverError(err, "Request cap table access");
  }
}
