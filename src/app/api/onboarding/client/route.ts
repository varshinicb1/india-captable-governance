import { NextResponse } from "next/server";
import { z } from "zod";
import { blockLimitedCreate, requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { enforceBillingMutationGuard } from "@/lib/billing/core";
import { gateNewCompany } from "@/lib/billing/gates";
import { decodeIdentity } from "@/lib/onboarding/identity";
import { createClientCompany, findStartupByName, opsCompanyNamed } from "@/lib/onboarding/setup";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().trim().min(2, "Each client needs a name.").max(200),
  cin: z.string().trim().max(40).optional(),
  gstin: z.string().trim().max(20).optional(),
  email: z.union([z.literal(""), z.string().trim().email("That client email doesn't look right.").max(160)]).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(400).optional(),
});

/**
 * Adds one client company for a CA/CS firm (one per request, so a bulk import stays inside the Workers
 * free-plan subrequest limit). Always created in the caller's own active organisation.
 */
export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  try {
    const parsed = await parseJson(req, schema);
    if (!parsed.ok) return parsed.response;
    const d = parsed.data;
    const g = await requirePermission(req, ["company:create", "ops:write"]);
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;
    for (const [label, value] of [["CIN", d.cin], ["GSTIN", d.gstin]] as const) {
      if (value && !decodeIdentity(value).source) return NextResponse.json({ error: `${d.name}: the ${label} doesn't look right.` }, { status: 400 });
    }
    // A client with this name is updated below, so a member limited to some companies must be allowed to open it.
    const allowed = g.ctx.allowedStartupIds;
    const existing = await findStartupByName(firmId, d.name);
    if (allowed && (existing ? !allowed.has(existing.id) : await opsCompanyNamed(firmId, d.name))) {
      return NextResponse.json({ error: "Company not found.", code: "not_found" }, { status: 404 });
    }
    const limited = existing ? null : blockLimitedCreate(g.ctx);
    if (limited) return limited;
    // Re-running an import updates a client already added; only genuinely new clients count against the plan.
    const blocked = existing ? null : await gateNewCompany(firmId);
    if (blocked) return blocked;
    const r = await createClientCompany(firmId, d);
    if (r.created) {
      await appendAuditEntry({
        startupId: r.startup.id,
        startupSlug: r.startup.slug,
        actor: g.ctx.actor,
        action: "startup.created",
        resourceType: "startup",
        resourceId: r.startup.id,
        summary: `Added client company ${r.startup.name}`,
        metadata: { via: "onboarding" },
        silentRealtime: true,
      }).catch(() => undefined);
    }
    return NextResponse.json(
      { client: { slug: r.startup.slug, name: r.startup.name, opsCompanyId: r.opsCompanyId, deadlines: r.deadlines, created: r.created } },
      { status: r.created ? 201 : 200 },
    );
  } catch (err) {
    return serverError(err, "Add client");
  }
}
