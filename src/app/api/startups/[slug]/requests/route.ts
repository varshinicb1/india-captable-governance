import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { fileBelongsToCompany, getBrandingForStartup, getRequestForCompany, listCompanyRequests, respondToRequest } from "@/lib/firm/store";
import { listCompanyFees } from "@/lib/firm/automation-store";

export const dynamic = "force-dynamic";

/**
 * Document requests a CA/CS firm has sent to this company, for the company's own users and the firm.
 * Needs documents:write on the company, so investors and employees never see them.
 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "documents:write", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const s = g.ctx.startup!;
    const [requests, branding, fees] = await Promise.all([listCompanyRequests(s.id), getBrandingForStartup(s.id), listCompanyFees(s.id).catch(() => [])]);
    return NextResponse.json(
      { company: { id: s.id, slug: s.slug, name: s.name }, requests, branding, fees },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    return serverError(err, "Load document requests");
  }
}

const respondSchema = z.object({
  id: z.string().min(4).max(60),
  note: z.string().trim().max(2000).default(""),
  fileId: z.string().uuid().nullable().optional(),
});

/** The company answers a request with a note and/or a file it has uploaded to its own vault. */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const parsed = await parseJson(req, respondSchema);
    if (!parsed.ok) return parsed.response;
    // Answering the CA/CS must work even when the company's own plan has lapsed.
    const g = await requirePermission(req, "documents:write", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const s = g.ctx.startup!;
    const d = parsed.data;
    if (!d.note && !d.fileId) return NextResponse.json({ error: "Add a note or attach a file." }, { status: 400 });
    const existing = await getRequestForCompany(s.id, d.id);
    if (!existing) return NextResponse.json({ error: "Not found.", code: "not_found" }, { status: 404 });
    if (d.fileId && !(await fileBelongsToCompany(d.fileId, s.id))) {
      return NextResponse.json({ error: "That file isn't in this company's documents." }, { status: 400 });
    }
    const row = await respondToRequest(s.id, d.id, { note: d.note, fileId: d.fileId ?? null }, g.ctx.actor);
    if (!row) return NextResponse.json({ error: "This request is already closed." }, { status: 409 });
    await appendAuditEntry({
      startupId: s.id,
      startupSlug: s.slug,
      actor: g.ctx.actor,
      action: "firm.request_answered",
      resourceType: "doc_request",
      resourceId: row.id,
      summary: `Answered document request: ${row.title}`,
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, request: row });
  } catch (err) {
    return serverError(err, "Answer document request");
  }
}
