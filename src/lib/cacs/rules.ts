/**
 * Pure rules for routing compliance work between a company and its CA/CS (no I/O, unit-tested).
 *
 * A compliance item reaches a CA/CS one of three ways (spec, Dec 2026):
 *  - "platform": the company's CA/CS already has a Stakethread firm workspace, so the task lands in its list.
 *  - "invite":   the CA/CS isn't on Stakethread yet; they get an email and join free to work on the task.
 *  - "hire":     the company has no CA/CS; the Stakethread team assigns one (manually, until a marketplace exists).
 */

export const TASK_MODES = ["platform", "invite", "hire"] as const;
export type TaskMode = (typeof TASK_MODES)[number];

export const TASK_STATUSES = ["assigned", "invited", "hire_requested", "in_progress", "done", "declined", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Statuses where the task is still somebody's job. */
export const OPEN_STATUSES: readonly TaskStatus[] = ["assigned", "invited", "hire_requested", "in_progress"];
export const isOpen = (s: TaskStatus) => OPEN_STATUSES.includes(s);

export type TaskSource = "calendar" | "request";

/** What the firm may do next, given the current status. */
export function firmCanMove(from: TaskStatus, to: "in_progress" | "done" | "declined" | "assigned"): boolean {
  if (to === "in_progress") return from === "assigned";
  if (to === "done") return from === "assigned" || from === "in_progress";
  if (to === "declined") return from === "assigned" || from === "in_progress";
  if (to === "assigned") return from === "done"; // reopen
  return false;
}

/** The company may withdraw anything that isn't finished. */
export const companyCanCancel = (from: TaskStatus) => isOpen(from) || from === "declined";

export type Urgency = "overdue" | "urgent" | "pending";

/** Days left before a due date counts as urgent. */
export const URGENT_DAYS = 7;

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

export function daysUntil(dueDate: string, today: string): number {
  return Math.round((toMs(dueDate) - toMs(today)) / DAY);
}

/** Overdue once the due date has passed; urgent within a week; otherwise pending. No due date is pending. */
export function urgencyOf(dueDate: string | null | undefined, today: string): Urgency {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}/.test(dueDate)) return "pending";
  const d = daysUntil(dueDate, today);
  if (d < 0) return "overdue";
  if (d <= URGENT_DAYS) return "urgent";
  return "pending";
}

const RANK: Record<Urgency, number> = { overdue: 0, urgent: 1, pending: 2 };

/** Overdue first, then urgent, then pending; soonest due date first inside each group. */
export function byUrgency<T extends { dueDate: string | null; urgency: Urgency }>(a: T, b: T): number {
  return RANK[a.urgency] - RANK[b.urgency] || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
}

export interface PendingRow {
  key: string;
  companyKey: string;
  companyName: string;
  title: string;
  authority: string;
  dueDate: string | null;
  urgency: Urgency;
  /** "client" = the firm's own client (full access); "assigned" = a task another company gave the firm. */
  access: "client" | "assigned";
  taskId: string | null;
  status: string;
}

/**
 * Pending compliance across every company the firm looks after: its own clients' unfiled calendar items in the
 * window, plus open tasks other companies assigned to it. A calendar item that is also an assigned task shows once.
 */
export function buildPending(input: {
  today: string;
  windowDays: number;
  clientDeadlines: Array<{ id: string; companyId: string; companyName: string; title: string; authority: string; dueDate: string; status: string }>;
  tasks: Array<{ id: string; deadlineId: string | null; opsCompanyId: string; companyName: string; title: string; authority: string; dueDate: string | null; status: TaskStatus; source: TaskSource }>;
}): PendingRow[] {
  const out: PendingRow[] = [];
  const taskByDeadline = new Map(input.tasks.filter((t) => t.deadlineId && isOpen(t.status)).map((t) => [t.deadlineId!, t]));
  for (const d of input.clientDeadlines) {
    if (d.status === "filed") continue;
    if (daysUntil(d.dueDate, input.today) > input.windowDays) continue;
    const t = taskByDeadline.get(d.id);
    out.push({
      key: `d:${d.id}`,
      companyKey: d.companyId,
      companyName: d.companyName,
      title: d.title,
      authority: d.authority,
      dueDate: d.dueDate,
      urgency: urgencyOf(d.dueDate, input.today),
      access: "client",
      taskId: t?.id ?? null,
      status: t?.status ?? "open",
    });
  }
  const shown = new Set(input.clientDeadlines.map((d) => d.id));
  for (const t of input.tasks) {
    if (!isOpen(t.status) || t.source === "request") continue;
    if (t.deadlineId && shown.has(t.deadlineId)) continue;
    out.push({
      key: `t:${t.id}`,
      companyKey: t.opsCompanyId,
      companyName: t.companyName,
      title: t.title,
      authority: t.authority,
      dueDate: t.dueDate,
      urgency: urgencyOf(t.dueDate, input.today),
      access: "assigned",
      taskId: t.id,
      status: t.status,
    });
  }
  return out.sort(byUrgency);
}

/** Free for invited CA/CS: viewing and working assigned tasks. Everything else needs a paid practice plan. */
export function firmHasPremium(ent: { plan: string; readOnly: boolean }): boolean {
  return !ent.readOnly && ent.plan !== "free";
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
