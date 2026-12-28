import { NextResponse } from "next/server";
import { gateNewCompany } from "@/lib/billing/gates";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getFirmOverview } from "@/lib/queries";
import { createStartupSchema } from "@/lib/validation";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { listAccessibleStartupIds, pickActiveFirmId } from "@/lib/access/accounts";
import { blockLimitedCreate, requirePermission, requireDataSession } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { jurisdictionColumns } from "@/jurisdictions/registry";

export async function GET(req: Request) {
  try {
    const g = await requireDataSession(req);
    if (!g.ok) return g.response;
    const [startupIds, statsFor] = await Promise.all([
      listAccessibleStartupIds(g.ctx.user.id, "company:read", g.ctx.blockedFirms),
      listAccessibleStartupIds(g.ctx.user.id, "captable:read", g.ctx.blockedFirms),
    ]);
    // Only an organisation the caller belongs to: a holder or investor never gets the company's organisation record.
    const active = pickActiveFirmId(g.ctx.user, g.ctx.memberships);
    const firmId = g.ctx.memberships.orgs.some((o) => o.firmId === active) ? active : (g.ctx.memberships.orgs[0]?.firmId ?? null);
    const data = await getFirmOverview({ startupIds, firmId, statsFor });
    return NextResponse.json(data);
  } catch (err) {
    return serverError(err, "Load companies");
  }
}

function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/\b(private|pvt|limited|ltd|llp)\b\.?/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "company"
  );
}

/** Adds a client company so a CA/CS firm can onboard it straight from an imported cap table. */
export async function POST(req: Request) {
  try {
    const g = await requirePermission(req, "company:create");
    if (!g.ok) return g.response;
    const limited = blockLimitedCreate(g.ctx);
    if (limited) return limited;
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = createStartupSchema.safeParse(read.body);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return NextResponse.json({ error: first?.message ?? "Validation failed" }, { status: 400 });
    }
    const d = parsed.data;
    const db = await getDb();
    const [firm] = await db.select().from(schema.firms).where(eq(schema.firms.id, g.ctx.firmId!)).limit(1);
    if (!firm) return NextResponse.json({ error: "No organisation selected." }, { status: 409 });
    const blocked = await gateNewCompany(firm.id);
    if (blocked) return blocked;

    const base = slugify(d.name);
    let slug = base;
    for (let n = 2; ; n++) {
      const [clash] = await db.select({ id: schema.startups.id }).from(schema.startups).where(eq(schema.startups.slug, slug)).limit(1);
      if (!clash) break;
      slug = `${base}-${n}`;
    }

    const place = jurisdictionColumns(d.country ?? firm.country);
    const [created] = await db
      .insert(schema.startups)
      .values({
        firmId: firm.id,
        ...place,
        slug,
        name: d.name,
        cin: d.cin || (place.country === "IN" ? "CIN pending" : ""),
        sector: d.sector || "Unspecified",
        city: d.city || "—",
        state: d.state || "—",
        stage: d.stage || "Private company",
        incorporationYear: d.incorporationYear,
        faceValueInr: d.faceValueInr,
        authorisedShares: d.authorisedShares,
        latestValuationInr: 0,
        founderName: d.founderName || "—",
        summary: "Onboarded from an imported cap table.",
        nextAction: "Review imported registers and the filing queue",
      })
      .returning();

    const actor = g.ctx.actor;
    await appendAuditEntry({
      startupId: created!.id,
      startupSlug: created!.slug,
      actor,
      action: "startup.created",
      resourceType: "startup",
      resourceId: created!.id,
      summary: `Added client company ${created!.name}`,
      metadata: { slug, cin: created!.cin, country: created!.country, jurisdiction: created!.jurisdiction },
      silentRealtime: true,
    });
    publishGovernanceEvent({ type: "startup.created", startupSlug: slug, summary: `Added ${created!.name}`, actor });

    return NextResponse.json({ startup: created }, { status: 201 });
  } catch (err) {
    return serverError(err, "Add company");
  }
}
