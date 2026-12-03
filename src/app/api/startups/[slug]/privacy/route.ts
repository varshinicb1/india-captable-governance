import { NextResponse } from "next/server";
import { buildCompanyExport } from "@/lib/security/company-export";
import { consumeRateLimit } from "@/lib/security/throttle";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { addPrivacyRecord, listPrivacy, privacyInput, privacyUpdate, REQUEST_LABEL, updatePrivacyRecord } from "@/lib/security/privacy";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };

/**
 * GET: DPDP consent records and data-rights requests for the company.
 * GET ?export=zip: a ZIP of everything held for the company (owners, admins and company admins; works on
 * read-only plans). Lives here to keep the Worker small.
 */
export async function GET(req: Request, { params }: Ctx) {
  try {
    if (new URL(req.url).searchParams.get("export") === "zip") return exportZip(req, (await params).slug);
    const g = await requirePermission(req, "compliance:read", { startupSlug: (await params).slug });
    if (!g.ok) return g.response;
    return NextResponse.json(await listPrivacy(g.ctx.startup!.id), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Load privacy records");
  }
}

/** POST: record a consent or log a new request. Audit summaries leave out the person's name. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const g = await requirePermission(req, "compliance:manage", { startupSlug: (await params).slug });
    if (!g.ok) return g.response;
    const body = await parseJson(req, privacyInput);
    if (!body.ok) return body.response;
    const s = g.ctx.startup!;
    const id = await addPrivacyRecord(s.id, body.data, g.ctx.actor);
    await appendAuditEntry({
      startupId: s.id,
      startupSlug: s.slug,
      actor: g.ctx.actor,
      action: body.data.type === "consent" ? "privacy.consent_recorded" : "privacy.request_logged",
      resourceType: body.data.type === "consent" ? "consent" : "privacy_request",
      resourceId: id,
      summary: body.data.type === "consent" ? "Recorded a DPDP consent" : `Logged a DPDP request: ${REQUEST_LABEL[body.data.kind]}`,
      metadata: body.data.type === "consent" ? { purposes: body.data.purposes, method: body.data.method } : { kind: body.data.kind },
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    return serverError(err, "Save privacy record");
  }
}

/** PATCH: move a request along (in progress, done, rejected) or mark a consent withdrawn. */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const g = await requirePermission(req, "compliance:manage", { startupSlug: (await params).slug });
    if (!g.ok) return g.response;
    const body = await parseJson(req, privacyUpdate);
    if (!body.ok) return body.response;
    const s = g.ctx.startup!;
    if (!(await updatePrivacyRecord(s.id, body.data))) return NextResponse.json({ error: "Record not found." }, { status: 404 });
    await appendAuditEntry({
      startupId: s.id,
      startupSlug: s.slug,
      actor: g.ctx.actor,
      action: body.data.type === "consent" ? "privacy.consent_withdrawn" : "privacy.request_updated",
      resourceType: body.data.type === "consent" ? "consent" : "privacy_request",
      resourceId: body.data.id,
      summary: body.data.type === "consent" ? "Marked a DPDP consent as withdrawn" : `DPDP request marked ${body.data.status.replace("_", " ")}`,
      metadata: body.data.type === "consent" ? { withdrawnOn: body.data.withdrawnOn } : { status: body.data.status },
      silentRealtime: true,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Update privacy record");
  }
}

async function exportZip(req: Request, slug: string) {
  const g = await requirePermission(req, ["company:update", "captable:read"], { startupSlug: slug }, { skipPlanCheck: true });
  if (!g.ok) return g.response;
  if (!(await consumeRateLimit(`company-export:${g.ctx.userId}`, 10, 60 * 60_000)).allowed) {
    return NextResponse.json({ error: "Too many exports. Try again in an hour." }, { status: 429 });
  }
  const startup = g.ctx.startup!;
  const { zip, fileName, counts } = await buildCompanyExport(startup.id, g.ctx.actor);
  await appendAuditEntry({
    startupId: startup.id,
    startupSlug: startup.slug,
    actor: g.ctx.actor,
    action: "company.exported",
    resourceType: "startup",
    resourceId: startup.id,
    summary: `Downloaded a full export of ${startup.name}`,
    metadata: { counts },
  });
  return new NextResponse(zip as BodyInit, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${fileName.replace(/[^A-Za-z0-9._-]/g, "_")}"`,
      "cache-control": "no-store",
    },
  });
}
