import { NextResponse } from "next/server";
import { z } from "zod";
import { listAccessibleStartupIds } from "@/lib/access/accounts";
import { parseJson, serverError } from "@/lib/access/http";
import { requireOpsAccess } from "@/lib/access/ops-guard";
import { recordAudit } from "@/lib/audit/trail";
import { enforceBillingMutationGuard } from "@/lib/billing/core";
import { linkCompany } from "@/lib/ops/company-link";

export const dynamic = "force-dynamic";

const schema = z.object({ companyId: z.string().trim().min(1).max(80), startupId: z.string().uuid() });

/** A person says which cap table a company profile belongs to, when the name alone can't settle it. */
export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  try {
    const parsed = await parseJson(req, schema);
    if (!parsed.ok) return parsed.response;
    const { companyId, startupId } = parsed.data;
    const g = await requireOpsAccess(req, "write", companyId);
    if (!g.ok) return g.response;
    // The match decides who may open this profile, so a person limited to some companies can't change it.
    if (g.ctx.allowedStartupIds) return NextResponse.json({ error: "Ask an owner or admin to match this company to its cap table." }, { status: 403 });
    const mine = await listAccessibleStartupIds(g.ctx.userId);
    const result = mine.has(startupId) ? await linkCompany({ firmId: g.ctx.firmId!, opsId: companyId, startupId }) : "not_found";
    if (result === "not_found") return NextResponse.json({ error: "Company not found." }, { status: 404 });
    if (result === "taken") return NextResponse.json({ error: "That cap table already belongs to another company profile." }, { status: 409 });
    await recordAudit(req, g.ctx, {
      action: "company.profile_linked",
      category: "settings",
      resourceType: "company_letterhead",
      resourceId: companyId,
      summary: "Company profile matched to its cap table",
      startupId,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return serverError(err, "Match company");
  }
}
