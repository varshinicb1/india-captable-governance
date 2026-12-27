import { z } from "zod";
import { MAX_OPS_NUMBER, moneyAmount, realDate, wholeCount } from "@/lib/input";

/** What the team, contractor, board, invoice and finance forms may send. */

const text = (fallback = "", max = 500) => z.string().trim().max(max, `Keep this under ${max} characters.`).default(fallback);
const name = (message: string) => z.string(message).trim().min(2, message).max(160);
const email = z.string("Enter a valid email address.").trim().toLowerCase().max(200).regex(/^[^\s@]+@[^\s@]+$/, "Enter a valid email address.");
const today = () => new Date().toISOString().slice(0, 10);
const money = (label: string) => moneyAmount(label, MAX_OPS_NUMBER).transform(Math.round);
/** An empty date box means "not filled in", so the form's own default applies. */
const dateOr = (fallback: () => string) => z.preprocess((v) => (v === "" || v === null ? undefined : v), realDate().default(fallback));

export const employeeSchema = z.object({
  fullName: name("Enter the employee's full name."),
  email,
  department: text("Engineering", 120),
  designation: text("Team Member", 160),
  portalRole: z.enum(["Founder / Admin", "HR Manager", "CA / CS", "Employee"]).catch("Employee"),
  annualCtcInr: money("Salary").default(0),
  esopOptions: wholeCount("Stock options", MAX_OPS_NUMBER).default(0),
  joiningDate: dateOr(today),
  status: z.enum(["active", "onboarding", "exited"]).catch("active"),
});

export const contractorSchema = z.object({
  fullName: name("Enter the contractor's name."),
  email,
  roleScope: text("Independent Consultant"),
  taxRegime: text("India Sec 194J (10% TDS)", 160),
  taxId: text("", 60),
  monthlyRate: money("Monthly rate").default(0),
  ipAssigned: z.boolean().default(true),
});

export const meetingSchema = z.object({
  meetingTitle: z.string("Enter the meeting's title.").trim().min(3, "Enter the meeting's title.").max(200),
  meetingType: z.enum(["Board Meeting", "Written Consent", "AGM / Stockholder"]).catch("Board Meeting"),
  meetingDate: dateOr(today),
  agendaSummary: text("", 4000),
  quorumStatus: text("Quorum Confirmed", 160),
});
export const meetingStatusSchema = z.object({
  id: z.string("Choose the meeting.").min(1, "Choose the meeting."),
  status: z.enum(["scheduled", "held", "minutes_signed"], "Choose a status from the list."),
});

const percent = (label: string) => moneyAmount(label, 100).default(0);
const positive = (label: string) => money(label).refine((n) => n > 0, `${label} must be more than zero.`);

export const invoiceSchema = z.object({
  clientName: name("Enter the client's name."),
  clientTaxId: text("", 60),
  description: text("Professional Services / SaaS License", 1000),
  subtotal: positive("Amount"),
  taxRatePct: percent("Tax rate"),
  commissionRatePct: percent("Commission rate"),
  commissionAgent: z.string().trim().max(160).nullable().default(null),
  dueDate: dateOr(() => new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10)),
});

export const financeEntrySchema = z.object({
  txType: z.enum(["pay_in", "pay_out"]).catch("pay_in"),
  category: text("", 120),
  partyName: name("Enter who paid or was paid."),
  description: text("", 1000),
  amountInr: positive("Amount"),
  commissionRatePct: percent("Commission rate"),
  commissionAgent: z.string().trim().max(160).nullable().default(null),
  txDate: dateOr(today),
  referenceNo: z.string().trim().max(120).optional(),
});

export const deadlineStatusSchema = z.object({
  id: z.string("Choose the deadline.").min(1, "Choose the deadline."),
  status: z.enum(["upcoming", "due_soon", "filed"], "Choose a status from the list."),
});

export const newHireSchema = z.object({
  annualComp: positive("Salary").optional(),
  esopOptions: wholeCount("Stock options", MAX_OPS_NUMBER).optional(),
});
