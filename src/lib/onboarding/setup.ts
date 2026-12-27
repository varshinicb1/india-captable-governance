import { and, eq, like, not } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { assignOpsCompanyToFirm } from "@/lib/access/ops-guard";
import { createCompany, saveLetterhead, type OpsDocCategory } from "@/lib/ops/store";
import { listComplianceDeadlines } from "@/lib/ops/extended-store";
import { decodeIdentity, mergeIdentities } from "./identity";
import { leftoverTokens } from "./kit";
import { cityFromAddress } from "@/lib/templates/context";
import crypto from "node:crypto";
import { jurisdictionColumns } from "@/jurisdictions/registry";

/**
 * Server side of onboarding: the cap-table record for a new company, client companies for CA/CS firms, and
 * saving the generated kit to the document vault. Every function takes a firm id the caller has already been
 * authorised for; none of them reads the firm from the request.
 */

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/\b(private|pvt|limited|ltd|llp|opc)\b\.?/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "company"
  );
}

async function uniqueSlug(name: string): Promise<string> {
  const db = await getDb();
  const base = slugify(name);
  let slug = base;
  for (let n = 2; n < 200; n++) {
    const [clash] = await db.select({ id: schema.startups.id }).from(schema.startups).where(eq(schema.startups.slug, slug)).limit(1);
    if (!clash) return slug;
    slug = `${base}-${n}`;
  }
  return `${base}-${crypto.randomBytes(3).toString("hex")}`;
}

/** The firm's existing (non-sample) company with this exact name, if any. */
export async function findStartupByName(firmId: string, name: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.startups)
    .where(and(eq(schema.startups.firmId, firmId), eq(schema.startups.name, name.trim()), not(like(schema.startups.slug, "sample-%"))))
    .limit(1);
  return row ?? null;
}

export interface CompanyBasics {
  name: string;
  cin?: string;
  gstin?: string;
  address?: string;
  founderName?: string;
}

/**
 * The cap-table record for a company, created once. Returns the existing record when the firm already has a
 * (non-sample) company with this name, so running onboarding twice doesn't duplicate it.
 */
export async function ensureStartupRecord(firmId: string, input: CompanyBasics, summary: string) {
  const db = await getDb();
  const existing = await findStartupByName(firmId, input.name);
  const [firm] = existing ? [] : await db.select({ country: schema.firms.country }).from(schema.firms).where(eq(schema.firms.id, firmId)).limit(1);
  const place = existing ? { country: existing.country, jurisdiction: existing.jurisdiction, currency: existing.currency } : jurisdictionColumns(firm?.country);
  const id = mergeIdentities(decodeIdentity(input.cin ?? ""), decodeIdentity(input.gstin ?? ""));
  const values = {
    name: input.name,
    cin: input.cin?.trim().toUpperCase() || (place.country === "IN" ? "CIN pending" : ""),
    sector: id.industry || "Unspecified",
    city: (input.address && cityFromAddress(input.address)) || "—",
    state: id.state || "—",
    stage: id.companyType || "Private company",
    incorporationYear: id.incorporationYear ?? new Date().getFullYear(),
    founderName: input.founderName?.trim() || "—",
  };
  if (existing) {
    const [updated] = await db.update(schema.startups).set(values).where(eq(schema.startups.id, existing.id)).returning();
    return { startup: updated!, created: false };
  }
  const [created] = await db
    .insert(schema.startups)
    .values({
      firmId,
      ...place,
      slug: await uniqueSlug(input.name),
      faceValueInr: 10,
      authorisedShares: 1_000_000,
      latestValuationInr: 0,
      summary,
      nextAction: "Review the company kit and sign the first board resolutions",
      ...values,
    })
    .returning();
  return { startup: created!, created: true };
}

export interface ClientInput extends CompanyBasics {
  email?: string;
  phone?: string;
}

/**
 * A CA/CS firm's client: the cap-table record plus an operations profile (letterhead, calendar) filled from the
 * CIN/GSTIN. Fields we can't know stay blank; nothing is invented.
 */
/** The firm's operations profile with exactly this company name, if there is one. */
export async function opsCompanyNamed(firmId: string, name: string): Promise<string | null> {
  const db = await getDb();
  const [row] = rowsOf(
    await db.execute(sql`SELECT "id" FROM "company_letterheads" WHERE "firm_id" = ${firmId}::uuid AND "company_name" = ${name} LIMIT 1`),
  );
  return row?.id ? String(row.id) : null;
}

export async function createClientCompany(firmId: string, input: ClientInput) {
  const { startup, created } = await ensureStartupRecord(firmId, input, "Client added during onboarding.");
  let opsId = await opsCompanyNamed(firmId, input.name);
  if (!opsId) {
    const company = await createCompany({ companyName: input.name, domain: "", jurisdiction: startup.country || "IN" });
    await assignOpsCompanyToFirm(company.id, firmId);
    opsId = company.id;
  }
  const id = mergeIdentities(decodeIdentity(input.cin ?? ""), decodeIdentity(input.gstin ?? ""));
  const lh = await saveLetterhead(
    {
      companyName: input.name,
      cin: id.cin ?? "",
      gstin: id.gstin ?? "",
      registeredAddress: input.address?.trim() ?? "",
      email: input.email?.trim() ?? "",
      phone: input.phone?.trim() ?? "",
      tagline: id.companyType ?? "",
      watermarkEnabled: false,
    },
    opsId,
  );
  // Fills the statutory calendar (GST/TDS/ROC dates) for the new client.
  const deadlines = await listComplianceDeadlines(opsId).catch(() => []);
  return { startup, created, opsCompanyId: lh.id, deadlines: deadlines.length };
}

export interface KitDocInput {
  templateId: string;
  title: string;
  category: OpsDocCategory;
  text: string;
}

export const MAX_KIT_DOCS = 16;

/** Validates generated documents: right size, real category, and no leftover template tokens. */
export function validateKitDocs(raw: unknown): KitDocInput[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return "Nothing to save.";
  if (raw.length > MAX_KIT_DOCS) return `At most ${MAX_KIT_DOCS} documents at a time.`;
  const out: KitDocInput[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") return "Bad document.";
    const d = r as Record<string, unknown>;
    const templateId = typeof d.templateId === "string" && /^[a-z0-9-]{2,60}$/.test(d.templateId) ? d.templateId : null;
    const title = typeof d.title === "string" ? d.title.trim().slice(0, 160) : "";
    const category = d.category === "hr" || d.category === "cs" || d.category === "legal" ? d.category : null;
    const text = typeof d.text === "string" ? d.text.trim() : "";
    if (!templateId || !category || title.length < 2) return "Each document needs a template, a title and a category.";
    if (text.length < 20 || text.length > 60_000) return `“${title}” is empty or too long.`;
    const left = leftoverTokens(text);
    if (left.length) return `“${title}” still has unfilled placeholders: ${left.slice(0, 3).join(", ")}.`;
    out.push({ templateId, title, category, text });
  }
  return out;
}

/**
 * Saves the kit to the vault as drafts. Re-running replaces the earlier unsigned kit copies of the same
 * documents, so the vault never fills up with duplicates; anything already signed is kept.
 */
export async function saveKitDocuments(companyId: string, docs: KitDocInput[], createdBy: string, counterparty: string) {
  const db = await getDb();
  const types = docs.map((d) => `kit:${d.templateId}`);
  await db.execute(
    sql`DELETE FROM "ops_documents" WHERE "company_id" = ${companyId} AND "status" <> 'signed' AND "doc_type" IN (${sql.join(
      types.map((t) => sql`${t}`),
      sql`, `,
    )})`,
  );
  const now = new Date().toISOString();
  const rows = docs.map((d) => ({ id: `doc_${crypto.randomBytes(6).toString("hex")}`, ...d }));
  await db.execute(sql`
    INSERT INTO "ops_documents" ("id", "company_id", "category", "doc_type", "title", "counterparty", "status", "body_text", "created_by", "created_at")
    VALUES ${sql.join(
      rows.map((r) => sql`(${r.id}, ${companyId}, ${r.category}, ${`kit:${r.templateId}`}, ${r.title}, ${counterparty}, 'draft', ${r.text}, ${createdBy}, ${now})`),
      sql`, `,
    )}
  `);
  return rows.map((r) => ({ id: r.id, templateId: r.templateId, title: r.title }));
}

/** Kit documents already in the vault for this company. */
export async function listKitDocuments(companyId: string): Promise<Array<{ id: string; docType: string; category: string; title: string; status: string }>> {
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(
      sql`SELECT "id", "doc_type", "category", "title", "status" FROM "ops_documents" WHERE "company_id" = ${companyId} AND "doc_type" LIKE 'kit:%' ORDER BY "created_at" ASC`,
    ),
  );
  return rows.map((r) => ({
    id: String(r.id),
    docType: String(r.doc_type),
    category: String(r.category),
    title: String(r.title),
    status: String(r.status),
  }));
}
