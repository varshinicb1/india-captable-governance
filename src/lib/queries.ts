import { asc, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Instrument } from "@/lib/domain/types";
import { buildCapTable } from "@/lib/domain/captable";
import { linkState, ROLE_META, type DataRoomRole, type LinkState } from "@/lib/dataroom";

export { linkState, ROLE_META, type DataRoomRole, type LinkState };

export type InstrumentRow = typeof schema.instruments.$inferSelect;
export type StartupRow = typeof schema.startups.$inferSelect;
export type DraftRow = typeof schema.drafts.$inferSelect;
export type DocumentRow = typeof schema.documents.$inferSelect;
export type ShareLinkRow = typeof schema.shareLinks.$inferSelect;

export const toDomain = (r: InstrumentRow): Instrument => ({
  id: r.id,
  holder: r.holder,
  holderType: r.holderType as Instrument["holderType"],
  kind: r.kind as Instrument["kind"],
  series: r.series,
  shares: r.shares,
  vestedShares: r.vestedShares,
  investedInr: r.investedInr,
  conversionRatio: r.conversionRatio,
  liqMultiple: r.liqMultiple,
  participating: r.participating,
  participationCapMultiple: r.participationCapMultiple,
  seniority: r.seniority,
  strikeInr: r.strikeInr,
  interestPct: r.interestPct,
  discountPct: r.discountPct,
  capInr: r.capInr,
  paidToDateInr: r.paidToDateInr,
  accruedYears: r.accruedYears,
});

export async function getFirm() {
  const db = await getDb();
  const [firm] = await db.select().from(schema.firms).limit(1);
  return firm ?? null;
}

export async function listStartups() {
  const db = await getDb();
  return db.select().from(schema.startups).orderBy(asc(schema.startups.name));
}

export async function getFirmOverview() {
  const db = await getDb();
  const [firm] = await db.select().from(schema.firms).limit(1);
  const allStartups = await db.select().from(schema.startups).orderBy(asc(schema.startups.name));
  const allInstruments = await db.select().from(schema.instruments);
  const allDrafts = await db.select().from(schema.drafts);
  const allLinks = await db.select().from(schema.shareLinks);
  const now = new Date();

  const clients = allStartups.map((st) => {
    const inst = allInstruments.filter((i) => i.startupId === st.id);
    const cap = buildCapTable(inst.map(toDomain));
    const stDrafts = allDrafts.filter((d) => d.startupId === st.id);
    const stLinks = allLinks.filter((l) => l.startupId === st.id);
    const founderPct = cap.holdings
      .filter((h) => h.holderType === "founder")
      .reduce((a, h) => a + h.fdPct, 0);
    return {
      startup: st,
      totalFd: cap.totalFd,
      founderPct,
      esopTotalShares: cap.totalEsopPool,
      unconvertedNotesCount: cap.unconvertedNotes.length,
      unconvertedNotesInr: cap.unconvertedNotesInr,
      instrumentCount: inst.length,
      draftCount: stDrafts.length,
      pendingReviewDrafts: stDrafts.filter((d) => d.status !== "reviewed_by_human").length,
      activeLinksCount: stLinks.filter((l) => linkState(l, now) === "active").length,
    };
  });

  return { firm: firm ?? null, clients };
}

export async function getStartupBySlug(slug: string) {
  const db = await getDb();
  const [s] = await db.select().from(schema.startups).where(eq(schema.startups.slug, slug)).limit(1);
  return s ?? null;
}

export async function getInstruments(startupId: string) {
  const db = await getDb();
  return db
    .select()
    .from(schema.instruments)
    .where(eq(schema.instruments.startupId, startupId))
    .orderBy(asc(schema.instruments.kind), asc(schema.instruments.holder));
}

export async function getDrafts(startupId: string) {
  const db = await getDb();
  return db
    .select()
    .from(schema.drafts)
    .where(eq(schema.drafts.startupId, startupId))
    .orderBy(desc(schema.drafts.createdAt));
}

export async function getDraft(id: string) {
  const db = await getDb();
  const [d] = await db.select().from(schema.drafts).where(eq(schema.drafts.id, id)).limit(1);
  return d ?? null;
}

export async function getDocuments(startupId: string) {
  const db = await getDb();
  return db
    .select()
    .from(schema.documents)
    .where(eq(schema.documents.startupId, startupId))
    .orderBy(asc(schema.documents.name));
}

export async function getLinks(startupId: string) {
  const db = await getDb();
  return db
    .select()
    .from(schema.shareLinks)
    .where(eq(schema.shareLinks.startupId, startupId))
    .orderBy(desc(schema.shareLinks.createdAt));
}

export async function getLinkByToken(token: string) {
  const db = await getDb();
  const [l] = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.token, token)).limit(1);
  if (!l) return null;
  const [s] = await db.select().from(schema.startups).where(eq(schema.startups.id, l.startupId)).limit(1);
  if (!s) return null;
  const [doc] = l.documentId
    ? await db.select().from(schema.documents).where(eq(schema.documents.id, l.documentId)).limit(1)
    : [];
  const allDocs = await getDocuments(s.id);
  const inst = await getInstruments(s.id);
  return { link: l, startup: s, document: doc ?? null, documents: allDocs, instruments: inst };
}
