import { NextResponse } from "next/server";
import { z } from "zod";
import { blockLimitedCreate } from "@/lib/access/guard";
import { requireOpsAccess } from "@/lib/access/ops-guard";
import { parseJson, serverError } from "@/lib/access/http";
import { enforceBillingMutationGuard } from "@/lib/billing/core";
import { gateNewCompany } from "@/lib/billing/gates";
import { listComplianceDeadlines } from "@/lib/ops/extended-store";
import { linkCompany, resolveCompany } from "@/lib/ops/company-link";
import { ensureStartupRecord, findStartupByName } from "@/lib/onboarding/setup";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

const schema = z.object({
  companyId: z.string().trim().min(1).max(80),
  name: z.string().trim().min(2, "Enter the company's legal name.").max(200),
  cin: z.string().trim().max(40).optional(),
  gstin: z.string().trim().max(20).optional(),
  address: z.string().trim().max(400).optional(),
  founderName: z.string().trim().max(160).optional(),
});

/**
 * Last step of a founder's company setup (the letterhead and people are saved through their own routes):
 * creates the company's cap-table record and fills its statutory calendar. Safe to call again.
 */
export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  try {
    const parsed = await parseJson(req, schema);
    if (!parsed.ok) return parsed.response;
    const d = parsed.data;
    const g = await requireOpsAccess(req, "write", d.companyId);
    if (!g.ok) return g.response;
    if (!g.ctx.firmId || !g.ctx.permissions.has("company:create")) {
      return NextResponse.json({ error: "Only an owner or admin can set up the company." }, { status: 403 });
    }

    const existing = await findStartupByName(g.ctx.firmId, d.name);
    if (existing && g.ctx.allowedStartupIds && !g.ctx.allowedStartupIds.has(existing.id)) {
      return NextResponse.json({ error: "Company not found.", code: "not_found" }, { status: 404 });
    }

    const limited = existing ? null : blockLimitedCreate(g.ctx);
    if (limited) return limited;

    let startup: { slug: string; name: string } | null = null;
    const blocked = existing ? null : await gateNewCompany(g.ctx.firmId);
    // A plan limit never blocks onboarding itself: the documents and calendar still get made.
    if (!blocked) {
      const r = await ensureStartupRecord(g.ctx.firmId, d, "Set up during onboarding.");
      startup = { slug: r.startup.slug, name: r.startup.name };
      // The person set up this profile and this company together, so they belong to each other.
      if (!(await resolveCompany(g.ctx.companyId)).startupId) {
        await linkCompany({ firmId: g.ctx.firmId, opsId: g.ctx.companyId, startupId: r.startup.id });
      }
      if (r.created) {
        await appendAuditEntry({
          startupId: r.startup.id,
          startupSlug: r.startup.slug,
          actor: g.ctx.actor,
          action: "onboarding.company_created",
          resourceType: "startup",
          resourceId: r.startup.id,
          summary: `Set up ${r.startup.name} during onboarding`,
          metadata: { opsCompanyId: g.ctx.companyId },
          silentRealtime: true,
        }).catch(() => undefined);
      }
    }
    const deadlines = await listComplianceDeadlines(g.ctx.companyId).catch(() => []);
    return NextResponse.json(
      {
        startup,
        deadlines: deadlines
          .filter((x) => x.status !== "filed")
          .slice(0, 40)
          .map((x) => ({ title: x.title, authority: x.authority, dueDate: x.dueDate, frequency: x.frequency })),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    return serverError(err, "Company setup");
  }
}
