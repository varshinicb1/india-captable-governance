import { NextResponse } from "next/server";
import { requireOpsAccess } from "@/lib/access/ops-guard";
import { readJson, serverError } from "@/lib/access/http";
import { areaFilter } from "@/lib/access/ops-scope";
import { canUseArea, docCategoryArea } from "@/lib/access/rbac";
import { enforceBillingMutationGuard } from "@/lib/billing/core";
import { getLetterhead } from "@/lib/ops/store";
import { listKitDocuments, saveKitDocuments, validateKitDocs } from "@/lib/onboarding/setup";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

/** The kit documents already saved for a company. */
export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"));
    if (!g.ok) return g.response;
    return NextResponse.json({ documents: areaFilter(g.ctx.permissions).documents(await listKitDocuments(g.ctx.companyId)) }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return serverError(err, "Company kit");
  }
}

/**
 * Saves the generated company kit to the document vault, as drafts. Rejects any document that still carries a
 * raw template token, so a half-filled draft can never be stored.
 */
export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Send the documents as JSON." }, { status: 400 });
    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null);
    if (!g.ok) return g.response;
    const docs = validateKitDocs(body.docs);
    if (typeof docs === "string") return NextResponse.json({ error: docs }, { status: 400 });
    if (docs.some((d) => !canUseArea(g.ctx.permissions, docCategoryArea(d.category), "write"))) {
      return NextResponse.json({ error: "Your role can't save some of these documents.", code: "forbidden" }, { status: 403 });
    }
    const lh = await getLetterhead(g.ctx.companyId);
    const saved = await saveKitDocuments(g.ctx.companyId, docs, g.ctx.name, lh.companyName);
    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "onboarding.kit_saved",
      resourceType: "company_letterhead",
      resourceId: g.ctx.companyId,
      summary: `Generated the company kit for ${lh.companyName} (${saved.length} documents)`,
      metadata: { templates: saved.map((s) => s.templateId) },
      silentRealtime: true,
    }).catch(() => undefined);
    return NextResponse.json({ saved }, { status: 201 });
  } catch (err) {
    return serverError(err, "Save company kit");
  }
}
