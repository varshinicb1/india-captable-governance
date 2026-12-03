import crypto from "node:crypto";
import { currencyFor } from "@/jurisdictions/countries";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { defaultDesign, parseDesignJson, type LetterheadDesign, type TemplateId } from "@/lib/letterhead/design";

export type LetterheadStyle = TemplateId;
export type OpsDocCategory = "hr" | "cs" | "legal";
export type OpsDocStatus = "draft" | "review" | "signed";
export type HrPortalRole = "Founder / Admin" | "HR Manager" | "CA / CS" | "Employee";
/**
 * Country of the operations profile: ISO 3166-1 alpha-2. "IN" and "US" have their own letterhead and document
 * defaults here; other countries get neutral defaults, and their rules come from the jurisdiction pack
 * (src/jurisdictions). Every existing row is "IN" or "US".
 */
export type CompanyJurisdiction = "IN" | "US" | (string & {});
export type CompanyCurrency = "INR" | "USD" | (string & {});

export interface CompanyLetterhead {
  id: string;
  domain: string;
  jurisdiction: CompanyJurisdiction;
  currency: CompanyCurrency;
  companyName: string;
  tagline: string;
  cin: string; // CIN for India, Delaware File # for US
  gstin: string; // GSTIN for India, EIN for US
  registeredAddress: string;
  email: string;
  phone: string;
  website: string;
  logoDataUrl: string | null;
  accentColor: string;
  templateStyle: LetterheadStyle;
  watermarkEnabled: boolean;
  watermarkText: string;
  watermarkOpacity: number; // 0.03 to 0.16
  signatoryName: string;
  signatoryTitle: string;
  footerNote: string;
  /** Extended designer settings: palette, fonts, extra registration numbers, seal and signature. */
  design: LetterheadDesign;
  updatedAt: string;
}

export interface OpsDocumentRecord {
  id: string;
  companyId: string;
  category: OpsDocCategory;
  docType: string;
  title: string;
  counterparty: string;
  status: OpsDocStatus;
  bodyText: string;
  createdBy: string;
  createdAt: string;
}

export interface HrEmployeeRecord {
  id: string;
  companyId: string;
  employeeCode: string;
  fullName: string;
  email: string;
  department: string;
  designation: string;
  portalRole: HrPortalRole;
  annualCtcInr: number; // Annual compensation in company currency (INR or USD)
  esopOptions: number;
  joiningDate: string;
  status: "active" | "onboarding" | "exited";
}

export interface FinanceTxRecord {
  id: string;
  companyId: string;
  txType: "pay_in" | "pay_out";
  category: string;
  partyName: string;
  description: string;
  amountInr: number; // Amount in company currency (INR or USD)
  commissionRatePct: number;
  commissionAgent: string | null;
  commissionAmountInr: number;
  commissionStatus: "none" | "pending" | "paid";
  txDate: string;
  referenceNo: string;
}

export const DEFAULT_COMPANY_ID = "mldynamic";

// Bespoke crisp inline SVG logos (data URLs) for our two flagship seeded companies
const MLDYNAMIC_LOGO_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#047857"/><path d="M16 44V20l10 12 10-12v24" fill="none" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M42 20h6c4.5 0 8 3.5 8 12s-3.5 12-8 12h-6V20z" fill="none" stroke="#a7f3d0" stroke-width="4" stroke-linejoin="round"/></svg>`,
)}`;

const VIDYUTHLABS_LOGO_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f172a"/><path d="M35 12L18 35h13l-2 17 17-23H33l2-17z" fill="#38bdf8" stroke="#e0f2fe" stroke-width="2" stroke-linejoin="round"/></svg>`,
)}`;

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  if (res && typeof res === "object" && "rows" in res && Array.isArray((res as { rows: unknown }).rows)) {
    return (res as { rows: Array<Record<string, unknown>> }).rows;
  }
  return [];
}

let bootstrapPromise: Promise<void> | null = null;

export async function ensureOpsTables(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = runEnsureOpsTables().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  return bootstrapPromise;
}

async function runEnsureOpsTables(): Promise<void> {
  const db = await getDb();

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "company_letterheads" (
      "id" text PRIMARY KEY,
      "domain" text NOT NULL DEFAULT '',
      "jurisdiction" text NOT NULL DEFAULT 'IN',
      "currency" text NOT NULL DEFAULT 'INR',
      "company_name" text NOT NULL,
      "tagline" text NOT NULL DEFAULT '',
      "cin" text NOT NULL DEFAULT '',
      "gstin" text NOT NULL DEFAULT '',
      "registered_address" text NOT NULL DEFAULT '',
      "email" text NOT NULL DEFAULT '',
      "phone" text NOT NULL DEFAULT '',
      "website" text NOT NULL DEFAULT '',
      "logo_data_url" text,
      "accent_color" text NOT NULL DEFAULT '#047857',
      "template_style" text NOT NULL DEFAULT 'executive',
      "watermark_enabled" boolean NOT NULL DEFAULT true,
      "watermark_text" text NOT NULL DEFAULT '',
      "watermark_opacity" real NOT NULL DEFAULT 0.06,
      "signatory_name" text NOT NULL DEFAULT '',
      "signatory_title" text NOT NULL DEFAULT 'Director',
      "footer_note" text NOT NULL DEFAULT '',
      "updated_at" text NOT NULL
    )
  `);

  // Safe migrations for existing databases upgraded from single-company schema
  await db.execute(sql`ALTER TABLE "company_letterheads" ADD COLUMN IF NOT EXISTS "domain" text NOT NULL DEFAULT ''`);
  await db.execute(sql`ALTER TABLE "company_letterheads" ADD COLUMN IF NOT EXISTS "jurisdiction" text NOT NULL DEFAULT 'IN'`);
  await db.execute(sql`ALTER TABLE "company_letterheads" ADD COLUMN IF NOT EXISTS "currency" text NOT NULL DEFAULT 'INR'`);
  await db.execute(sql`ALTER TABLE "company_letterheads" ADD COLUMN IF NOT EXISTS "watermark_enabled" boolean NOT NULL DEFAULT true`);
  await db.execute(sql`ALTER TABLE "company_letterheads" ADD COLUMN IF NOT EXISTS "watermark_text" text NOT NULL DEFAULT ''`);
  await db.execute(sql`ALTER TABLE "company_letterheads" ADD COLUMN IF NOT EXISTS "watermark_opacity" real NOT NULL DEFAULT 0.06`);
  await db.execute(sql`ALTER TABLE "company_letterheads" ADD COLUMN IF NOT EXISTS "design_json" text NOT NULL DEFAULT ''`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "ops_documents" (
      "id" text PRIMARY KEY,
      "company_id" text NOT NULL DEFAULT 'mldynamic',
      "category" text NOT NULL,
      "doc_type" text NOT NULL,
      "title" text NOT NULL,
      "counterparty" text NOT NULL DEFAULT '',
      "status" text NOT NULL DEFAULT 'draft',
      "body_text" text NOT NULL,
      "created_by" text NOT NULL DEFAULT 'Operator',
      "created_at" text NOT NULL
    )
  `);
  await db.execute(sql`ALTER TABLE "ops_documents" ADD COLUMN IF NOT EXISTS "company_id" text NOT NULL DEFAULT 'mldynamic'`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "hr_employees" (
      "id" text PRIMARY KEY,
      "company_id" text NOT NULL DEFAULT 'mldynamic',
      "employee_code" text NOT NULL,
      "full_name" text NOT NULL,
      "email" text NOT NULL,
      "department" text NOT NULL,
      "designation" text NOT NULL,
      "portal_role" text NOT NULL DEFAULT 'Employee',
      "annual_ctc_inr" integer NOT NULL DEFAULT 0,
      "esop_options" integer NOT NULL DEFAULT 0,
      "joining_date" text NOT NULL,
      "status" text NOT NULL DEFAULT 'active'
    )
  `);
  await db.execute(sql`ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "company_id" text NOT NULL DEFAULT 'mldynamic'`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "finance_transactions" (
      "id" text PRIMARY KEY,
      "company_id" text NOT NULL DEFAULT 'mldynamic',
      "tx_type" text NOT NULL,
      "category" text NOT NULL,
      "party_name" text NOT NULL,
      "description" text NOT NULL DEFAULT '',
      "amount_inr" integer NOT NULL,
      "commission_rate_pct" real NOT NULL DEFAULT 0,
      "commission_agent" text,
      "commission_amount_inr" integer NOT NULL DEFAULT 0,
      "commission_status" text NOT NULL DEFAULT 'none',
      "tx_date" text NOT NULL,
      "reference_no" text NOT NULL DEFAULT ''
    )
  `);
  await db.execute(sql`ALTER TABLE "finance_transactions" ADD COLUMN IF NOT EXISTS "company_id" text NOT NULL DEFAULT 'mldynamic'`);

  // Clean up legacy 'primary' row if migrating
  await db.execute(sql`DELETE FROM "company_letterheads" WHERE "id" = 'primary'`);

  const nowIso = new Date().toISOString();

  // Seed Company 1: ML Dynamic Solutions Private Limited (mldynamic.com — India Pvt Ltd)
  await db.execute(sql`
    INSERT INTO "company_letterheads" (
      "id", "domain", "jurisdiction", "currency", "company_name", "tagline", "cin", "gstin", "registered_address",
      "email", "phone", "website", "logo_data_url", "accent_color", "template_style",
      "watermark_enabled", "watermark_text", "watermark_opacity",
      "signatory_name", "signatory_title", "footer_note", "updated_at"
    ) VALUES (
      'mldynamic',
      'mldynamic.com',
      'IN',
      'INR',
      'ML Dynamic Solutions Private Limited',
      'Enterprise AI, Governance & Cloud Software Systems',
      'U62099TS2025PTC197309',
      '',
      '606, 6th Floor, Gowra Fountainhead, Patrika Nagar, Madhapur, Hi-Tech City, Hyderabad, Telangana 500081, India',
      'info@mldynamic.com',
      '+91 93939 77222',
      'https://mldynamic.com',
      ${MLDYNAMIC_LOGO_SVG},
      '#047857',
      'executive',
      true,
      'ML DYNAMIC SOLUTIONS',
      0.06,
      'Managing Director',
      'Director & Authorized Signatory',
      'Incorporated under the Companies Act, 2013 · Hyderabad, Telangana, India · mldynamic.com',
      ${nowIso}
    ) ON CONFLICT ("id") DO NOTHING
  `);

  // Seed Company 2: Vidyuth Labs, Inc. (vidyuthlabs.com — US Delaware C-Corp)
  await db.execute(sql`
    INSERT INTO "company_letterheads" (
      "id", "domain", "jurisdiction", "currency", "company_name", "tagline", "cin", "gstin", "registered_address",
      "email", "phone", "website", "logo_data_url", "accent_color", "template_style",
      "watermark_enabled", "watermark_text", "watermark_opacity",
      "signatory_name", "signatory_title", "footer_note", "updated_at"
    ) VALUES (
      'vidyuthlabs',
      'vidyuthlabs.com',
      'US',
      'USD',
      'Vidyuth Labs, Inc.',
      'Applied AI Infrastructure & Energy-Grade Compute Systems',
      'DE-7429183',
      '88-4192750',
      '548 Market St, PMB 41820, San Francisco, CA 94104, United States',
      'legal@vidyuthlabs.com',
      '+1 (415) 890-4210',
      'https://vidyuthlabs.com',
      ${VIDYUTHLABS_LOGO_SVG},
      '#1e3a8a',
      'modern',
      true,
      'VIDYUTH LABS, INC.',
      0.06,
      'Chief Executive Officer',
      'Director & President',
      'Delaware C-Corporation · Registered in San Francisco, CA · vidyuthlabs.com',
      ${nowIso}
    ) ON CONFLICT ("id") DO NOTHING
  `);

  // Seed HR employees for both companies (idempotent)
  const seedEmps = [
    // ML Dynamic Solutions (India)
    ["emp_01", "mldynamic", "MLDS-001", "Aarav Deshmukh", "aarav@mldynamic.com", "Executive", "Co-Founder & Director", "Founder / Admin", 2800000, 120000, "2025-04-01", "active"],
    ["emp_02", "mldynamic", "MLDS-002", "Priya Nair", "priya@mldynamic.com", "People & HR", "Head of People Operations", "HR Manager", 1800000, 25000, "2025-06-15", "active"],
    ["emp_03", "mldynamic", "MLDS-003", "Rohan Kulkarni", "rohan@mldynamic.com", "Engineering", "Senior Full-Stack Engineer", "Employee", 2200000, 18000, "2025-08-01", "active"],
    ["emp_04", "mldynamic", "MLDS-004", "Ananya Iyer", "ananya@mldynamic.com", "Compliance & Legal", "Company Secretary (ACS)", "CA / CS", 1600000, 12000, "2025-09-10", "active"],
    // Vidyuth Labs, Inc. (USA)
    ["emp_us_01", "vidyuthlabs", "VL-001", "Aarav Deshmukh", "aarav@vidyuthlabs.com", "Executive", "Founder & CEO (Multi-Entity Director)", "Founder / Admin", 185000, 1500000, "2025-05-01", "active"],
    ["emp_us_02", "vidyuthlabs", "VL-002", "Elena Vance", "elena@vidyuthlabs.com", "Engineering", "Principal Systems Architect", "Employee", 175000, 125000, "2025-07-15", "active"],
    ["emp_us_03", "vidyuthlabs", "VL-003", "Marcus Chen", "marcus@vidyuthlabs.com", "Finance & Ops", "Head of US Operations", "HR Manager", 145000, 65000, "2025-09-01", "active"],
  ] as const;

  for (const e of seedEmps) {
    await db.execute(sql`
      INSERT INTO "hr_employees" (
        "id", "company_id", "employee_code", "full_name", "email", "department", "designation",
        "portal_role", "annual_ctc_inr", "esop_options", "joining_date", "status"
      ) VALUES (${e[0]}, ${e[1]}, ${e[2]}, ${e[3]}, ${e[4]}, ${e[5]}, ${e[6]}, ${e[7]}, ${e[8]}, ${e[9]}, ${e[10]}, ${e[11]})
      ON CONFLICT ("id") DO NOTHING
    `);
  }

  // Seed Finance transactions for both companies (idempotent)
  const seedTx = [
    // ML Dynamic Solutions (INR)
    ["tx_01", "mldynamic", "pay_in", "Client Revenue", "Kaveri Agritech Pvt Ltd", "Annual Enterprise SaaS Retainer", 1200000, 10, "Vikram Menon (Channel Partner)", 120000, "pending", "2026-11-05", "INV-2026-101"],
    ["tx_02", "mldynamic", "pay_in", "Client Revenue", "Dhanu Climate Solutions", "Multi-Entity Governance Suite (Annual)", 1850000, 8, "Meera Joshi (Sales Lead)", 148000, "paid", "2026-11-12", "INV-2026-102"],
    ["tx_03", "mldynamic", "pay_out", "Payroll", "Monthly Team Payroll (Nov 2026)", "Salaries, PF & TDS remittances", 700000, 0, null, 0, "none", "2026-11-25", "PAY-2026-11"],
    ["tx_04", "mldynamic", "pay_out", "Commission", "Meera Joshi (Sales Lead)", "8% Partner commission for INV-2026-102", 148000, 0, null, 0, "none", "2026-11-18", "COM-2026-02"],
    ["tx_05", "mldynamic", "pay_out", "Operations", "Google Cloud & Infrastructure", "Cloud Run, Postgres & Security Hosting", 95000, 0, null, 0, "none", "2026-11-20", "OPS-2026-11"],
    // Vidyuth Labs, Inc. (USD)
    ["tx_us_01", "vidyuthlabs", "pay_in", "Client Revenue", "Helios Grid Systems (US)", "Annual Enterprise Compute License", 140000, 10, "Apex Valley Partners LLC", 14000, "pending", "2026-11-08", "US-INV-401"],
    ["tx_us_02", "vidyuthlabs", "pay_in", "Client Revenue", "Northstar AI Corp", "Q4 Production SLA & Advisory", 85000, 5, "David Park (Enterprise AE)", 4250, "paid", "2026-11-15", "US-INV-402"],
    ["tx_us_03", "vidyuthlabs", "pay_out", "Payroll", "US Payroll (Nov 2026)", "W-2 Salaries, FICA & 401(k)", 42000, 0, null, 0, "none", "2026-11-26", "US-PAY-11"],
    ["tx_us_04", "vidyuthlabs", "pay_out", "Commission", "David Park (Enterprise AE)", "5% AE commission on US-INV-402", 4250, 0, null, 0, "none", "2026-11-19", "US-COM-02"],
    ["tx_us_05", "vidyuthlabs", "pay_out", "Legal & Compliance", "Delaware Franchise & 409A Audit", "Annual DE Registered Agent & 409A", 6500, 0, null, 0, "none", "2026-11-21", "US-LEG-11"],
  ] as const;

  for (const t of seedTx) {
    await db.execute(sql`
      INSERT INTO "finance_transactions" (
        "id", "company_id", "tx_type", "category", "party_name", "description", "amount_inr",
        "commission_rate_pct", "commission_agent", "commission_amount_inr", "commission_status", "tx_date", "reference_no"
      ) VALUES (${t[0]}, ${t[1]}, ${t[2]}, ${t[3]}, ${t[4]}, ${t[5]}, ${t[6]}, ${t[7]}, ${t[8]}, ${t[9]}, ${t[10]}, ${t[11]}, ${t[12]})
      ON CONFLICT ("id") DO NOTHING
    `);
  }

  // Seed executed starter documents for both companies (idempotent)
  const seedDocs = [
    [
      "doc_seed_in_1",
      "mldynamic",
      "cs",
      "cs-board-allotment",
      "Board Resolution — Share Allotment (PAS-3) — Peak India Seed Fund I",
      "Peak India Seed Fund I",
      "signed",
      "CERTIFIED TRUE COPY OF THE RESOLUTION PASSED AT THE MEETING OF THE BOARD OF DIRECTORS OF ML DYNAMIC SOLUTIONS PRIVATE LIMITED\n\nRESOLVED THAT pursuant to Sections 42 and 62(1)(c) of the Companies Act, 2013, the Board hereby approves the allotment of 10,000 shares at ₹1,250 per share (aggregating to ₹1,25,00,000) to Peak India Seed Fund I, and authorizes filing of e-Form PAS-3 and issuance of Form SH-1 certificates.",
      "Company Secretary",
      "2026-11-12T10:30:00.000Z",
    ],
    [
      "doc_seed_in_2",
      "mldynamic",
      "hr",
      "hr-offer-letter",
      "Employment Offer & Appointment Letter (India) — Rohan Kulkarni",
      "Rohan Kulkarni",
      "signed",
      "OFFER OF EMPLOYMENT & APPOINTMENT — SENIOR FULL-STACK ENGINEER\n\nAnnual CTC: ₹22,00,000 · ESOP Grant: 18,000 options (4-year vesting, 1-year cliff) · Full IP assignment to ML Dynamic Solutions Private Limited.",
      "Head of People Operations",
      "2026-11-15T09:00:00.000Z",
    ],
    [
      "doc_seed_us_1",
      "vidyuthlabs",
      "cs",
      "cs-us-board-consent",
      "Unanimous Written Consent of Board (Delaware DGCL) — 409A & Option Grants",
      "Vidyuth Labs Board of Directors",
      "signed",
      "ACTION BY UNANIMOUS WRITTEN CONSENT OF THE BOARD OF DIRECTORS OF VIDYUTH LABS, INC.\n\nPursuant to DGCL §141(f), the Board adopts the independent IRC Section 409A Fair Market Value ($0.42/share) and approves the grant of 125,000 ISOs to Elena Vance.",
      "Chief Executive Officer",
      "2026-11-14T16:00:00.000Z",
    ],
  ] as const;

  for (const d of seedDocs) {
    await db.execute(sql`
      INSERT INTO "ops_documents" (
        "id", "company_id", "category", "doc_type", "title", "counterparty", "status", "body_text", "created_by", "created_at"
      ) VALUES (${d[0]}, ${d[1]}, ${d[2]}, ${d[3]}, ${d[4]}, ${d[5]}, ${d[6]}, ${d[7]}, ${d[8]}, ${d[9]})
      ON CONFLICT ("id") DO NOTHING
    `);
  }
}

function mapCompanyRow(row: Record<string, unknown>): CompanyLetterhead {
  return {
    id: String(row.id),
    domain: String(row.domain ?? ""),
    jurisdiction: row.jurisdiction === "US" ? "US" : "IN",
    currency: row.currency === "USD" ? "USD" : "INR",
    companyName: String(row.company_name),
    tagline: String(row.tagline ?? ""),
    cin: String(row.cin ?? ""),
    gstin: String(row.gstin ?? ""),
    registeredAddress: String(row.registered_address ?? ""),
    email: String(row.email ?? ""),
    phone: String(row.phone ?? ""),
    website: String(row.website ?? ""),
    logoDataUrl: row.logo_data_url ? String(row.logo_data_url) : null,
    accentColor: String(row.accent_color ?? "#047857"),
    templateStyle: (row.template_style as LetterheadStyle) ?? "executive",
    watermarkEnabled: row.watermark_enabled === false ? false : true,
    watermarkText: String(row.watermark_text ?? ""),
    watermarkOpacity: Number(row.watermark_opacity ?? 0.06),
    signatoryName: String(row.signatory_name ?? ""),
    signatoryTitle: String(row.signatory_title ?? "Director"),
    footerNote: String(row.footer_note ?? ""),
    design: parseDesignJson(row.design_json, String(row.accent_color ?? "#047857"), String(row.template_style ?? "executive"), row.logo_data_url ? String(row.logo_data_url) : null),
    updatedAt: String(row.updated_at),
  };
}

export async function listCompanies(): Promise<CompanyLetterhead[]> {
  await ensureOpsTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "company_letterheads" ORDER BY "id" ASC`));
  return rows.map(mapCompanyRow);
}

export async function getLetterhead(companyId?: string | null): Promise<CompanyLetterhead> {
  await ensureOpsTables();
  const db = await getDb();
  const targetId = companyId?.trim() || DEFAULT_COMPANY_ID;
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "company_letterheads" WHERE "id" = ${targetId} LIMIT 1`));
  if (rows[0]) return mapCompanyRow(rows[0]);
  const fallback = rowsOf(await db.execute(sql`SELECT * FROM "company_letterheads" ORDER BY "id" ASC LIMIT 1`));
  return mapCompanyRow(fallback[0]!);
}

export async function createCompany(input: {
  companyName: string;
  domain: string;
  jurisdiction: CompanyJurisdiction;
  cin?: string;
  gstin?: string;
  registeredAddress?: string;
  signatoryName?: string;
}): Promise<CompanyLetterhead> {
  await ensureOpsTables();
  const db = await getDb();
  const slugBase = (input.domain || input.companyName.replace(/\b(private|pvt|limited|ltd|llp)\b\.?/gi, ""))
    .replace(/^https?:\/\//i, "")
    .replace(/\.[a-z]+$/i, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .toLowerCase()
    .slice(0, 18);
  const id = `${slugBase || "co"}-${crypto.randomBytes(2).toString("hex")}`;
  const currency: CompanyCurrency = input.jurisdiction === "US" ? "USD" : input.jurisdiction === "IN" ? "INR" : currencyFor(input.jurisdiction);
  const nowIso = new Date().toISOString();

  const record: CompanyLetterhead = {
    id,
    domain: input.domain.trim().toLowerCase(),
    jurisdiction: input.jurisdiction,
    currency,
    companyName: input.companyName.trim(),
    tagline: input.jurisdiction === "US" ? "Delaware C-Corporation" : input.jurisdiction === "IN" ? "Private Limited Company" : "",
    // Never invent registration numbers, emails or phone numbers: they would print on real letterheads.
    cin: input.cin?.trim().toUpperCase() || "",
    gstin: input.gstin?.trim().toUpperCase() || "",
    registeredAddress: input.registeredAddress?.trim() || "",
    email: "",
    phone: "",
    website: input.domain.trim() ? `https://${input.domain.trim().toLowerCase()}` : "",
    logoDataUrl: null,
    accentColor: input.jurisdiction === "US" ? "#1e3a8a" : "#047857",
    templateStyle: input.jurisdiction === "US" ? "modern" : "executive",
    watermarkEnabled: true,
    watermarkText: input.companyName.trim().toUpperCase().slice(0, 28),
    watermarkOpacity: 0.06,
    signatoryName: input.signatoryName?.trim() || "",
    signatoryTitle: input.jurisdiction === "US" ? "Director & CEO" : "Director & Authorized Signatory",
    footerNote: input.jurisdiction === "US" ? "Delaware C-Corporation" : "",
    design: defaultDesign(input.jurisdiction === "US" ? "#1e3a8a" : "#047857", input.jurisdiction === "US" ? "modern" : "executive"),
    updatedAt: nowIso,
  };

  await db.execute(sql`
    INSERT INTO "company_letterheads" (
      "id", "domain", "jurisdiction", "currency", "company_name", "tagline", "cin", "gstin", "registered_address",
      "email", "phone", "website", "logo_data_url", "accent_color", "template_style",
      "watermark_enabled", "watermark_text", "watermark_opacity",
      "signatory_name", "signatory_title", "footer_note", "updated_at"
    ) VALUES (
      ${record.id}, ${record.domain}, ${record.jurisdiction}, ${record.currency}, ${record.companyName},
      ${record.tagline}, ${record.cin}, ${record.gstin}, ${record.registeredAddress}, ${record.email},
      ${record.phone}, ${record.website}, ${record.logoDataUrl}, ${record.accentColor}, ${record.templateStyle},
      ${record.watermarkEnabled}, ${record.watermarkText}, ${record.watermarkOpacity},
      ${record.signatoryName}, ${record.signatoryTitle}, ${record.footerNote}, ${record.updatedAt}
    )
  `);

  return record;
}

export async function saveLetterhead(
  input: Partial<CompanyLetterhead>,
  companyId?: string | null,
): Promise<CompanyLetterhead> {
  await ensureOpsTables();
  const targetId = companyId?.trim() || input.id?.trim() || DEFAULT_COMPANY_ID;
  const current = await getLetterhead(targetId);
  // Fields the caller left out (undefined) keep their saved value instead of being written as NULL.
  const defined = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as Partial<CompanyLetterhead>;
  const next: CompanyLetterhead = {
    ...current,
    ...defined,
    id: current.id,
    updatedAt: new Date().toISOString(),
  };
  const db = await getDb();
  await db.execute(sql`
    UPDATE "company_letterheads" SET
      "domain" = ${next.domain},
      "jurisdiction" = ${next.jurisdiction},
      "currency" = ${next.currency},
      "company_name" = ${next.companyName},
      "tagline" = ${next.tagline},
      "cin" = ${next.cin},
      "gstin" = ${next.gstin},
      "registered_address" = ${next.registeredAddress},
      "email" = ${next.email},
      "phone" = ${next.phone},
      "website" = ${next.website},
      "logo_data_url" = ${next.logoDataUrl},
      "accent_color" = ${next.accentColor},
      "template_style" = ${next.templateStyle},
      "watermark_enabled" = ${next.watermarkEnabled},
      "watermark_text" = ${next.watermarkText},
      "watermark_opacity" = ${next.watermarkOpacity},
      "signatory_name" = ${next.signatoryName},
      "signatory_title" = ${next.signatoryTitle},
      "footer_note" = ${next.footerNote},
      "design_json" = ${JSON.stringify(next.design)},
      "updated_at" = ${next.updatedAt}
    WHERE "id" = ${next.id}
  `);
  return next;
}

export async function listOpsDocuments(companyId?: string | null): Promise<OpsDocumentRecord[]> {
  await ensureOpsTables();
  const db = await getDb();
  const targetId = companyId?.trim() || DEFAULT_COMPANY_ID;
  const rows = rowsOf(
    await db.execute(
      sql`SELECT * FROM "ops_documents" WHERE "company_id" = ${targetId} ORDER BY "created_at" DESC LIMIT 100`,
    ),
  );
  return rows.map((r) => ({
    id: String(r.id),
    companyId: String(r.company_id ?? DEFAULT_COMPANY_ID),
    category: r.category as OpsDocCategory,
    docType: String(r.doc_type),
    title: String(r.title),
    counterparty: String(r.counterparty ?? ""),
    status: (r.status as OpsDocStatus) ?? "draft",
    bodyText: String(r.body_text),
    createdBy: String(r.created_by ?? "Operator"),
    createdAt: String(r.created_at),
  }));
}

export async function createOpsDocument(input: {
  companyId?: string;
  category: OpsDocCategory;
  docType: string;
  title: string;
  counterparty: string;
  bodyText: string;
  createdBy?: string;
}): Promise<OpsDocumentRecord> {
  await ensureOpsTables();
  const db = await getDb();
  const doc: OpsDocumentRecord = {
    id: `doc_${crypto.randomBytes(6).toString("hex")}`,
    companyId: input.companyId?.trim() || DEFAULT_COMPANY_ID,
    category: input.category,
    docType: input.docType,
    title: input.title,
    counterparty: input.counterparty,
    status: "draft",
    bodyText: input.bodyText,
    createdBy: input.createdBy ?? "Workspace Operator",
    createdAt: new Date().toISOString(),
  };
  await db.execute(sql`
    INSERT INTO "ops_documents" ("id", "company_id", "category", "doc_type", "title", "counterparty", "status", "body_text", "created_by", "created_at")
    VALUES (${doc.id}, ${doc.companyId}, ${doc.category}, ${doc.docType}, ${doc.title}, ${doc.counterparty}, ${doc.status}, ${doc.bodyText}, ${doc.createdBy}, ${doc.createdAt})
  `);
  return doc;
}

export async function updateOpsDocumentStatus(id: string, status: OpsDocStatus): Promise<void> {
  await ensureOpsTables();
  const db = await getDb();
  await db.execute(sql`UPDATE "ops_documents" SET "status" = ${status} WHERE "id" = ${id}`);
}

export async function deleteOpsDocument(id: string): Promise<void> {
  await ensureOpsTables();
  const db = await getDb();
  await db.execute(sql`DELETE FROM "ops_documents" WHERE "id" = ${id}`);
}

export async function listHrEmployees(companyId?: string | null): Promise<HrEmployeeRecord[]> {
  await ensureOpsTables();
  const db = await getDb();
  const targetId = companyId?.trim() || DEFAULT_COMPANY_ID;
  const rows = rowsOf(
    await db.execute(
      sql`SELECT * FROM "hr_employees" WHERE "company_id" = ${targetId} ORDER BY "employee_code" ASC`,
    ),
  );
  return rows.map((r) => ({
    id: String(r.id),
    companyId: String(r.company_id ?? DEFAULT_COMPANY_ID),
    employeeCode: String(r.employee_code),
    fullName: String(r.full_name),
    email: String(r.email),
    department: String(r.department),
    designation: String(r.designation),
    portalRole: (r.portal_role as HrPortalRole) ?? "Employee",
    annualCtcInr: Number(r.annual_ctc_inr ?? 0),
    esopOptions: Number(r.esop_options ?? 0),
    joiningDate: String(r.joining_date),
    status: (r.status as HrEmployeeRecord["status"]) ?? "active",
  }));
}

export async function createHrEmployee(
  input: Omit<HrEmployeeRecord, "id" | "employeeCode" | "companyId"> & { companyId?: string },
): Promise<HrEmployeeRecord> {
  await ensureOpsTables();
  const db = await getDb();
  const companyId = input.companyId?.trim() || DEFAULT_COMPANY_ID;
  const existing = await listHrEmployees(companyId);
  const nextNum = String(existing.length + 1).padStart(3, "0");
  const prefix = companyId === "vidyuthlabs" ? "VL" : companyId.slice(0, 4).toUpperCase();
  const emp: HrEmployeeRecord = {
    id: `emp_${crypto.randomBytes(5).toString("hex")}`,
    companyId,
    employeeCode: `${prefix}-${nextNum}`,
    fullName: input.fullName,
    email: input.email,
    department: input.department,
    designation: input.designation,
    portalRole: input.portalRole,
    annualCtcInr: input.annualCtcInr,
    esopOptions: input.esopOptions,
    joiningDate: input.joiningDate,
    status: input.status,
  };
  await db.execute(sql`
    INSERT INTO "hr_employees" (
      "id", "company_id", "employee_code", "full_name", "email", "department", "designation",
      "portal_role", "annual_ctc_inr", "esop_options", "joining_date", "status"
    ) VALUES (
      ${emp.id}, ${emp.companyId}, ${emp.employeeCode}, ${emp.fullName}, ${emp.email}, ${emp.department},
      ${emp.designation}, ${emp.portalRole}, ${emp.annualCtcInr}, ${emp.esopOptions}, ${emp.joiningDate}, ${emp.status}
    )
  `);
  return emp;
}

export async function listFinanceTransactions(companyId?: string | null): Promise<FinanceTxRecord[]> {
  await ensureOpsTables();
  const db = await getDb();
  const targetId = companyId?.trim() || DEFAULT_COMPANY_ID;
  const rows = rowsOf(
    await db.execute(
      sql`SELECT * FROM "finance_transactions" WHERE "company_id" = ${targetId} ORDER BY "tx_date" DESC, "id" DESC`,
    ),
  );
  return rows.map((r) => ({
    id: String(r.id),
    companyId: String(r.company_id ?? DEFAULT_COMPANY_ID),
    txType: (r.tx_type as "pay_in" | "pay_out") ?? "pay_in",
    category: String(r.category),
    partyName: String(r.party_name),
    description: String(r.description ?? ""),
    amountInr: Number(r.amount_inr ?? 0),
    commissionRatePct: Number(r.commission_rate_pct ?? 0),
    commissionAgent: r.commission_agent ? String(r.commission_agent) : null,
    commissionAmountInr: Number(r.commission_amount_inr ?? 0),
    commissionStatus: (r.commission_status as "none" | "pending" | "paid") ?? "none",
    txDate: String(r.tx_date),
    referenceNo: String(r.reference_no ?? ""),
  }));
}

export async function createFinanceTransaction(input: {
  companyId?: string;
  txType: "pay_in" | "pay_out";
  category: string;
  partyName: string;
  description: string;
  amountInr: number;
  commissionRatePct?: number;
  commissionAgent?: string | null;
  txDate: string;
  referenceNo?: string;
}): Promise<FinanceTxRecord> {
  await ensureOpsTables();
  const db = await getDb();
  const companyId = input.companyId?.trim() || DEFAULT_COMPANY_ID;
  const rate = input.txType === "pay_in" ? Math.max(0, Math.min(50, Number(input.commissionRatePct ?? 0))) : 0;
  const commAmt = rate > 0 ? Math.round((input.amountInr * rate) / 100) : 0;
  const commStatus: "none" | "pending" = commAmt > 0 ? "pending" : "none";
  const tx: FinanceTxRecord = {
    id: `tx_${crypto.randomBytes(5).toString("hex")}`,
    companyId,
    txType: input.txType,
    category: input.category,
    partyName: input.partyName,
    description: input.description,
    amountInr: Math.round(Math.max(0, input.amountInr)),
    commissionRatePct: rate,
    commissionAgent: commAmt > 0 ? input.commissionAgent?.trim() || "Sales Partner" : null,
    commissionAmountInr: commAmt,
    commissionStatus: commStatus,
    txDate: input.txDate,
    referenceNo: input.referenceNo?.trim() || `REF-${Date.now().toString(36).toUpperCase().slice(-5)}`,
  };
  await db.execute(sql`
    INSERT INTO "finance_transactions" (
      "id", "company_id", "tx_type", "category", "party_name", "description", "amount_inr",
      "commission_rate_pct", "commission_agent", "commission_amount_inr", "commission_status", "tx_date", "reference_no"
    ) VALUES (
      ${tx.id}, ${tx.companyId}, ${tx.txType}, ${tx.category}, ${tx.partyName}, ${tx.description}, ${tx.amountInr},
      ${tx.commissionRatePct}, ${tx.commissionAgent}, ${tx.commissionAmountInr}, ${tx.commissionStatus}, ${tx.txDate}, ${tx.referenceNo}
    )
  `);
  return tx;
}

export async function markCommissionPaid(txId: string): Promise<FinanceTxRecord | null> {
  await ensureOpsTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "finance_transactions" WHERE "id" = ${txId} LIMIT 1`));
  const r = rows[0];
  if (!r || String(r.commission_status) !== "pending") return null;

  await db.execute(sql`UPDATE "finance_transactions" SET "commission_status" = 'paid' WHERE "id" = ${txId}`);

  return createFinanceTransaction({
    companyId: String(r.company_id ?? DEFAULT_COMPANY_ID),
    txType: "pay_out",
    category: "Commission",
    partyName: String(r.commission_agent ?? "Partner"),
    description: `${r.commission_rate_pct}% commission payout for ${r.party_name} (${r.reference_no})`,
    amountInr: Number(r.commission_amount_inr ?? 0),
    txDate: new Date().toISOString().slice(0, 10),
    referenceNo: `COM-${String(r.reference_no)}`,
  });
}
