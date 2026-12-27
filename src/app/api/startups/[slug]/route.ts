import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access/guard";
import { readJson, serverError } from "@/lib/access/http";
import { getDocuments, getDrafts, getInstruments, getLedgerData, getLinks, linkState, toDomain } from "@/lib/queries";
import { buildCapTable } from "@/lib/domain/captable";
import { activeProvider } from "@/lib/ai";
import { getCompanyFilings } from "@/lib/filings/queue";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { isCountryCode } from "@/jurisdictions/countries";
import { globalPacksEnabled, jurisdictionColumns } from "@/jurisdictions/registry";

/**
 * Company workspace payload, trimmed to what the caller's role allows:
 * ESOP holders see only their own instruments, share-link tokens only go to people who manage links, etc.
 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "company:read", { startupSlug: slug });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const can = (p: Parameters<typeof g.ctx.permissions.has>[0]) => g.ctx.permissions.has(p);

    const fullCapTable = can("captable:read");
    const ownOnly = !fullCapTable && can("holdings:read_own");
    const [instrumentRows, draftRows, documentRows, linkRows] = await Promise.all([
      fullCapTable || ownOnly ? getInstruments(startup.id) : Promise.resolve([]),
      can("drafts:read") ? getDrafts(startup.id) : Promise.resolve([]),
      can("documents:read") ? getDocuments(startup.id) : Promise.resolve([]),
      can("links:manage") ? getLinks(startup.id) : Promise.resolve([]),
    ]);
    const holder = g.ctx.holderName?.trim().toLowerCase();
    const visibleInstruments = fullCapTable
      ? instrumentRows
      : holder
        ? instrumentRows.filter((i) => i.holder.trim().toLowerCase() === holder)
        : [];
    const ledger = fullCapTable ? await getLedgerData(startup) : { events: [], stakeholders: [] };
    const filings = can("filings:read") ? (await getCompanyFilings(startup)).packs : [];
    const now = new Date();

    return NextResponse.json({
      startup,
      access: {
        orgRole: g.ctx.orgRole,
        companyRole: g.ctx.companyRole,
        permissions: [...g.ctx.permissions],
      },
      instruments: visibleInstruments,
      capTable: buildCapTable(visibleInstruments.map(toDomain)),
      drafts: draftRows,
      documents: documentRows,
      shareLinks: linkRows.map((l) => ({ ...l, state: linkState(l, now) })),
      aiProvider: activeProvider(),
      events: ledger.events,
      stakeholders: ledger.stakeholders,
      filings,
    });
  } catch (err) {
    return serverError(err, "Load company workspace");
  }
}

const placeSchema = z.object({
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  /** Must be true: moving a company's country changes its registers, filings and templates. */
  confirm: z.literal(true),
});

/**
 * Set the company's country of registration. Changing it is a re-domiciliation, not a preference: the
 * company's registers, filings, templates and currency all follow the new country's pack. Amounts already
 * recorded are not converted. Owners and admins only (company:update), and audited.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const g = await requirePermission(req, "company:update", { startupSlug: slug });
    if (!g.ok) return g.response;
    if (!globalPacksEnabled()) return NextResponse.json({ error: "Country settings are not available yet." }, { status: 404 });
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const parsed = placeSchema.safeParse(read.body);
    if (!parsed.success || !isCountryCode(parsed.data.country)) {
      return NextResponse.json({ error: "Choose a country from the list and confirm the change." }, { status: 400 });
    }
    const startup = g.ctx.startup!;
    const place = jurisdictionColumns(parsed.data.country);
    if (place.country === startup.country && place.jurisdiction === startup.jurisdiction) return NextResponse.json({ startup });
    const db = await getDb();
    const [updated] = await db
      .update(schema.startups)
      .set({ ...place, cin: place.country !== "IN" && startup.cin === "CIN pending" ? "" : startup.cin })
      .where(and(eq(schema.startups.id, startup.id), eq(schema.startups.firmId, startup.firmId)))
      .returning();
    await appendAuditEntry({
      startupId: startup.id,
      startupSlug: startup.slug,
      actor: g.ctx.actor,
      action: "startup.country_changed",
      resourceType: "startup",
      resourceId: startup.id,
      summary: `Changed country of registration from ${startup.country} to ${place.country} (${place.currency})`,
      metadata: { from: { country: startup.country, jurisdiction: startup.jurisdiction, currency: startup.currency }, to: place },
    });
    return NextResponse.json({ startup: updated });
  } catch (err) {
    return serverError(err, "Change company country");
  }
}
