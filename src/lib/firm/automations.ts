/**
 * Pure rules for the CA/CS firm automations: recurring document requests, chasers and escalation for
 * overdue requests, client fee reminders, auto-balancing of client leads, and the staff digest.
 * No I/O, so the runner, the API, the browser and the tests share one copy.
 */

export type Frequency = "monthly" | "quarterly" | "yearly";
export type DigestMode = "off" | "daily" | "weekly";

export interface RuleTiming {
  frequency: Frequency;
  /** Day of the month the request goes out (1-28, so every month has it). */
  dayOfMonth: number;
  /** Yearly: month of the year (1-12). Quarterly: month within the quarter (1-3). Monthly: ignored. */
  month: number;
  /** Days the client gets to answer. */
  dueInDays: number;
}

export interface RulePeriod {
  /** Stable key for the period, e.g. 2026-12, 2026-Q4, 2026. One batch of requests per key. */
  key: string;
  /** Shown after the request title, e.g. "Dec 2026". */
  label: string;
  sendOn: string;
  dueDate: string;
}

/** A rule only sends during this many days after its send date, so a paused run never floods clients with old periods. */
export const SEND_WINDOW_DAYS = 14;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

export const addDaysIso = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

/** The period that contains `today` for this rule, with its send date and due date. */
export function periodFor(t: RuleTiming, today: string): RulePeriod {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)); // 1-12
  const day = clamp(t.dayOfMonth, 1, 28);
  const due = clamp(t.dueInDays, 1, 90);
  let key: string;
  let label: string;
  let sendMonth: number;
  if (t.frequency === "monthly") {
    key = `${year}-${pad(month)}`;
    label = `${MONTHS[month - 1]} ${year}`;
    sendMonth = month;
  } else if (t.frequency === "quarterly") {
    const q = Math.floor((month - 1) / 3); // 0-3, calendar quarters (Apr-Jun is also FY Q1)
    key = `${year}-Q${q + 1}`;
    label = `${MONTHS[q * 3]}-${MONTHS[q * 3 + 2]} ${year}`;
    sendMonth = q * 3 + clamp(t.month, 1, 3);
  } else {
    key = `${year}`;
    label = `${year}`;
    sendMonth = clamp(t.month, 1, 12);
  }
  const sendOn = `${year}-${pad(sendMonth)}-${pad(day)}`;
  return { key, label, sendOn, dueDate: addDaysIso(sendOn, due) };
}

/** The period to send now, or null: today is on or after the send date (within the window) and that period hasn't gone out yet. */
export function periodToSend(t: RuleTiming, today: string, lastPeriod: string | null): RulePeriod | null {
  const p = periodFor(t, today);
  if (isHandled(p.key, lastPeriod)) return null;
  const since = daysBetween(p.sendOn, today);
  if (since < 0 || since > SEND_WINDOW_DAYS) return null;
  return p;
}

/** A period is handled when it went out (`key`) or was skipped because the rule was made after its date (`~key`). */
const isHandled = (key: string, lastPeriod: string | null) => lastPeriod === key || lastPeriod === `~${key}`;

/**
 * Where a new rule starts: when this period's send date has already passed, the period is marked skipped
 * (`~key`), so saving a rule doesn't fire at once. "Send now" still can send it, since it wasn't sent.
 */
export function initialLastPeriod(t: RuleTiming, today: string): string | null {
  const p = periodFor(t, today);
  return daysBetween(p.sendOn, today) > 0 ? `~${p.key}` : null;
}

/** The next date this rule will send, for the list. */
export function nextSendDate(t: RuleTiming, today: string, lastPeriod: string | null): string {
  const now = periodToSend(t, today, lastPeriod);
  if (now) return today;
  let probe = today;
  for (let i = 0; i < 400; i++) {
    probe = addDaysIso(probe, 1);
    const p = periodFor(t, probe);
    if (p.sendOn === probe && !isHandled(p.key, lastPeriod)) return probe;
  }
  return probe;
}

export function describeTiming(t: RuleTiming): string {
  const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
  const due = `, due in ${t.dueInDays} day${t.dueInDays === 1 ? "" : "s"}`;
  if (t.frequency === "monthly") return `Every month on the ${nth(t.dayOfMonth)}${due}`;
  if (t.frequency === "quarterly") return `Every quarter on the ${nth(t.dayOfMonth)} of its ${["first", "second", "third"][clamp(t.month, 1, 3) - 1]} month${due}`;
  return `Every year on ${t.dayOfMonth} ${MONTHS[clamp(t.month, 1, 12) - 1]}${due}`;
}

// ---------- Chasers and escalation for overdue document requests ----------

export interface ChaseSettings {
  chaseEnabled: boolean;
  /** Days between chasers once a request is overdue. */
  chaseEveryDays: number;
  /** Most chasers per request (counting manual reminders). */
  maxChases: number;
  /** Tell the lead after this many days late; 0 = never. */
  escalateAfterDays: number;
}

export const DEFAULT_SETTINGS: ChaseSettings & { digest: DigestMode; feeReminders: boolean } = {
  chaseEnabled: false,
  chaseEveryDays: 3,
  maxChases: 5,
  escalateAfterDays: 7,
  digest: "off",
  feeReminders: true,
};

export interface ChaseInput {
  status: string;
  dueDate: string;
  remindersSent: number;
  lastRemindedAt: string | null;
}

export function chaseAction(r: ChaseInput, s: ChaseSettings, today: string): { chase: boolean; escalate: boolean; daysLate: number } {
  const daysLate = daysBetween(r.dueDate, today);
  if (r.status !== "open" || daysLate < 1) return { chase: false, escalate: false, daysLate: Math.max(0, daysLate) };
  const every = clamp(s.chaseEveryDays, 1, 30);
  const sinceLast = r.lastRemindedAt ? daysBetween(r.lastRemindedAt, today) : Infinity;
  const chase = s.chaseEnabled && r.remindersSent < clamp(s.maxChases, 1, 10) && sinceLast >= every;
  const escalate = s.chaseEnabled && s.escalateAfterDays > 0 && daysLate >= s.escalateAfterDays;
  return { chase, escalate, daysLate };
}

// ---------- Client fee reminders ----------

export type FeeStage = "soon" | "due" | "late1" | "late14" | "late30";

/** Which reminder a fee needs today, if any. Each stage is sent once (the runner dedupes on it). */
export function feeStage(f: { status: string; dueDate: string }, today: string): FeeStage | null {
  if (f.status !== "unpaid") return null;
  const left = daysBetween(today, f.dueDate);
  if (left > 3) return null;
  if (left > 0) return "soon";
  if (left === 0) return "due";
  const late = -left;
  if (late > 60) return null;
  return late >= 30 ? "late30" : late >= 14 ? "late14" : "late1";
}

export const formatInr = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

// ---------- Auto-balance client leads ----------

/** Roles that can lead client work (viewers and billing admins can't). */
export const LEAD_ROLES = new Set(["owner", "admin", "professional", "company_secretary", "finance", "legal"]);

/**
 * Gives every client without a lead to the eligible person carrying the fewest clients, one at a time,
 * so the team ends up as even as possible. Existing leads are never moved.
 */
export function balanceLeads(input: {
  staff: Array<{ userId: string; name: string; role: string }>;
  assignments: Array<{ startupId: string; leadUserId: string | null }>;
  clientIds: string[];
}): Array<{ startupId: string; leadUserId: string }> {
  const eligible = input.staff.filter((s) => LEAD_ROLES.has(s.role)).sort((a, b) => a.name.localeCompare(b.name));
  if (eligible.length === 0) return [];
  const clients = new Set(input.clientIds);
  const load = new Map(eligible.map((s) => [s.userId, 0]));
  const led = new Set<string>();
  for (const a of input.assignments) {
    if (!clients.has(a.startupId) || !a.leadUserId) continue;
    led.add(a.startupId);
    if (load.has(a.leadUserId)) load.set(a.leadUserId, load.get(a.leadUserId)! + 1);
  }
  const out: Array<{ startupId: string; leadUserId: string }> = [];
  for (const id of input.clientIds) {
    if (led.has(id)) continue;
    let best = eligible[0]!.userId;
    for (const s of eligible) if (load.get(s.userId)! < load.get(best)!) best = s.userId;
    load.set(best, load.get(best)! + 1);
    out.push({ startupId: id, leadUserId: best });
  }
  return out;
}

// ---------- Staff digest ----------

export interface DigestInput {
  today: string;
  clientIds: Set<string>;
  clientNames: Map<string, string>;
  requests: Array<{ startupId: string; status: string; dueDate: string }>;
  deadlines: Array<{ companyName: string; dueDate: string }>;
  directors: Array<{ startupId: string; dscExpiry: string | null }>;
  fees: Array<{ startupId: string; status: string; dueDate: string }>;
}

export interface Digest {
  title: string;
  body: string;
  late: boolean;
  counts: Record<"filingsLate" | "filingsWeek" | "requestsLate" | "toReview" | "dscSoon" | "feesLate", number>;
}

/** One summary for one person's clients. Null when there is nothing to say (no message on a quiet day). */
export function buildDigest(d: DigestInput): Digest | null {
  const names = new Set([...d.clientIds].map((id) => d.clientNames.get(id)).filter(Boolean) as string[]);
  const week = addDaysIso(d.today, 7);
  const month = addDaysIso(d.today, 30);
  const mine = <T extends { startupId: string }>(rows: T[]) => rows.filter((r) => d.clientIds.has(r.startupId));
  const deadlines = d.deadlines.filter((x) => names.has(x.companyName));
  const counts = {
    filingsLate: deadlines.filter((x) => x.dueDate < d.today).length,
    filingsWeek: deadlines.filter((x) => x.dueDate >= d.today && x.dueDate <= week).length,
    requestsLate: mine(d.requests).filter((r) => r.status === "open" && r.dueDate < d.today).length,
    toReview: mine(d.requests).filter((r) => r.status === "submitted").length,
    dscSoon: mine(d.directors).filter((x) => x.dscExpiry && x.dscExpiry <= month).length,
    feesLate: mine(d.fees).filter((f) => f.status === "unpaid" && f.dueDate < d.today).length,
  };
  const parts: string[] = [];
  const say = (n: number, one: string, many: string) => n > 0 && parts.push(`${n} ${n === 1 ? one : many}`);
  say(counts.filingsLate, "filing overdue", "filings overdue");
  say(counts.filingsWeek, "filing due this week", "filings due this week");
  say(counts.requestsLate, "document request overdue", "document requests overdue");
  say(counts.toReview, "answer to review", "answers to review");
  say(counts.dscSoon, "DSC expiring within 30 days", "DSCs expiring within 30 days");
  say(counts.feesLate, "client fee overdue", "client fees overdue");
  if (parts.length === 0) return null;
  const late = counts.filingsLate + counts.requestsLate + counts.feesLate > 0;
  const headline = late
    ? `${counts.filingsLate + counts.requestsLate + counts.feesLate} overdue across your clients`
    : `${parts.length} thing${parts.length === 1 ? "" : "s"} to look at across your clients`;
  return { title: headline, body: parts.join(" · "), late, counts };
}

/** Whether a digest goes out today. Weekly digests go on Mondays (India date). */
export function digestDueToday(mode: DigestMode, today: string): boolean {
  if (mode === "daily") return true;
  if (mode === "weekly") return new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
  return false;
}

// ---------- Practice status report (CSV) ----------

const csvCell = (v: string | number) => {
  const s = String(v);
  // Neutralise spreadsheet formulas in names a client typed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(rows: Array<Array<string | number>>): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
