import { realDate } from "@/lib/input";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { recordAuditStrict } from "@/lib/audit/trail";
import { consumeRateLimit } from "@/lib/security/throttle";
import { DOCUMENT_FORMATS, DOCUMENT_KINDS, isDocumentKind } from "@/lib/audit/documents";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  kind: z.string().refine(isDocumentKind, "Unknown document kind"),
  title: z.string().trim().min(1).max(200),
  format: z.enum(DOCUMENT_FORMATS),
  startupSlug: z.string().trim().min(1).max(120).optional(),
  asOf: realDate().optional(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});

/**
 * Records a document the browser built (board pack, registers, cap table, certificates, letterhead
 * exports...) on the audit trail with who made it, for which account, and from which network. The
 * browser saves the file only after this answers 201.
 */
export async function POST(req: Request) {
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = bodySchema.safeParse(read.body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Validation failed" }, { status: 400 });
    const body = parsed.data;
    const kind = DOCUMENT_KINDS[body.kind as keyof typeof DOCUMENT_KINDS];

    if (kind.scope === "company" && !body.startupSlug) {
      return NextResponse.json({ error: "Which company is this document for?" }, { status: 400 });
    }
    // Reading and exporting works on read-only (lapsed) plans too, so skip the plan check.
    const g =
      kind.scope === "company"
        ? await requirePermission(req, kind.permission, { startupSlug: body.startupSlug }, { skipPlanCheck: true })
        : await requirePermission(req, kind.permission, {}, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    // One shared audit chain: cap how fast one person can append document entries to it.
    const rl = await consumeRateLimit(`audit-doc:${g.ctx.userId}`, 60, 60_000);
    if (!rl.allowed) return NextResponse.json({ error: "Too many downloads at once. Try again in a minute." }, { status: 429 });

    const entry = await recordAuditStrict(req, g.ctx, {
      action: "document.generated",
      category: body.format === "csv" || body.format === "xlsx" ? "export" : "document",
      resourceType: body.kind,
      resourceId: `${body.kind}:${new Date().toISOString().slice(0, 10)}`,
      summary: `${kind.label} downloaded: ${body.title}`,
      ...(kind.scope === "organisation" ? { startupId: null } : {}),
      document: { kind: body.kind, title: body.title, format: body.format, ...(body.asOf ? { asOf: body.asOf } : {}), ...(body.sha256 ? { sha256: body.sha256 } : {}) },
    });
    return NextResponse.json({ ref: entry?.id ?? "recorded" }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Record document");
  }
}
