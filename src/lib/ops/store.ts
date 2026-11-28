import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export type LetterheadStyle = "executive" | "minimal" | "classic" | "modern";
export type OpsDocCategory = "hr" | "cs" | "legal";
export type OpsDocStatus = "draft" | "review" | "signed";
export type HrPortalRole = "Founder / Admin" | "HR Manager" | "CA / CS" | "Employee";

export interface CompanyLetterhead {
  id: string;
  companyName: string;
  tagline: string;
  cin: string;
  gstin: string;
  registeredAddress: string;
  email: string;
  phone: string;
  website: string;
  logoDataUrl: string | null;
  accentColor: string;
  templateStyle: LetterheadStyle;
  signatoryName: string;
  signatoryTitle: string;
  footerNote: string;
  updatedAt: string;
}

export interface OpsDocumentRecord {
  id: string;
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
  employeeCode: string;
  fullName: string;
  email: string;
  department: string;
  designation: string;
  portalRole: HrPortalRole;
  annualCtcInr: number;
  esopOptions: number;
  joiningDate: string;
  status: "active" | "onboarding" | "exited";
}

export interface FinanceTxRecord {
  id: string;
  txType: "pay_in" | "pay_out";
  category: string;
  partyName: string;
  description: string;
  amountInr: number;
  commissionRatePct: number;
  commissionAgent: string | null;
  commissionAmountInr: number;
  commissionStatus: "none" | "pending" | "paid";
  txDate: string;
  referenceNo: string;
}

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
      "signatory_name" text NOT NULL DEFAULT '',
      "signatory_title" text NOT NULL DEFAULT 'Director',
      "footer_note" text NOT NULL DEFAULT '',
      "updated_at" text NOT NULL
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "ops_documents" (
      "id" text PRIMARY KEY,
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

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "hr_employees" (
      "id" text PRIMARY KEY,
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

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "finance_transactions" (
      "id" text PRIMARY KEY,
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

  // Seed default letterhead if empty
  const lhCheck = rowsOf(await db.execute(sql`SELECT "id" FROM "company_letterheads" LIMIT 1`));
  if (lhCheck.length === 0) {
    await db.execute(sql`
      INSERT INTO "company_letterheads" (
        "id", "company_name", "tagline", "cin", "gstin", "registered_address",
        "email", "phone", "website", "accent_color", "template_style",
        "signatory_name", "signatory_title", "footer_note", "updated_at"
      ) VALUES (
        'primary',
        'ML Dynamic Solutions Private Limited',
        'Intelligent Software & Enterprise Governance Systems',
        'U62013KA2026PTC198421',
        '29AABCM1234F1Z5',
        '14th Main, HSR Layout Sector 2, Bengaluru, Karnataka 560102, India',
        'legal@mldynamicsolutions.in',
        '+91 80 4123 9800',
        'https://mldynamicsolutions.in',
        '#047857',
        'executive',
        'Managing Director',
        'Director & Authorized Signatory',
        'Registered under the Companies Act, 2013 · Bengaluru, Karnataka, India',
        ${new Date().toISOString()}
      ) ON CONFLICT ("id") DO NOTHING
    `);
  }

  // Seed starter HR employees if empty
  const empCheck = rowsOf(await db.execute(sql`SELECT "id" FROM "hr_employees" LIMIT 1`));
  if (empCheck.length === 0) {
    const seedEmps = [
      ["emp_01", "MLDS-001", "Aarav Deshmukh", "aarav@mldynamicsolutions.in", "Executive", "Co-Founder & CEO", "Founder / Admin", 2800000, 120000, "2025-04-01", "active"],
      ["emp_02", "MLDS-002", "Priya Nair", "priya@mldynamicsolutions.in", "People & HR", "Head of People Operations", "HR Manager", 1800000, 25000, "2025-06-15", "active"],
      ["emp_03", "MLDS-003", "Rohan Kulkarni", "rohan@mldynamicsolutions.in", "Engineering", "Senior Full-Stack Engineer", "Employee", 2200000, 18000, "2025-08-01", "active"],
      ["emp_04", "MLDS-004", "Ananya Iyer", "ananya@mldynamicsolutions.in", "Compliance & Legal", "Company Secretary (ACS)", "CA / CS", 1600000, 12000, "2025-09-10", "active"],
    ] as const;
    for (const e of seedEmps) {
      await db.execute(sql`
        INSERT INTO "hr_employees" (
          "id", "employee_code", "full_name", "email", "department", "designation",
          "portal_role", "annual_ctc_inr", "esop_options", "joining_date", "status"
        ) VALUES (${e[0]}, ${e[1]}, ${e[2]}, ${e[3]}, ${e[4]}, ${e[5]}, ${e[6]}, ${e[7]}, ${e[8]}, ${e[9]}, ${e[10]})
        ON CONFLICT ("id") DO NOTHING
      `);
    }
  }

  // Seed starter Finance / Commission entries if empty
  const finCheck = rowsOf(await db.execute(sql`SELECT "id" FROM "finance_transactions" LIMIT 1`));
  if (finCheck.length === 0) {
    const seedTx = [
      ["tx_01", "pay_in", "Client Revenue", "Kaveri Agritech Pvt Ltd", "Annual Enterprise SaaS Retainer", 1200000, 10, "Vikram Menon (Channel Partner)", 120000, "pending", "2026-11-05", "INV-2026-101"],
      ["tx_02", "pay_in", "Client Revenue", "Dhanu Climate Solutions", "Multi-Entity Governance Suite (Annual)", 1850000, 8, "Meera Joshi (Sales Lead)", 148000, "paid", "2026-11-12", "INV-2026-102"],
      ["tx_03", "pay_out", "Payroll", "Monthly Team Payroll (Nov 2026)", "Salaries, PF & TDS remittances", 700000, 0, null, 0, "none", "2026-11-25", "PAY-2026-11"],
      ["tx_04", "pay_out", "Commission", "Meera Joshi (Sales Lead)", "8% Partner commission for INV-2026-102", 148000, 0, null, 0, "none", "2026-11-18", "COM-2026-02"],
      ["tx_05", "pay_out", "Operations", "Google Cloud & Infrastructure", "Cloud Run, Postgres & Security Hosting", 95000, 0, null, 0, "none", "2026-11-20", "OPS-2026-11"],
    ] as const;
    for (const t of seedTx) {
      await db.execute(sql`
        INSERT INTO "finance_transactions" (
          "id", "tx_type", "category", "party_name", "description", "amount_inr",
          "commission_rate_pct", "commission_agent", "commission_amount_inr", "commission_status", "tx_date", "reference_no"
        ) VALUES (${t[0]}, ${t[1]}, ${t[2]}, ${t[3]}, ${t[4]}, ${t[5]}, ${t[6]}, ${t[7]}, ${t[8]}, ${t[9]}, ${t[10]}, ${t[11]})
        ON CONFLICT ("id") DO NOTHING
      `);
    }
  }
}

export async function getLetterhead(): Promise<CompanyLetterhead> {
  await ensureOpsTables();
  const db = await getDb();
  const row = rowsOf(await db.execute(sql`SELECT * FROM "company_letterheads" WHERE "id" = 'primary' LIMIT 1`))[0]!;
  return {
    id: String(row.id),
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
    signatoryName: String(row.signatory_name ?? ""),
    signatoryTitle: String(row.signatory_title ?? "Director"),
    footerNote: String(row.footer_note ?? ""),
    updatedAt: String(row.updated_at),
  };
}

export async function saveLetterhead(input: Partial<CompanyLetterhead>): Promise<CompanyLetterhead> {
  await ensureOpsTables();
  const current = await getLetterhead();
  const next: CompanyLetterhead = {
    ...current,
    ...input,
    id: "primary",
    updatedAt: new Date().toISOString(),
  };
  const db = await getDb();
  await db.execute(sql`
    UPDATE "company_letterheads" SET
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
      "signatory_name" = ${next.signatoryName},
      "signatory_title" = ${next.signatoryTitle},
      "footer_note" = ${next.footerNote},
      "updated_at" = ${next.updatedAt}
    WHERE "id" = 'primary'
  `);
  return next;
}

export async function listOpsDocuments(): Promise<OpsDocumentRecord[]> {
  await ensureOpsTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "ops_documents" ORDER BY "created_at" DESC LIMIT 100`));
  return rows.map((r) => ({
    id: String(r.id),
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
    INSERT INTO "ops_documents" ("id", "category", "doc_type", "title", "counterparty", "status", "body_text", "created_by", "created_at")
    VALUES (${doc.id}, ${doc.category}, ${doc.docType}, ${doc.title}, ${doc.counterparty}, ${doc.status}, ${doc.bodyText}, ${doc.createdBy}, ${doc.createdAt})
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

export async function listHrEmployees(): Promise<HrEmployeeRecord[]> {
  await ensureOpsTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "hr_employees" ORDER BY "employee_code" ASC`));
  return rows.map((r) => ({
    id: String(r.id),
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

export async function createHrEmployee(input: Omit<HrEmployeeRecord, "id" | "employeeCode">): Promise<HrEmployeeRecord> {
  await ensureOpsTables();
  const db = await getDb();
  const existing = await listHrEmployees();
  const nextNum = String(existing.length + 1).padStart(3, "0");
  const emp: HrEmployeeRecord = {
    id: `emp_${crypto.randomBytes(5).toString("hex")}`,
    employeeCode: `MLDS-${nextNum}`,
    ...input,
  };
  await db.execute(sql`
    INSERT INTO "hr_employees" (
      "id", "employee_code", "full_name", "email", "department", "designation",
      "portal_role", "annual_ctc_inr", "esop_options", "joining_date", "status"
    ) VALUES (
      ${emp.id}, ${emp.employeeCode}, ${emp.fullName}, ${emp.email}, ${emp.department},
      ${emp.designation}, ${emp.portalRole}, ${emp.annualCtcInr}, ${emp.esopOptions}, ${emp.joiningDate}, ${emp.status}
    )
  `);
  return emp;
}

export async function listFinanceTransactions(): Promise<FinanceTxRecord[]> {
  await ensureOpsTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "finance_transactions" ORDER BY "tx_date" DESC, "id" DESC`));
  return rows.map((r) => ({
    id: String(r.id),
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
  const rate = input.txType === "pay_in" ? Math.max(0, Math.min(50, Number(input.commissionRatePct ?? 0))) : 0;
  const commAmt = rate > 0 ? Math.round((input.amountInr * rate) / 100) : 0;
  const commStatus: "none" | "pending" = commAmt > 0 ? "pending" : "none";
  const tx: FinanceTxRecord = {
    id: `tx_${crypto.randomBytes(5).toString("hex")}`,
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
      "id", "tx_type", "category", "party_name", "description", "amount_inr",
      "commission_rate_pct", "commission_agent", "commission_amount_inr", "commission_status", "tx_date", "reference_no"
    ) VALUES (
      ${tx.id}, ${tx.txType}, ${tx.category}, ${tx.partyName}, ${tx.description}, ${tx.amountInr},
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

  // Automatically record the commission pay-out in the ledger so Net Profit stays 100% accurate
  return createFinanceTransaction({
    txType: "pay_out",
    category: "Commission",
    partyName: String(r.commission_agent ?? "Partner"),
    description: `${r.commission_rate_pct}% commission payout for ${r.party_name} (${r.reference_no})`,
    amountInr: Number(r.commission_amount_inr ?? 0),
    txDate: new Date().toISOString().slice(0, 10),
    referenceNo: `COM-${String(r.reference_no)}`,
  });
}
