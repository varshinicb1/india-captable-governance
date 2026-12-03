import { ensureAutoCalendar } from "@/lib/filings/auto-calendar";
import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  createFinanceTransaction,
  DEFAULT_COMPANY_ID,
  ensureOpsTables,
  type FinanceTxRecord,
} from "./store";

export interface OpsInvoiceRecord {
  id: string;
  companyId: string;
  invoiceNumber: string;
  clientName: string;
  clientTaxId: string;
  description: string;
  subtotal: number;
  taxRatePct: number;
  taxAmount: number;
  totalAmount: number;
  commissionRatePct: number;
  commissionAgent: string | null;
  status: "draft" | "sent" | "paid";
  issueDate: string;
  dueDate: string;
}

export interface OpsContractorRecord {
  id: string;
  companyId: string;
  fullName: string;
  email: string;
  roleScope: string;
  taxRegime: string; // e.g. "India Sec 194J (10% TDS)" or "US Form W-9 / 1099-NEC"
  taxId: string; // PAN or SSN/EIN last-4
  monthlyRate: number;
  ipAssigned: boolean;
  status: "active" | "paused";
}

export interface OpsBoardMeetingRecord {
  id: string;
  companyId: string;
  meetingTitle: string;
  meetingType: "Board Meeting" | "Written Consent" | "AGM / Stockholder";
  meetingDate: string;
  agendaSummary: string;
  quorumStatus: string;
  status: "scheduled" | "held" | "minutes_signed";
}

export interface OpsComplianceItem {
  id: string;
  companyId: string;
  title: string;
  authority: string;
  frequency: string;
  dueDate: string;
  penaltyRisk: string;
  status: "upcoming" | "due_soon" | "filed";
}

function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  if (res && typeof res === "object" && "rows" in res && Array.isArray((res as { rows: unknown }).rows)) {
    return (res as { rows: Array<Record<string, unknown>> }).rows;
  }
  return [];
}

let extBootstrap: Promise<void> | null = null;

export async function ensureExtendedOpsTables(): Promise<void> {
  await ensureOpsTables();
  if (!extBootstrap) {
    extBootstrap = runExtendedBootstrap().catch((err) => {
      extBootstrap = null;
      throw err;
    });
  }
  return extBootstrap;
}

async function runExtendedBootstrap(): Promise<void> {
  const db = await getDb();

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "ops_invoices" (
      "id" text PRIMARY KEY,
      "company_id" text NOT NULL DEFAULT 'mldynamic',
      "invoice_number" text NOT NULL,
      "client_name" text NOT NULL,
      "client_tax_id" text NOT NULL DEFAULT '',
      "description" text NOT NULL DEFAULT '',
      "subtotal" integer NOT NULL,
      "tax_rate_pct" real NOT NULL DEFAULT 0,
      "tax_amount" integer NOT NULL DEFAULT 0,
      "total_amount" integer NOT NULL,
      "commission_rate_pct" real NOT NULL DEFAULT 0,
      "commission_agent" text,
      "status" text NOT NULL DEFAULT 'sent',
      "issue_date" text NOT NULL,
      "due_date" text NOT NULL
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "ops_contractors" (
      "id" text PRIMARY KEY,
      "company_id" text NOT NULL DEFAULT 'mldynamic',
      "full_name" text NOT NULL,
      "email" text NOT NULL,
      "role_scope" text NOT NULL,
      "tax_regime" text NOT NULL,
      "tax_id" text NOT NULL DEFAULT '',
      "monthly_rate" integer NOT NULL DEFAULT 0,
      "ip_assigned" boolean NOT NULL DEFAULT true,
      "status" text NOT NULL DEFAULT 'active'
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "ops_board_meetings" (
      "id" text PRIMARY KEY,
      "company_id" text NOT NULL DEFAULT 'mldynamic',
      "meeting_title" text NOT NULL,
      "meeting_type" text NOT NULL DEFAULT 'Board Meeting',
      "meeting_date" text NOT NULL,
      "agenda_summary" text NOT NULL DEFAULT '',
      "quorum_status" text NOT NULL DEFAULT '2/2 Directors Present',
      "status" text NOT NULL DEFAULT 'scheduled'
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "ops_compliance_deadlines" (
      "id" text PRIMARY KEY,
      "company_id" text NOT NULL DEFAULT 'mldynamic',
      "title" text NOT NULL,
      "authority" text NOT NULL,
      "frequency" text NOT NULL,
      "due_date" text NOT NULL,
      "penalty_risk" text NOT NULL,
      "status" text NOT NULL DEFAULT 'upcoming'
    )
  `);

  // Seed Invoices (India GST + US Net-15)
  const seedInvoices = [
    ["inv_in_1", "mldynamic", "MLDS/26-27/014", "Nilgiri Health Labs Pvt Ltd", "29AAACN4192F1Z2", "Annual Enterprise Cap-Table & HR Governance OS (SAC 998314)", 650000, 18, 117000, 767000, 10, "Vikram Menon (Channel Partner)", "sent", "2026-11-22", "2026-12-07"],
    ["inv_in_2", "mldynamic", "MLDS/26-27/013", "Kaveri Agritech Pvt Ltd", "29AAACK8821D1Z8", "Annual Enterprise SaaS Retainer (SAC 998314)", 1016949, 18, 183051, 1200000, 10, "Vikram Menon (Channel Partner)", "paid", "2026-11-01", "2026-11-16"],
    ["inv_us_1", "vidyuthlabs", "VL-2026-042", "Redwood Autonomous Corp", "EIN 84-2190441", "Q4 Production Compute Cluster & Advisory SLA (Net-15)", 48000, 0, 0, 48000, 8, "Apex Valley Partners LLC", "sent", "2026-11-24", "2026-12-09"],
    ["inv_us_2", "vidyuthlabs", "VL-2026-041", "Helios Grid Systems (US)", "EIN 82-9914021", "Annual Enterprise Compute License (Net-15)", 140000, 0, 0, 140000, 10, "Apex Valley Partners LLC", "paid", "2026-11-02", "2026-11-17"],
  ] as const;

  for (const inv of seedInvoices) {
    await db.execute(sql`
      INSERT INTO "ops_invoices" (
        "id", "company_id", "invoice_number", "client_name", "client_tax_id", "description",
        "subtotal", "tax_rate_pct", "tax_amount", "total_amount", "commission_rate_pct", "commission_agent",
        "status", "issue_date", "due_date"
      ) VALUES (${inv[0]}, ${inv[1]}, ${inv[2]}, ${inv[3]}, ${inv[4]}, ${inv[5]}, ${inv[6]}, ${inv[7]}, ${inv[8]}, ${inv[9]}, ${inv[10]}, ${inv[11]}, ${inv[12]}, ${inv[13]}, ${inv[14]})
      ON CONFLICT ("id") DO NOTHING
    `);
  }

  // Seed Contractors & Vendors (India 194J/194C + US W-9/1099-NEC)
  const seedContractors = [
    ["con_in_1", "mldynamic", "Karan Sharma", "karan@studio-design.in", "Principal Product Designer (UI/UX Retainer)", "India Sec 194J (10% TDS)", "ABCPS4921K", 150000, true, "active"],
    ["con_in_2", "mldynamic", "Mehta & Kulkarni CS LLP", "cs@mkassociates.in", "Practicing Company Secretary (ROC / PAS-3 Filings)", "India Sec 194J (10% TDS)", "AAIFM8812C", 45000, true, "active"],
    ["con_in_3", "mldynamic", "DevOps Cloud India", "billing@devopscloud.in", "SOC 2 Security & Cloud SRE Consulting", "India Sec 194C (2% TDS)", "AABCD1190R", 85000, false, "active"],
    ["con_us_1", "vidyuthlabs", "Dr. Sarah Lin", "sarah@lin-advisory.io", "Technical Advisor & GPU Systems Architect", "US Form W-9 / 1099-NEC", "W-9 Verified · **4182", 8500, true, "active"],
    ["con_us_2", "vidyuthlabs", "Foundry Legal LLP", "billing@foundrylegal.us", "Delaware Corporate & 409A Valuation Counsel", "US Form W-9 / 1099-NEC", "W-9 Verified · **9044", 4200, true, "active"],
  ] as const;

  for (const c of seedContractors) {
    await db.execute(sql`
      INSERT INTO "ops_contractors" (
        "id", "company_id", "full_name", "email", "role_scope", "tax_regime", "tax_id", "monthly_rate", "ip_assigned", "status"
      ) VALUES (${c[0]}, ${c[1]}, ${c[2]}, ${c[3]}, ${c[4]}, ${c[5]}, ${c[6]}, ${c[7]}, ${c[8]}, ${c[9]})
      ON CONFLICT ("id") DO NOTHING
    `);
  }

  // Seed Board Meetings & Consents
  const seedBoard = [
    ["bm_in_1", "mldynamic", "Q4 Board Meeting — FY 2026-27 (ESOP Grant & POSH Charter)", "Board Meeting", "2026-12-10", "Approve 18,000 ESOP option grant (Form SH-6), ratify POSH ICC committee, review Q3 P&L & ROC AOC-4.", "2/2 Directors Confirmed", "scheduled"],
    ["bm_in_2", "mldynamic", "Board Resolution — Series Seed Share Allotment (PAS-3)", "Board Meeting", "2026-11-12", "Allotment of 10,000 Equity/CCPS shares under Sec 42 & 62(1)(c), Form SH-1 issuance & MGT-1 update.", "2/2 Directors Present", "minutes_signed"],
    ["bm_us_1", "vidyuthlabs", "Unanimous Written Consent — 409A FMV & Option Grants (DGCL §141(f))", "Written Consent", "2026-12-05", "Adopt updated 409A FMV ($0.42/share), approve 125,000 ISO grant to Elena Vance, confirm IRS §83(b) notices.", "Sole Director Consent", "scheduled"],
    ["bm_us_2", "vidyuthlabs", "Intercompany R&D & IP Assignment Approval (US ↔ India)", "Written Consent", "2026-11-04", "Approve arm's-length cost-plus 12% R&D Services & IP Assignment Agreement with ML Dynamic Solutions Pvt Ltd.", "Unanimous Executed", "minutes_signed"],
  ] as const;

  for (const b of seedBoard) {
    await db.execute(sql`
      INSERT INTO "ops_board_meetings" (
        "id", "company_id", "meeting_title", "meeting_type", "meeting_date", "agenda_summary", "quorum_status", "status"
      ) VALUES (${b[0]}, ${b[1]}, ${b[2]}, ${b[3]}, ${b[4]}, ${b[5]}, ${b[6]}, ${b[7]})
      ON CONFLICT ("id") DO NOTHING
    `);
  }

  // Seed India & US Statutory Compliance Calendar
  const seedCal = [
    // India (ML Dynamic Solutions)
    ["cal_in_1", "mldynamic", "Monthly TDS Remittance (Sec 192 Payroll & 194J Contractors)", "Income Tax India", "Monthly (7th)", "2026-12-07", "1.5% monthly interest + ₹200/day late fee", "due_soon"],
    ["cal_in_2", "mldynamic", "GSTR-1 Outward Supplies Return", "GSTN", "Monthly (11th)", "2026-12-11", "₹50/day late fee + ITC block for clients", "upcoming"],
    ["cal_in_3", "mldynamic", "EPF & ESIC Monthly Challan Remittance", "EPFO", "Monthly (15th)", "2026-12-15", "12% p.a. interest + up to 25% damages", "upcoming"],
    ["cal_in_4", "mldynamic", "GSTR-3B Summary Return & Karnataka Professional Tax", "GSTN / KA PT", "Monthly (20th)", "2026-12-20", "18% p.a. interest on net GST liability", "upcoming"],
    ["cal_in_5", "mldynamic", "ROC Annual Filings (AOC-4 Financial Statements & MGT-7)", "MCA / ROC", "Annual", "2026-10-30", "₹100/day per form (no upper cap)", "filed"],
    ["cal_in_6", "mldynamic", "POSH Act Annual ICC Compliance Report (Sec 21)", "District Officer", "Annual (Jan 31)", "2027-01-31", "₹50,000 penalty; repeat offense risks license", "upcoming"],
    // USA (Vidyuth Labs, Inc.)
    ["cal_us_1", "vidyuthlabs", "IRS Section 83(b) Election Check (New Stock Issuances)", "IRS", "Within 30 Days", "2026-12-15", "Irreversible ordinary income tax hit on vesting", "due_soon"],
    ["cal_us_2", "vidyuthlabs", "W-2 & Form 1099-NEC Filing to IRS & Recipients", "IRS / SSA", "Annual (Jan 31)", "2027-01-31", "$60–$310 per late form", "upcoming"],
    ["cal_us_3", "vidyuthlabs", "Delaware Franchise Tax & Annual Report (C-Corp)", "Delaware SOS", "Annual (Mar 1)", "2027-03-01", "$200 penalty + 1.5%/mo interest; loss of Good Standing", "upcoming"],
    ["cal_us_4", "vidyuthlabs", "Federal Corporate Income Tax Return (Form 1120)", "IRS", "Annual (Apr 15)", "2027-04-15", "5%/mo failure-to-file penalty", "upcoming"],
    ["cal_us_5", "vidyuthlabs", "Quarterly Federal Payroll Tax Return (Form 941 — Q4)", "IRS", "Quarterly", "2027-01-31", "2%–15% deposit penalty", "upcoming"],
    ["cal_us_6", "vidyuthlabs", "Annual IRC Section 409A Valuation Refresh", "Independent 409A", "Annual / Round", "2026-11-15", "20% IRS penalty tax on option holders", "filed"],
  ] as const;

  for (const c of seedCal) {
    await db.execute(sql`
      INSERT INTO "ops_compliance_deadlines" (
        "id", "company_id", "title", "authority", "frequency", "due_date", "penalty_risk", "status"
      ) VALUES (${c[0]}, ${c[1]}, ${c[2]}, ${c[3]}, ${c[4]}, ${c[5]}, ${c[6]}, ${c[7]})
      ON CONFLICT ("id") DO NOTHING
    `);
  }
}

// ==================== INVOICES ====================
export async function listInvoices(companyId?: string | null): Promise<OpsInvoiceRecord[]> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  const cid = companyId?.trim() || DEFAULT_COMPANY_ID;
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "ops_invoices" WHERE "company_id" = ${cid} ORDER BY "issue_date" DESC, "id" DESC`),
  );
  return rows.map((r) => ({
    id: String(r.id),
    companyId: String(r.company_id),
    invoiceNumber: String(r.invoice_number),
    clientName: String(r.client_name),
    clientTaxId: String(r.client_tax_id ?? ""),
    description: String(r.description ?? ""),
    subtotal: Number(r.subtotal ?? 0),
    taxRatePct: Number(r.tax_rate_pct ?? 0),
    taxAmount: Number(r.tax_amount ?? 0),
    totalAmount: Number(r.total_amount ?? 0),
    commissionRatePct: Number(r.commission_rate_pct ?? 0),
    commissionAgent: r.commission_agent ? String(r.commission_agent) : null,
    status: (r.status as OpsInvoiceRecord["status"]) ?? "sent",
    issueDate: String(r.issue_date),
    dueDate: String(r.due_date),
  }));
}

export async function createInvoice(input: {
  companyId?: string;
  clientName: string;
  clientTaxId?: string;
  description: string;
  subtotal: number;
  taxRatePct: number;
  commissionRatePct?: number;
  commissionAgent?: string | null;
  dueDate: string;
}): Promise<OpsInvoiceRecord> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  const companyId = input.companyId?.trim() || DEFAULT_COMPANY_ID;
  const existing = await listInvoices(companyId);
  const seq = String(existing.length + 15).padStart(3, "0");
  const prefix = companyId === "vidyuthlabs" ? "VL-2026-" : "MLDS/26-27/";
  const subtotal = Math.round(Math.max(1, input.subtotal));
  const taxRatePct = Math.max(0, Math.min(30, Number(input.taxRatePct || 0)));
  const taxAmount = Math.round((subtotal * taxRatePct) / 100);
  const totalAmount = subtotal + taxAmount;
  const issueDate = new Date().toISOString().slice(0, 10);

  const rec: OpsInvoiceRecord = {
    id: `inv_${crypto.randomBytes(5).toString("hex")}`,
    companyId,
    invoiceNumber: `${prefix}${seq}`,
    clientName: input.clientName.trim(),
    clientTaxId: input.clientTaxId?.trim().toUpperCase() ?? "",
    description: input.description.trim(),
    subtotal,
    taxRatePct,
    taxAmount,
    totalAmount,
    commissionRatePct: Math.max(0, Math.min(50, Number(input.commissionRatePct || 0))),
    commissionAgent: input.commissionAgent?.trim() || null,
    status: "sent",
    issueDate,
    dueDate: input.dueDate || issueDate,
  };

  await db.execute(sql`
    INSERT INTO "ops_invoices" (
      "id", "company_id", "invoice_number", "client_name", "client_tax_id", "description",
      "subtotal", "tax_rate_pct", "tax_amount", "total_amount", "commission_rate_pct", "commission_agent",
      "status", "issue_date", "due_date"
    ) VALUES (
      ${rec.id}, ${rec.companyId}, ${rec.invoiceNumber}, ${rec.clientName}, ${rec.clientTaxId}, ${rec.description},
      ${rec.subtotal}, ${rec.taxRatePct}, ${rec.taxAmount}, ${rec.totalAmount}, ${rec.commissionRatePct}, ${rec.commissionAgent},
      ${rec.status}, ${rec.issueDate}, ${rec.dueDate}
    )
  `);
  return rec;
}

export async function markInvoicePaid(invoiceId: string): Promise<{ invoice: OpsInvoiceRecord; financeTx: FinanceTxRecord } | null> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "ops_invoices" WHERE "id" = ${invoiceId} LIMIT 1`));
  const r = rows[0];
  if (!r || String(r.status) === "paid") return null;

  await db.execute(sql`UPDATE "ops_invoices" SET "status" = 'paid' WHERE "id" = ${invoiceId}`);

  // Auto-post Pay-In (with partner commission queued!) into the Finance Ledger
  const financeTx = await createFinanceTransaction({
    companyId: String(r.company_id),
    txType: "pay_in",
    category: "Client Revenue",
    partyName: String(r.client_name),
    description: `Invoice ${r.invoice_number} settled — ${r.description}`,
    amountInr: Number(r.total_amount),
    commissionRatePct: Number(r.commission_rate_pct ?? 0),
    commissionAgent: r.commission_agent ? String(r.commission_agent) : null,
    txDate: new Date().toISOString().slice(0, 10),
    referenceNo: String(r.invoice_number),
  });

  const updated = (await listInvoices(String(r.company_id))).find((i) => i.id === invoiceId)!;
  return { invoice: updated, financeTx };
}

// ==================== CONTRACTORS ====================
export async function listContractors(companyId?: string | null): Promise<OpsContractorRecord[]> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  const cid = companyId?.trim() || DEFAULT_COMPANY_ID;
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "ops_contractors" WHERE "company_id" = ${cid} ORDER BY "full_name" ASC`),
  );
  return rows.map((r) => ({
    id: String(r.id),
    companyId: String(r.company_id),
    fullName: String(r.full_name),
    email: String(r.email),
    roleScope: String(r.role_scope),
    taxRegime: String(r.tax_regime),
    taxId: String(r.tax_id ?? ""),
    monthlyRate: Number(r.monthly_rate ?? 0),
    ipAssigned: Boolean(r.ip_assigned),
    status: r.status === "paused" ? "paused" : "active",
  }));
}

export async function createContractor(input: {
  companyId?: string;
  fullName: string;
  email: string;
  roleScope: string;
  taxRegime: string;
  taxId?: string;
  monthlyRate: number;
  ipAssigned?: boolean;
}): Promise<OpsContractorRecord> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  const rec: OpsContractorRecord = {
    id: `con_${crypto.randomBytes(5).toString("hex")}`,
    companyId: input.companyId?.trim() || DEFAULT_COMPANY_ID,
    fullName: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
    roleScope: input.roleScope.trim(),
    taxRegime: input.taxRegime.trim(),
    taxId: input.taxId?.trim().toUpperCase() ?? "",
    monthlyRate: Math.round(Math.max(0, input.monthlyRate)),
    ipAssigned: input.ipAssigned ?? true,
    status: "active",
  };
  await db.execute(sql`
    INSERT INTO "ops_contractors" (
      "id", "company_id", "full_name", "email", "role_scope", "tax_regime", "tax_id", "monthly_rate", "ip_assigned", "status"
    ) VALUES (
      ${rec.id}, ${rec.companyId}, ${rec.fullName}, ${rec.email}, ${rec.roleScope}, ${rec.taxRegime}, ${rec.taxId}, ${rec.monthlyRate}, ${rec.ipAssigned}, ${rec.status}
    )
  `);
  return rec;
}

export async function payContractorMilestone(contractorId: string): Promise<FinanceTxRecord | null> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`SELECT * FROM "ops_contractors" WHERE "id" = ${contractorId} LIMIT 1`));
  const r = rows[0];
  if (!r) return null;

  return createFinanceTransaction({
    companyId: String(r.company_id),
    txType: "pay_out",
    category: "Vendor",
    partyName: String(r.full_name),
    description: `Contractor payout (${r.tax_regime}) — ${r.role_scope}`,
    amountInr: Number(r.monthly_rate),
    txDate: new Date().toISOString().slice(0, 10),
    referenceNo: `CON-${Date.now().toString(36).toUpperCase().slice(-5)}`,
  });
}

// ==================== BOARDROOM ====================
export async function listBoardMeetings(companyId?: string | null): Promise<OpsBoardMeetingRecord[]> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  const cid = companyId?.trim() || DEFAULT_COMPANY_ID;
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "ops_board_meetings" WHERE "company_id" = ${cid} ORDER BY "meeting_date" DESC`),
  );
  return rows.map((r) => ({
    id: String(r.id),
    companyId: String(r.company_id),
    meetingTitle: String(r.meeting_title),
    meetingType: (r.meeting_type as OpsBoardMeetingRecord["meetingType"]) ?? "Board Meeting",
    meetingDate: String(r.meeting_date),
    agendaSummary: String(r.agenda_summary ?? ""),
    quorumStatus: String(r.quorum_status ?? ""),
    status: (r.status as OpsBoardMeetingRecord["status"]) ?? "scheduled",
  }));
}

export async function createBoardMeeting(input: {
  companyId?: string;
  meetingTitle: string;
  meetingType: OpsBoardMeetingRecord["meetingType"];
  meetingDate: string;
  agendaSummary: string;
  quorumStatus?: string;
}): Promise<OpsBoardMeetingRecord> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  const rec: OpsBoardMeetingRecord = {
    id: `bm_${crypto.randomBytes(5).toString("hex")}`,
    companyId: input.companyId?.trim() || DEFAULT_COMPANY_ID,
    meetingTitle: input.meetingTitle.trim(),
    meetingType: input.meetingType,
    meetingDate: input.meetingDate,
    agendaSummary: input.agendaSummary.trim(),
    quorumStatus: input.quorumStatus?.trim() || "Quorum Confirmed",
    status: "scheduled",
  };
  await db.execute(sql`
    INSERT INTO "ops_board_meetings" (
      "id", "company_id", "meeting_title", "meeting_type", "meeting_date", "agenda_summary", "quorum_status", "status"
    ) VALUES (
      ${rec.id}, ${rec.companyId}, ${rec.meetingTitle}, ${rec.meetingType}, ${rec.meetingDate}, ${rec.agendaSummary}, ${rec.quorumStatus}, ${rec.status}
    )
  `);
  return rec;
}

export async function updateBoardMeetingStatus(id: string, status: OpsBoardMeetingRecord["status"]): Promise<void> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  await db.execute(sql`UPDATE "ops_board_meetings" SET "status" = ${status} WHERE "id" = ${id}`);
}

// ==================== COMPLIANCE CALENDAR ====================
export async function listComplianceDeadlines(companyId?: string | null): Promise<OpsComplianceItem[]> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  const cid = companyId?.trim() || DEFAULT_COMPANY_ID;
  // New Indian companies get their recurring statutory dates filled in automatically.
  await ensureAutoCalendar(cid).catch(() => 0);
  const rows = rowsOf(
    await db.execute(sql`SELECT * FROM "ops_compliance_deadlines" WHERE "company_id" = ${cid} ORDER BY "due_date" ASC`),
  );
  return rows.map((r) => ({
    id: String(r.id),
    companyId: String(r.company_id),
    title: String(r.title),
    authority: String(r.authority),
    frequency: String(r.frequency),
    dueDate: String(r.due_date),
    penaltyRisk: String(r.penalty_risk),
    status: (r.status as OpsComplianceItem["status"]) ?? "upcoming",
  }));
}

export async function updateComplianceDeadlineStatus(id: string, status: OpsComplianceItem["status"]): Promise<void> {
  await ensureExtendedOpsTables();
  const db = await getDb();
  await db.execute(sql`UPDATE "ops_compliance_deadlines" SET "status" = ${status} WHERE "id" = ${id}`);
}
