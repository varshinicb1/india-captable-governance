import { asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema, withReadFailover } from "@/db";
import { ensureLedger, loadLedger, loadStakeholders } from "@/lib/registers/ledger";
import type { Instrument } from "@/lib/domain/types";
import { buildCapTable } from "@/lib/domain/captable";
import { linkState, ROLE_META, type DataRoomRole, type LinkState } from "@/lib/dataroom";
import { decryptOptionalField, getEncryptionPosture, isEncryptedValue } from "@/lib/security/crypto";
import { verifyAuditChain } from "@/lib/security/audit-chain";
import { listCircuitSnapshots } from "@/lib/resilience/circuit-breaker";

export { linkState, ROLE_META, type DataRoomRole, type LinkState };

export type InstrumentRow = typeof schema.instruments.$inferSelect;
export type StartupRow = typeof schema.startups.$inferSelect;
export type DraftRow = typeof schema.drafts.$inferSelect;
export type DocumentRow = typeof schema.documents.$inferSelect;
export type ShareLinkRow = typeof schema.shareLinks.$inferSelect;
export type AuditLogRow = typeof schema.auditLogs.$inferSelect;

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

function decryptInstrumentRow(r: InstrumentRow): InstrumentRow {
  return {
    ...r,
    notes: decryptOptionalField(r.notes, r.startupId, r.id),
  };
}

function decryptDraftRow(r: DraftRow): DraftRow {
  return {
    ...r,
    reviewNotes: decryptOptionalField(r.reviewNotes, r.startupId, r.id),
  };
}

export async function getFirm() {
  return withReadFailover(async (db) => {
    const [firm] = await db.select().from(schema.firms).limit(1);
    return firm ?? null;
  });
}

export async function listStartups() {
  return withReadFailover((db) => db.select().from(schema.startups).orderBy(asc(schema.startups.name)));
}

/**
 * Portfolio overview. Pass `scope` to restrict it to what a signed-in user may see; callers in request
 * handlers and pages must always pass it (see listAccessibleStartupIds).
 */
export async function getFirmOverview(scope?: { startupIds: Set<string>; firmId?: string | null; statsFor?: Set<string> }) {
  return withReadFailover(async (db) => {
    const [firm] = scope?.firmId
      ? await db.select().from(schema.firms).where(eq(schema.firms.id, scope.firmId)).limit(1)
      : scope
        ? [undefined]
        : await db.select().from(schema.firms).limit(1);
    // Only ever load the caller's own companies' rows: never another tenant's instruments, drafts or links.
    const ids = scope ? [...scope.startupIds] : null;
    if (ids && ids.length === 0) return { firm: firm ?? null, clients: [] };
    const allStartups = await db
      .select()
      .from(schema.startups)
      .where(ids ? inArray(schema.startups.id, ids) : undefined)
      .orderBy(asc(schema.startups.name));
    const allInstruments = await db.select().from(schema.instruments).where(ids ? inArray(schema.instruments.startupId, ids) : undefined);
    const allDrafts = await db.select().from(schema.drafts).where(ids ? inArray(schema.drafts.startupId, ids) : undefined);
    const allLinks = await db.select().from(schema.shareLinks).where(ids ? inArray(schema.shareLinks.startupId, ids) : undefined);
    const now = new Date();

    const clients = allStartups.map((st) => {
      // Holders and investors may open the company but not its whole cap table: no stake split, drafts or links.
      const full = !scope?.statsFor || scope.statsFor.has(st.id);
      const inst = full ? allInstruments.filter((i) => i.startupId === st.id) : [];
      const cap = buildCapTable(inst.map(toDomain));
      const stDrafts = full ? allDrafts.filter((d) => d.startupId === st.id) : [];
      const stLinks = full ? allLinks.filter((l) => l.startupId === st.id) : [];
      const founderPct = cap.holdings.filter((h) => h.holderType === "founder").reduce((a, h) => a + h.fdPct, 0);
      const investorPct = cap.holdings.filter((h) => h.holderType === "investor").reduce((a, h) => a + h.fdPct, 0);
      const esopPct = cap.holdings
        .filter((h) => h.holderType === "employee" || h.holderType === "pool")
        .reduce((a, h) => a + h.fdPct, 0);
      return {
        startup: st,
        totalFd: cap.totalFd,
        founderPct,
        investorPct,
        esopPct,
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
  });
}

export async function getStartupBySlug(slug: string) {
  return withReadFailover(async (db) => {
    const [s] = await db.select().from(schema.startups).where(eq(schema.startups.slug, slug)).limit(1);
    return s ?? null;
  });
}

export async function getInstruments(startupId: string) {
  const rows = await withReadFailover((db) =>
    db
      .select()
      .from(schema.instruments)
      .where(eq(schema.instruments.startupId, startupId))
      .orderBy(asc(schema.instruments.kind), asc(schema.instruments.holder)),
  );
  return rows.map(decryptInstrumentRow);
}

export async function getDrafts(startupId: string) {
  const rows = await withReadFailover((db) =>
    db.select().from(schema.drafts).where(eq(schema.drafts.startupId, startupId)).orderBy(desc(schema.drafts.createdAt)),
  );
  return rows.map(decryptDraftRow);
}

export async function getDraft(id: string) {
  const row = await withReadFailover(async (db) => {
    const [d] = await db.select().from(schema.drafts).where(eq(schema.drafts.id, id)).limit(1);
    return d ?? null;
  });
  return row ? decryptDraftRow(row) : null;
}

export async function getDocuments(startupId: string) {
  return withReadFailover((db) =>
    db.select().from(schema.documents).where(eq(schema.documents.startupId, startupId)).orderBy(asc(schema.documents.name)),
  );
}

export async function getLinks(startupId: string) {
  return withReadFailover((db) =>
    db
      .select()
      .from(schema.shareLinks)
      .where(eq(schema.shareLinks.startupId, startupId))
      .orderBy(desc(schema.shareLinks.createdAt)),
  );
}

/** Sample-data links use predictable tokens; they must never open anything in production. */
export function isGuessableShareToken(token: string): boolean {
  return /^demo-/.test(token) && process.env.NODE_ENV === "production";
}

export async function getLinkByToken(token: string) {
  if (!token || token.length > 128 || isGuessableShareToken(token)) return null;
  return withReadFailover(async (db) => {
    const [l] = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.token, token)).limit(1);
    if (!l) return null;
    const [s] = await db.select().from(schema.startups).where(eq(schema.startups.id, l.startupId)).limit(1);
    if (!s) return null;
    const [doc] = l.documentId
      ? await db.select().from(schema.documents).where(eq(schema.documents.id, l.documentId)).limit(1)
      : [];
    const allDocs = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.startupId, s.id))
      .orderBy(asc(schema.documents.name));
    const inst = await db
      .select()
      .from(schema.instruments)
      .where(eq(schema.instruments.startupId, s.id))
      .orderBy(asc(schema.instruments.kind), asc(schema.instruments.holder));
    return { link: l, startup: s, document: doc ?? null, documents: allDocs, instruments: inst.map(decryptInstrumentRow) };
  });
}

export interface DataScope {
  /** Companies the viewer may see. */
  startupIds: Set<string>;
  /** People whose account posture the viewer may see (members of their organisations). */
  userIds?: Set<string>;
}

export async function getComplianceSnapshot(scope?: DataScope) {
  return withReadFailover(async (db) => {
    const [rawStartups, rawInstruments, rawDrafts, rawLinks, rawUsers] = await Promise.all([
      db.select().from(schema.startups).orderBy(asc(schema.startups.name)),
      db.select().from(schema.instruments),
      db.select().from(schema.drafts),
      db.select().from(schema.shareLinks),
      db.select().from(schema.workspaceUsers),
    ]);
    const inScope = (id: string) => !scope || scope.startupIds.has(id);
    const allStartups = rawStartups.filter((st) => inScope(st.id));
    const allInstruments = rawInstruments.filter((r) => inScope(r.startupId));
    const allDrafts = rawDrafts.filter((r) => inScope(r.startupId));
    const allLinks = rawLinks.filter((r) => inScope(r.startupId));
    const users = rawUsers.filter((u) => !u.deletedAt && (!scope || scope.userIds?.has(u.id)));
    const chain = await verifyAuditChain(db);
    const now = new Date();
    const encryption = getEncryptionPosture();

    const encryptedReviewNotes = allDrafts.filter((d) => isEncryptedValue(d.reviewNotes)).length;
    const totalReviewNotes = allDrafts.filter((d) => Boolean(d.reviewNotes)).length;
    const encryptedInstrumentNotes = allInstruments.filter((i) => isEncryptedValue(i.notes)).length;
    const totalInstrumentNotes = allInstruments.filter((i) => Boolean(i.notes)).length;

    const perStartup = allStartups.map((st) => {
      const inst = allInstruments.filter((i) => i.startupId === st.id);
      const cap = buildCapTable(inst.map(toDomain));
      const stDrafts = allDrafts.filter((d) => d.startupId === st.id);
      const stLinks = allLinks.filter((l) => l.startupId === st.id);
      const headroomPct = st.authorisedShares > 0 ? Math.round((cap.totalFd / st.authorisedShares) * 1000) / 10 : 0;
      const reviewedCount = stDrafts.filter((d) => d.status === "reviewed_by_human").length;
      const pendingCount = stDrafts.length - reviewedCount;
      const activeLinks = stLinks.filter((l) => linkState(l, now) === "active").length;
      const revokedOrExpired = stLinks.length - activeLinks;
      const hasNotes = cap.unconvertedNotes.length > 0;
      return {
        id: st.id,
        slug: st.slug,
        name: st.name,
        cin: st.cin,
        stage: st.stage,
        authorisedHeadroomPct: headroomPct,
        needsSh7Attention: headroomPct > 80,
        draftsTotal: stDrafts.length,
        draftsHumanReviewed: reviewedCount,
        draftsPendingHumanReview: pendingCount,
        unconvertedNotesCount: cap.unconvertedNotes.length,
        hasFemaDraftAwarenessFlag: hasNotes || st.stage.includes("Series"),
        activeLinks,
        revokedOrExpiredLinks: revokedOrExpired,
      };
    });

    const mfaEnrolledUsers = users.filter((u) => u.mfaEnabled).length;

    return {
      generatedAt: now.toISOString(),
      disclaimer:
        "This is a summary of technical readiness and draft status. It is not legal, secretarial, tax or regulatory advice. Stakethread does not file MCA21 (PAS-3, MGT-14, SH-7, SH-4) or RBI/FEMA (FC-GPR) forms for you; a qualified CS, CA or lawyer must review every filing.",
      encryption: {
        ...encryption,
        encryptedReviewNotes,
        totalReviewNotes,
        encryptedInstrumentNotes,
        totalInstrumentNotes,
      },
      auditChain: chain,
      authPosture: {
        usersCount: users.length,
        mfaEnrolledUsers,
        passwordKdf: "scrypt (N=16384, r=8, p=1, random 128-bit salt)",
        antiEnumeration: "Constant-work dummy scrypt + progressive lockout",
        csrfProtection: "Same-origin Origin/Referer + Sec-Fetch-Site enforcement (HTTP 403)",
        sessionSigning: "HMAC-SHA256 HttpOnly SameSite=Lax with global sessionVersion revocation",
      },
      frameworks: [
        {
          id: "companies-act-2013",
          name: "Companies Act, 2013 — Secretarial Draft Readiness",
          scope: "PAS-3, PAS-4, PAS-5, MGT-14, SH-7, SH-4 & SS-1/SS-2",
          status: perStartup.every((s) => s.draftsTotal > 0) ? "drafts_tracked" : "attention",
          summary: `${allDrafts.filter((d) => d.status === "reviewed_by_human").length}/${allDrafts.length} drafts signed off by a human reviewer; mandatory human CA/CS sign-off gate enforced in API.`,
        },
        {
          id: "fema-rbi",
          name: "FEMA / RBI FC-GPR & FC-TRS Draft Awareness",
          scope: "Non-resident CCPS/CCD/iSAFE reporting checklists",
          status: "advisory_draft",
          summary: "Checklists surface valuation certificate & 30-day RBI FIRMS FC-GPR reminders for qualified CA/CS verification; zero automated filing claimed.",
        },
        {
          id: "dpdp-gdpr",
          name: "India DPDP Act, 2023 & GDPR Data-Privacy Controls",
          scope: "Encryption at rest, data minimisation, expiring watermarked links and erasure requests",
          status: chain.valid ? "controls_active" : "tamper_alert",
          summary: `Per-startup HKDF-SHA256 + AES-256-GCM AAD encryption active (${encryptedReviewNotes}/${totalReviewNotes} review notes, ${encryptedInstrumentNotes}/${totalInstrumentNotes} confidential notes encrypted); ${allLinks.filter((l) => linkState(l, now) === "active").length} active watermarked links with instant revocation.`,
        },
        {
          id: "soc2-iso27001",
          name: "SOC 2 Type II / ISO 27001 Technical Controls",
          scope: "Audit hash chain, MFA, rate limiting, CSP/HSTS, failover & probes",
          status: chain.valid ? "controls_active" : "tamper_alert",
          summary: `SHA-256 audit chain (${chain.totalEntries} entries) verified=${chain.valid}; strict CSP/HSTS/COOP/CORP headers, sliding-window rate limits, and 3-state circuit breakers active.`,
        },
      ],
      circuits: listCircuitSnapshots(),
      startups: perStartup,
    };
  });
}

export async function getPortalHubData(scope?: DataScope) {
  return withReadFailover(async (db) => {
    const [rawStartups, rawInstruments, rawDrafts, rawLinks] = await Promise.all([
      db.select().from(schema.startups).orderBy(asc(schema.startups.name)),
      db.select().from(schema.instruments),
      db.select().from(schema.drafts).orderBy(desc(schema.drafts.createdAt)),
      db.select().from(schema.shareLinks).orderBy(desc(schema.shareLinks.createdAt)),
    ]);
    const inScope = (id: string) => !scope || scope.startupIds.has(id);
    const allStartups = rawStartups.filter((st) => inScope(st.id));
    const allInstruments = rawInstruments.filter((r) => inScope(r.startupId));
    const allDrafts = rawDrafts.filter((r) => inScope(r.startupId));
    const allLinks = rawLinks.filter((r) => inScope(r.startupId));
    const audit = await verifyAuditChain(db);
    const now = new Date();
    const startupById = new Map(allStartups.map((s) => [s.id, s]));

    const startups = allStartups.map((st) => {
      const inst = allInstruments.filter((i) => i.startupId === st.id);
      const cap = buildCapTable(inst.map(toDomain));
      const stDrafts = allDrafts.filter((d) => d.startupId === st.id);
      const stLinks = allLinks.filter((l) => l.startupId === st.id);
      const founderPct = cap.holdings.filter((h) => h.holderType === "founder").reduce((a, h) => a + h.fdPct, 0);
      return {
        id: st.id,
        slug: st.slug,
        name: st.name,
        cin: st.cin,
        stage: st.stage,
        city: st.city,
        state: st.state,
        latestValuationInr: st.latestValuationInr,
        founderPct,
        pendingDrafts: stDrafts.filter((d) => d.status !== "reviewed_by_human").length,
        activeLinks: stLinks.filter((l) => linkState(l, now) === "active").length,
      };
    });

    const pendingDrafts = allDrafts
      .filter((d) => d.status !== "reviewed_by_human")
      .slice(0, 12)
      .map((d) => {
        const st = startupById.get(d.startupId);
        return {
          id: d.id,
          title: d.title,
          type: d.type,
          status: d.status,
          reviewer: d.reviewer,
          startupName: st?.name ?? "Unknown startup",
          startupSlug: st?.slug ?? "",
          createdAt: d.createdAt.toISOString(),
        };
      });

    const activeLinks = allLinks
      .filter((l) => linkState(l, now) === "active")
      .slice(0, 12)
      .map((l) => {
        const st = startupById.get(l.startupId);
        return {
          id: l.id,
          token: l.token,
          recipientLabel: l.recipientLabel,
          role: l.role,
          expiresAt: l.expiresAt.toISOString(),
          startupName: st?.name ?? "Unknown startup",
          startupSlug: st?.slug ?? "",
        };
      });

    return {
      startups,
      pendingDrafts,
      activeLinks,
      auditSummary: {
        valid: audit.valid,
        totalEntries: audit.totalEntries,
        headHash: audit.headHash,
      },
    };
  });
}

/**
 * Securities ledger and stakeholder profiles for one company. Reads the primary (not the replica) because it
 * first gives any pre-ledger instruments their opening balances.
 */
export async function getLedgerData(startup: StartupRow) {
  const db = await getDb();
  await ensureLedger(db, startup);
  const [events, stakeholders] = await Promise.all([loadLedger(db, startup.id), loadStakeholders(db, startup.id)]);
  return { events, stakeholders };
}
