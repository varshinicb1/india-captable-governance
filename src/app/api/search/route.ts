import { NextResponse } from "next/server";
import { and, ilike, inArray, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { listAccessibleStartupIds } from "@/lib/access/accounts";
import { requireDataSession } from "@/lib/access/guard";
import { serverError } from "@/lib/access/http";

export const dynamic = "force-dynamic";

const LIMIT = 6;
const noStore = { "cache-control": "no-store" };

/** Escapes LIKE wildcards so a search for "50%" matches the text, not everything. */
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * Global search for the command palette: companies, people on the cap table and data-room
 * documents, limited to the companies this user may see with each permission. Returns names
 * and links only, never PAN, email or address.
 */
export async function GET(req: Request) {
  try {
    const g = await requireDataSession(req);
    if (!g.ok) return g.response;
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
    if (q.length < 2) return NextResponse.json({ results: [] }, { headers: noStore });

    const userId = g.ctx.user.id;
    const [companyIds, capIds, docIds] = await Promise.all([
      listAccessibleStartupIds(userId, "company:read", g.ctx.blockedFirms),
      listAccessibleStartupIds(userId, "captable:read", g.ctx.blockedFirms),
      listAccessibleStartupIds(userId, "documents:read", g.ctx.blockedFirms),
    ]);
    if (companyIds.size === 0) return NextResponse.json({ results: [] }, { headers: noStore });

    const db = await getDb();
    const pattern = likePattern(q);
    const allCompanies = await db
      .select({ id: schema.startups.id, slug: schema.startups.slug, name: schema.startups.name, cin: schema.startups.cin, stage: schema.startups.stage })
      .from(schema.startups)
      .where(inArray(schema.startups.id, [...companyIds]));
    const byId = new Map(allCompanies.map((c) => [c.id, c]));
    const needle = q.toLowerCase();

    const [people, docs] = await Promise.all([
      capIds.size
        ? db
            .select({ id: schema.stakeholders.id, name: schema.stakeholders.name, holderType: schema.stakeholders.holderType, startupId: schema.stakeholders.startupId })
            .from(schema.stakeholders)
            .where(and(inArray(schema.stakeholders.startupId, [...capIds]), ilike(schema.stakeholders.name, pattern)))
            .limit(LIMIT)
        : Promise.resolve([]),
      docIds.size
        ? db
            .select({ id: schema.documents.id, name: schema.documents.name, category: schema.documents.category, startupId: schema.documents.startupId })
            .from(schema.documents)
            .where(
              and(
                inArray(schema.documents.startupId, [...docIds]),
                or(ilike(schema.documents.name, pattern), ilike(schema.documents.category, pattern)),
              ),
            )
            .limit(LIMIT)
        : Promise.resolve([]),
    ]);

    const results = [
      ...allCompanies
        .filter((c) => c.name.toLowerCase().includes(needle) || c.cin.toLowerCase().includes(needle))
        .slice(0, LIMIT)
        .map((c) => ({ type: "company" as const, id: c.id, label: c.name, hint: `${c.stage} · ${c.cin}`, href: `/startups/${c.slug}` })),
      ...people.flatMap((p) => {
        const c = byId.get(p.startupId);
        return c ? [{ type: "person" as const, id: p.id, label: p.name, hint: `${p.holderType} · ${c.name}`, href: `/startups/${c.slug}` }] : [];
      }),
      ...docs.flatMap((d) => {
        const c = byId.get(d.startupId);
        return c ? [{ type: "document" as const, id: d.id, label: d.name, hint: `${d.category} · ${c.name}`, href: `/startups/${c.slug}?tab=dataroom` }] : [];
      }),
    ];
    return NextResponse.json({ results }, { headers: noStore });
  } catch (err) {
    return serverError(err, "Search");
  }
}
