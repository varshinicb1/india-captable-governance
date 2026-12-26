import type { FinanceTxRecord, OpsDocumentRecord } from "@/lib/ops/store";
import type {
  OpsBoardMeetingRecord,
  OpsComplianceItem,
  OpsContractorRecord,
  OpsInvoiceRecord,
} from "@/lib/ops/extended-store";

/** What a one-tap button on the Today screen does. Every kind maps to an existing PATCH route. */
export type TodayActionCall =
  | { kind: "file-deadline"; id: string }
  | { kind: "mark-invoice-paid"; invoiceId: string }
  | { kind: "settle-commission"; txId: string }
  | { kind: "sign-document"; id: string }
  | { kind: "sign-minutes"; id: string }
  | { kind: "open"; href: string };

export type TodayTone = "late" | "due" | "info";
export type TodayCategory = "pay" | "collect" | "approve" | "sign" | "fix";

export interface TodayItem {
  id: string;
  category: TodayCategory;
  title: string;
  /** One short line: who/what, never a paragraph */
  detail: string;
  amount: number | null;
  tone: TodayTone;
  /** "3 days late", "Due in 4 days", "Today" */
  when: string;
  cta: string;
  call: TodayActionCall;
  /** Where "Open" goes for the full record */
  href: string;
  /** Lower sorts first */
  priority: number;
  /** ISO due date, when the item has one (drives the 30-day timeline) */
  dueDate: string | null;
  /** What waiting costs, in plain words: "₹100/day per form" */
  costNote: string | null;
  /** Estimated fines already accrued, in rupees (0 when not late or not per-day) */
  fineSoFar: number;
}

/** Which compliance bucket a statutory deadline belongs to. */
export function complianceArea(authority: string): string {
  const a = authority.toLowerCase();
  if (a.includes("mca") || a.includes("roc")) return "ROC / MCA";
  if (a.includes("gst")) return "GST";
  if (a.includes("income tax") || a.includes("tds")) return "TDS";
  if (a.includes("epf") || a.includes("esic") || a.includes("pf")) return "Payroll";
  return "Other";
}

/** Per-day late fee written in the penalty text, e.g. "₹100/day per form" -> 100. */
export function perDayFee(penalty: string): number {
  const m = penalty.replace(/,/g, "").match(/₹\s*(\d+)\s*\/\s*day/i);
  return m ? Number(m[1]) : 0;
}

const DAY = 86_400_000;

function daysUntil(iso: string, now: Date): number {
  // Both are calendar days in India. The server runs on UTC, which is still on yesterday until 5:30 AM there.
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return Math.round((Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
}

function whenLabel(days: number, dueDate: string): { when: string; tone: TodayTone } {
  if (days < 0) return { when: `${-days} day${days === -1 ? "" : "s"} late`, tone: "late" };
  if (days === 0) return { when: "Due today", tone: "late" };
  if (days === 1) return { when: "Due tomorrow", tone: "due" };
  if (days <= 14) return { when: `Due in ${days} days`, tone: "due" };
  const d = new Date(`${dueDate.slice(0, 10)}T00:00:00Z`);
  return { when: `Due ${d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}`, tone: "info" };
}

/** How far away a due date is, in the words and tone Today uses. */
export function dueLabel(dueDate: string, now = new Date()): { days: number; when: string; tone: TodayTone } {
  const days = daysUntil(dueDate, now);
  return { days, ...whenLabel(days, dueDate) };
}

/** Short, human names for statutory items whose official titles run long. */
function shortDeadlineTitle(title: string): string {
  return title
    .replace(/\s*\(.*?\)\s*/g, " ")
    .replace(/Monthly /i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** What Today shows first: late, then what costs most, then what is due soonest. */
export function sortToday(items: TodayItem[]): TodayItem[] {
  return items.sort(
    (a, b) =>
      (a.tone === "late" ? 0 : 1) - (b.tone === "late" ? 0 : 1) ||
      b.fineSoFar - a.fineSoFar ||
      a.priority - b.priority ||
      (b.amount ?? 0) - (a.amount ?? 0),
  );
}

export function buildTodayQueue(
  input: {
    companyQuery: string;
    deadlines: OpsComplianceItem[];
    invoices: OpsInvoiceRecord[];
    transactions: FinanceTxRecord[];
    documents: OpsDocumentRecord[];
    meetings: OpsBoardMeetingRecord[];
    contractors: OpsContractorRecord[];
  },
  now = new Date(),
): TodayItem[] {
  const q = input.companyQuery;
  const items: TodayItem[] = [];

  for (const d of input.deadlines) {
    if (d.status === "filed") continue;
    const days = daysUntil(d.dueDate, now);
    if (days > 30) continue;
    const w = whenLabel(days, d.dueDate);
    items.push({
      id: `deadline:${d.id}`,
      category: "pay",
      title: shortDeadlineTitle(d.title),
      detail: d.authority,
      amount: null,
      ...w,
      cta: "Mark filed",
      call: { kind: "file-deadline", id: d.id },
      href: `/calendar${q}`,
      priority: days,
      dueDate: d.dueDate,
      costNote: d.penaltyRisk || null,
      fineSoFar: days < 0 ? -days * perDayFee(d.penaltyRisk) : 0,
    });
  }

  for (const inv of input.invoices) {
    if (inv.status === "paid") continue;
    const days = daysUntil(inv.dueDate, now);
    const w = whenLabel(days, inv.dueDate);
    items.push({
      id: `invoice:${inv.id}`,
      category: "collect",
      title: `Collect from ${inv.clientName}`,
      detail: inv.invoiceNumber,
      amount: inv.totalAmount,
      when: days < 0 ? w.when : days === 0 ? "Due today" : w.when,
      tone: w.tone,
      cta: "Mark paid",
      call: { kind: "mark-invoice-paid", invoiceId: inv.id },
      href: `/invoices${q}`,
      priority: days - 1,
      dueDate: inv.dueDate,
      costNote: days < 0 ? "Cash you are waiting on" : null,
      fineSoFar: 0,
    });
  }

  for (const tx of input.transactions) {
    if (tx.commissionStatus !== "pending" || !tx.commissionAgent) continue;
    items.push({
      id: `commission:${tx.id}`,
      category: "approve",
      title: `Pay ${tx.commissionAgent}'s commission`,
      detail: `${tx.commissionRatePct}% on ${tx.partyName}`,
      amount: tx.commissionAmountInr,
      tone: "info",
      when: "Waiting on you",
      cta: "Settle",
      call: { kind: "settle-commission", txId: tx.id },
      href: `/finance${q}`,
      priority: 20,
      dueDate: null,
      costNote: null,
      fineSoFar: 0,
    });
  }

  for (const doc of input.documents) {
    if (doc.status === "signed") continue;
    items.push({
      id: `doc:${doc.id}`,
      category: "sign",
      title: `Sign ${doc.title.split(/\s[—–-]\s/)[0]}`,
      detail: doc.counterparty,
      amount: null,
      tone: doc.status === "review" ? "due" : "info",
      when: doc.status === "review" ? "Ready to sign" : "Draft",
      cta: "Sign",
      call: { kind: "sign-document", id: doc.id },
      href: `/studio${q}`,
      priority: doc.status === "review" ? 15 : 25,
      dueDate: null,
      costNote: null,
      fineSoFar: 0,
    });
  }

  for (const m of input.meetings) {
    if (m.status !== "held") continue;
    items.push({
      id: `meeting:${m.id}`,
      category: "sign",
      title: "Sign board meeting minutes",
      detail: m.meetingTitle,
      amount: null,
      tone: "due",
      when: "Minutes pending",
      cta: "Sign minutes",
      call: { kind: "sign-minutes", id: m.id },
      href: `/boardroom${q}`,
      priority: 18,
      dueDate: null,
      costNote: null,
      fineSoFar: 0,
    });
  }

  const noIp = input.contractors.filter((c) => !c.ipAssigned);
  if (noIp.length > 0) {
    items.push({
      id: "contractors:ip",
      category: "fix",
      title: `Get IP agreements from ${noIp.length} contractor${noIp.length === 1 ? "" : "s"}`,
      detail: noIp.map((c) => c.fullName).slice(0, 3).join(", "),
      amount: null,
      tone: "due",
      when: "Investors check this",
      cta: "Fix",
      call: { kind: "open", href: `/contractors${q}` },
      href: `/contractors${q}`,
      priority: 22,
      dueDate: null,
      costNote: null,
      fineSoFar: 0,
    });
  }

  return sortToday(items);
}
