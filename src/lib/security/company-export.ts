import { asc, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { buildZip, type ZipEntry } from "@/lib/onboarding/kit-files";
import { loadStakeholders } from "@/lib/registers/ledger";
import { decryptOptionalField } from "./crypto";
import { listPrivacy } from "./privacy";

/**
 * Self-serve export of one company: every record we hold, as CSV files plus one JSON file, in a ZIP.
 * Shows customers they are never locked in, and answers DPDP access requests in one download.
 * Uploaded files themselves are listed (not copied), since they can be large; each opens from the vault.
 */

/** A record that can't be decrypted shouldn't stop the whole export. */
function openField(v: string | null, startupId: string, id: string): string | null {
  try {
    return decryptOptionalField(v, startupId, id);
  } catch {
    return "[could not decrypt]";
  }
}

export function toCsv(rows: Array<Record<string, unknown>>, columns?: string[]): string {
  const cols = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    if (v == null) return "";
    let s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
    // Stop spreadsheet formula injection from names like "=HYPERLINK(...)".
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n";
}

export async function buildCompanyExport(startupId: string, exportedBy: string): Promise<{ zip: Uint8Array; fileName: string; counts: Record<string, number> }> {
  const db = await getDb();
  const [startup] = await db.select().from(schema.startups).where(eq(schema.startups.id, startupId)).limit(1);
  if (!startup) throw new Error("Company not found");

  const [instruments, ledger, stakeholders, drafts, documents, links, filings, imports, audit] = await Promise.all([
    db.select().from(schema.instruments).where(eq(schema.instruments.startupId, startupId)).orderBy(asc(schema.instruments.holder)),
    db.select().from(schema.securitiesEvents).where(eq(schema.securitiesEvents.startupId, startupId)).orderBy(asc(schema.securitiesEvents.eventDate)),
    loadStakeholders(db, startupId),
    db.select().from(schema.drafts).where(eq(schema.drafts.startupId, startupId)).orderBy(desc(schema.drafts.createdAt)),
    db.select().from(schema.documents).where(eq(schema.documents.startupId, startupId)),
    db.select().from(schema.shareLinks).where(eq(schema.shareLinks.startupId, startupId)),
    db.select().from(schema.filingStatuses).where(eq(schema.filingStatuses.startupId, startupId)),
    db.select().from(schema.importBatches).where(eq(schema.importBatches.startupId, startupId)),
    db.select().from(schema.auditLogs).where(eq(schema.auditLogs.startupId, startupId)).orderBy(asc(schema.auditLogs.seq)),
  ]);
  const capital = await import("@/lib/capital/store").then((m) => m.listCapitalEntries(startupId)).catch(() => []);
  const privacy = await listPrivacy(startupId).catch(() => ({ consents: [], requests: [] }));

  const capTable = instruments.map((r) => ({
    id: r.id, holder: r.holder, holderType: r.holderType, kind: r.kind, series: r.series, shares: r.shares, vestedShares: r.vestedShares,
    investedInr: r.investedInr, conversionRatio: r.conversionRatio, liqMultiple: r.liqMultiple, participating: r.participating,
    participationCapMultiple: r.participationCapMultiple, seniority: r.seniority, strikeInr: r.strikeInr, interestPct: r.interestPct,
    discountPct: r.discountPct, capInr: r.capInr, paidToDateInr: r.paidToDateInr, issueDate: r.issueDate,
    notes: openField(r.notes, startupId, r.id),
  }));
  const draftRows = drafts.map((d) => ({
    id: d.id, type: d.type, title: d.title, status: d.status, generator: d.generator, reviewer: d.reviewer,
    reviewNotes: openField(d.reviewNotes, startupId, d.id), reviewedAt: d.reviewedAt, createdAt: d.createdAt, body: d.body,
  }));
  const linkRows = links.map((l) => ({ id: l.id, documentId: l.documentId, recipient: l.recipientLabel, role: l.role, expiresAt: l.expiresAt, revokedAt: l.revokedAt, createdAt: l.createdAt }));
  const auditRows = audit.map((a) => ({ seq: a.seq, createdAt: a.createdAt, actor: a.actor, action: a.action, resourceType: a.resourceType, resourceId: a.resourceId, summary: a.summary, prevHash: a.prevHash, entryHash: a.entryHash }));
  const stakeholderRows = stakeholders.map((s) => ({
    name: s.name, holderType: s.holderType, category: s.category, email: s.email, pan: s.pan, address: s.address, nationality: s.nationality,
    residentStatus: s.residentStatus, fatherOrSpouseName: s.fatherOrSpouseName, occupation: s.occupation, folio: s.folio,
  }));

  const exportedAt = new Date().toISOString();
  const company = {
    name: startup.name, slug: startup.slug, cin: startup.cin, sector: startup.sector, city: startup.city, state: startup.state, stage: startup.stage,
    incorporationYear: startup.incorporationYear, faceValueInr: startup.faceValueInr, authorisedShares: startup.authorisedShares,
    latestValuationInr: startup.latestValuationInr, founderName: startup.founderName,
  };
  const counts = {
    capTable: capTable.length, ledger: ledger.length, stakeholders: stakeholderRows.length, drafts: draftRows.length, documents: documents.length,
    shareLinks: linkRows.length, filings: filings.length, capital: capital.length, audit: auditRows.length,
    consents: privacy.consents.length, privacyRequests: privacy.requests.length,
  };
  const all = {
    format: "stakethread-company-export/1", exportedAt, exportedBy, company, counts,
    capTable, ledger, stakeholders: stakeholderRows, capitalRecords: capital, filingStatuses: filings, imports, drafts: draftRows,
    documents, shareLinks: linkRows, privacy, auditTrail: auditRows,
  };
  const readme = [
    `Stakethread export: ${startup.name}`,
    `Exported ${exportedAt} by ${exportedBy}.`,
    "",
    "company.json        Everything below in one file (format stakethread-company-export/1).",
    "cap-table.csv       Current holdings, one row per instrument.",
    "share-ledger.csv    Every allotment, transfer, grant and cancellation, oldest first.",
    "stakeholders.csv    Register details (PAN and address are personal data: store this file securely).",
    "capital.csv         Application money, valuation reports, exercises and dividends.",
    "filings.csv         Review and filing status of each filing pack.",
    "documents.csv       Data room documents (files open from the vault in the app).",
    "share-links.csv     Data room links you created, with recipients and expiry.",
    "drafts.csv          Resolutions and other drafts, with review notes.",
    "consents.csv        DPDP consent records.",
    "privacy-requests.csv DPDP data-rights requests and their outcome.",
    "audit-trail.csv     This company's audit entries with their SHA-256 hashes.",
    "",
    "Each company's audit entries are part of one hash chain shared by the whole workspace; verify the full chain from Audit trail > Export.",
  ].join("\r\n");

  const enc = new TextEncoder();
  const files: Array<[string, string]> = [
    ["README.txt", readme],
    ["company.json", JSON.stringify(all, null, 2)],
    ["cap-table.csv", toCsv(capTable)],
    ["share-ledger.csv", toCsv(ledger.map((e) => ({ ...e, startupId: undefined })), ["eventDate", "eventType", "kind", "series", "holder", "counterparty", "quantity", "pricePerUnit", "amountInr", "source", "notes", "id"])],
    ["stakeholders.csv", toCsv(stakeholderRows)],
    ["capital.csv", toCsv(capital as unknown as Array<Record<string, unknown>>)],
    ["filings.csv", toCsv(filings.map(({ startupId: _s, ...f }) => f))],
    ["documents.csv", toCsv(documents.map(({ startupId: _s, ...d }) => d))],
    ["share-links.csv", toCsv(linkRows)],
    ["drafts.csv", toCsv(draftRows)],
    ["consents.csv", toCsv(privacy.consents as unknown as Array<Record<string, unknown>>)],
    ["privacy-requests.csv", toCsv(privacy.requests as unknown as Array<Record<string, unknown>>)],
    ["audit-trail.csv", toCsv(auditRows)],
  ];
  const entries: ZipEntry[] = files.map(([name, text]) => ({ name: `${startup.slug}/${name}`, data: enc.encode(text) }));
  return { zip: buildZip(entries), fileName: `${startup.slug}-stakethread-export-${exportedAt.slice(0, 10)}.zip`, counts };
}
