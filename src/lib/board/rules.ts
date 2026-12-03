/**
 * Companies Act, 2013 rules for meetings, written as pure functions so they can be tested:
 * quorum (Sec 174, Sec 103), notice (Sec 173(3), Sec 101), meeting frequency (Sec 173(1) and (5)),
 * AGM timing (Sec 96), minutes timelines (Sec 118, SS-1) and minute book page numbering.
 * Articles of association can set stricter rules; these are the statutory minimums.
 */

export type MeetingKind = "board" | "committee" | "agm" | "egm";
export type AttendanceMode = "in_person" | "video" | "absent" | "leave";

export const MS_DAY = 86_400_000;

export function parseDate(d: string): number {
  return Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
}
export function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
export function addDays(d: string, n: number): string {
  return isoDate(parseDate(d) + n * MS_DAY);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b) - parseDate(a)) / MS_DAY);
}

export interface Check {
  ok: boolean;
  label: string;
  detail: string;
}

// ── Quorum ───────────────────────────────────────────────────────────────────

export interface BoardAttendee {
  mode: AttendanceMode;
  interested: boolean;
}

/**
 * Sec 174: one third of total strength or two directors, whichever is higher; directors joining by video
 * count. Interested directors do not count for an item they are interested in; if interested directors are
 * two thirds or more of the strength, the other directors present (at least two) form the quorum.
 */
export function boardQuorum(totalStrength: number, attendees: BoardAttendee[]): Check & { required: number; present: number } {
  const present = attendees.filter((a) => a.mode === "in_person" || a.mode === "video");
  const interested = attendees.filter((a) => a.interested).length;
  const counted = present.filter((a) => !a.interested).length;
  let required = Math.max(2, Math.ceil(totalStrength / 3));
  if (totalStrength > 0 && interested * 3 >= totalStrength * 2) required = 2;
  const ok = counted >= required;
  return {
    ok,
    required,
    present: counted,
    label: ok ? "Quorum present" : "No quorum",
    detail: `${counted} director${counted === 1 ? "" : "s"} counted${interested ? ` (interested directors excluded)` : ""}; ${required} needed (Sec 174: one third of ${totalStrength} or two, whichever is higher).`,
  };
}

/** Sec 103(1)(b): a private company's general meeting needs two members personally present, unless the articles say more. */
export function generalMeetingQuorum(membersPresent: number, isPrivate = true, totalMembers = 0): Check {
  let required = 2;
  if (!isPrivate) required = totalMembers > 5000 ? 30 : totalMembers > 1000 ? 15 : 5;
  const ok = membersPresent >= required;
  return {
    ok,
    label: ok ? "Quorum present" : "No quorum",
    detail: `${membersPresent} member${membersPresent === 1 ? "" : "s"} present; ${required} needed (Sec 103${isPrivate ? ", private company" : ""}).`,
  };
}

// ── Notice ───────────────────────────────────────────────────────────────────

/**
 * Board meetings: at least seven days' written notice (Sec 173(3)). Shorter notice is allowed for urgent
 * business only if at least one independent director attends (or later ratifies, where the company has one).
 * General meetings: 21 clear days (Sec 101), excluding the day of sending and the day of the meeting; shorter
 * notice needs written consent of 95% of members entitled to vote (or, for an EGM, majority in number and 95%
 * of paid-up capital).
 */
export function noticeCheck(kind: MeetingKind, noticeDate: string | null, meetingDate: string, opts: { shorterNoticeConsented?: boolean; independentDirectorPresent?: boolean; byPost?: boolean } = {}): Check {
  if (!noticeDate) return { ok: false, label: "Notice date missing", detail: "Record when the notice was sent so the notice period can be checked." };
  const gap = daysBetween(noticeDate, meetingDate);
  if (kind === "board" || kind === "committee") {
    if (gap >= 7) return { ok: true, label: "Notice period met", detail: `${gap} days' notice (7 needed, Sec 173(3)).` };
    if (opts.independentDirectorPresent) {
      return { ok: true, label: "Shorter notice", detail: `Only ${gap} days' notice. Allowed for urgent business because an independent director attended.` };
    }
    return {
      ok: false,
      label: "Notice too short",
      detail: `Only ${gap} days' notice; 7 are needed. Shorter notice needs at least one independent director present, or the decisions must be ratified by one.`,
    };
  }
  // Clear days exclude both the day of sending and the day of the meeting. Notices by post are deemed
  // served 48 hours after posting (SS-2 1.2.4), so add two days.
  const clear = gap - 1 - (opts.byPost ? 2 : 0);
  if (clear >= 21) return { ok: true, label: "Notice period met", detail: `${clear} clear days (21 needed, Sec 101).` };
  if (opts.shorterNoticeConsented) {
    return { ok: true, label: "Shorter notice with consent", detail: `${clear} clear days. Valid because members gave the shorter-notice consent (Sec 101(1) proviso).` };
  }
  return {
    ok: false,
    label: "Notice too short",
    detail: `${clear} clear days; 21 are needed. Get written consent for shorter notice from members holding 95% of voting power${kind === "egm" ? " (and a majority in number)" : ""}.`,
  };
}

/** The last day a general-meeting notice can go out for a given meeting date. */
export function latestNoticeDate(meetingDate: string, byPost = false): string {
  return addDays(meetingDate, -(22 + (byPost ? 2 : 0)));
}

// ── Board meeting frequency ──────────────────────────────────────────────────

/**
 * Sec 173(1): at least four board meetings a year with no more than 120 days between two meetings.
 * Small companies, OPCs, dormant companies and private companies that are startups (Sec 173(5) and the
 * 13 June 2017 exemption) need one meeting in each half of the calendar year, at least 90 days apart.
 */
export function boardFrequencyCheck(meetingDates: string[], year: number, relaxed: boolean): Check {
  const dates = meetingDates.filter((d) => d.startsWith(String(year))).sort();
  if (relaxed) {
    const h1 = dates.filter((d) => d < `${year}-07-01`);
    const h2 = dates.filter((d) => d >= `${year}-07-01`);
    let paired = false;
    for (const a of h1) for (const b of h2) if (daysBetween(a, b) >= 90) paired = true;
    const ok = paired;
    return {
      ok,
      label: ok ? "Meeting frequency met" : "Meetings due",
      detail: `${h1.length} meeting(s) in Jan to Jun, ${h2.length} in Jul to Dec ${year}. Startups and small companies need one in each half, at least 90 days apart.`,
    };
  }
  let maxGap = 0;
  for (let i = 1; i < dates.length; i++) maxGap = Math.max(maxGap, daysBetween(dates[i - 1]!, dates[i]!));
  const ok = dates.length >= 4 && maxGap <= 120;
  return {
    ok,
    label: ok ? "Meeting frequency met" : "Meetings due",
    detail: `${dates.length} board meeting(s) in ${year}${dates.length > 1 ? `, longest gap ${maxGap} days` : ""}. Four a year are needed, no more than 120 days apart.`,
  };
}

// ── AGM planner ──────────────────────────────────────────────────────────────

export interface AgmStep {
  key: string;
  title: string;
  due: string;
  detail: string;
}

/**
 * The AGM timeline for a financial year ending on `fyEnd` (YYYY-MM-DD). Sec 96: within six months of the
 * year end (nine months for the first AGM) and within 15 months of the last AGM. Filing deadlines after the
 * AGM: AOC-4 in 30 days, MGT-7/7A in 60 days, ADT-1 in 15 days when an auditor is appointed.
 */
export function agmTimeline(fyEnd: string, opts: { firstAgm?: boolean; lastAgmDate?: string | null; plannedDate?: string | null } = {}): {
  deadline: string;
  agmDate: string;
  steps: AgmStep[];
} {
  const fy = new Date(parseDate(fyEnd));
  const months = opts.firstAgm ? 9 : 6;
  const end = new Date(Date.UTC(fy.getUTCFullYear(), fy.getUTCMonth() + months + 1, 0)); // last day of the month
  let deadline = isoDate(end.getTime());
  if (!opts.firstAgm && opts.lastAgmDate) {
    const l = new Date(parseDate(opts.lastAgmDate));
    const fifteen = isoDate(Date.UTC(l.getUTCFullYear(), l.getUTCMonth() + 15, l.getUTCDate()));
    if (fifteen < deadline) deadline = fifteen;
  }
  const agmDate = opts.plannedDate && opts.plannedDate <= deadline ? opts.plannedDate : addDays(deadline, -5);
  const notice = latestNoticeDate(agmDate);
  const steps: AgmStep[] = [
    { key: "audit", title: "Audited financial statements ready", due: addDays(notice, -10), detail: "Auditor signs the financial statements and audit report." },
    {
      key: "board",
      title: "Board meeting: approve accounts, directors' report and AGM notice",
      due: addDays(notice, -3),
      detail: "Approve financial statements (Sec 134), the board's report, and the notice and date of the AGM. Needs 7 days' notice to directors.",
    },
    { key: "notice", title: "Send AGM notice to members, directors and auditor", due: notice, detail: "21 clear days before the AGM (Sec 101), with the financial statements and board's report attached (Sec 136)." },
    { key: "agm", title: "Hold the AGM", due: agmDate, detail: `Statutory deadline ${deadline} (Sec 96). Quorum: two members personally present for a private company.` },
    { key: "minutes", title: "Sign AGM minutes", due: addDays(agmDate, 30), detail: "Prepare and sign within 30 days (Sec 118, SS-2)." },
    { key: "adt1", title: "File ADT-1 (if an auditor was appointed)", due: addDays(agmDate, 15), detail: "Within 15 days of the AGM." },
    { key: "aoc4", title: "File AOC-4 (financial statements)", due: addDays(agmDate, 30), detail: "Within 30 days of the AGM (Sec 137)." },
    { key: "mgt7", title: "File MGT-7 / MGT-7A (annual return)", due: addDays(agmDate, 60), detail: "Within 60 days of the AGM (Sec 92)." },
  ];
  return { deadline, agmDate, steps };
}

// ── Minutes (Sec 118, SS-1 / SS-2) ───────────────────────────────────────────

export const MINUTES_LOCK_DAYS = 30;
export const LINES_PER_PAGE = 40;
export const CHARS_PER_LINE = 90;

/** Pages a minutes entry takes in the minute book, at about 40 lines of 90 characters. */
export function minutesPageCount(text: string): number {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .reduce((n, l) => n + Math.max(1, Math.ceil(l.length / CHARS_PER_LINE)), 0);
  return Math.max(1, Math.ceil(lines / LINES_PER_PAGE));
}

/** SS-1: draft minutes to directors within 15 days; comments within 7 days; minutes final and signed within 30 days. */
export function minutesTimeline(meetingDate: string): { draftDue: string; commentsDue: string; signDue: string; lockOn: string } {
  return {
    draftDue: addDays(meetingDate, 15),
    commentsDue: addDays(meetingDate, 22),
    signDue: addDays(meetingDate, 30),
    lockOn: addDays(meetingDate, MINUTES_LOCK_DAYS),
  };
}

/** Minutes cannot change once signed, or once the 30-day window after the meeting has passed. */
export function minutesLocked(meetingDate: string, signedAt: string | null, today: string): boolean {
  return Boolean(signedAt) || daysBetween(meetingDate, today) > MINUTES_LOCK_DAYS;
}

// ── Action items from minutes ────────────────────────────────────────────────

export interface ParsedAction {
  title: string;
  owner: string | null;
  due: string | null;
}

/**
 * Lines in minutes like "ACTION: File PAS-3 @Priya by 2026-12-20" or "- [ ] Open bank account (Rahul, 15 Jan 2027)"
 * become action items.
 */
export function parseActionItems(minutes: string): ParsedAction[] {
  const out: ParsedAction[] = [];
  for (const raw of minutes.split(/\r?\n/)) {
    const m = raw.match(/^\s*(?:[-*]\s*)?(?:ACTION\s*[:\-]|\[\s\])\s*(.+)$/i);
    if (!m) continue;
    let text = m[1]!.trim();
    let owner: string | null = null;
    let due: string | null = null;
    const at = text.match(/@([\p{L}][\p{L}.' -]{0,40}?)(?=\s+by\b|\s*[,;)]|$)/u);
    if (at) {
      owner = at[1]!.trim();
      text = text.replace(at[0], "").trim();
    }
    const by = text.match(/\b(?:by|due)\s+(\d{4}-\d{2}-\d{2})\b/i) ?? text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (by) {
      due = by[1]!;
      text = text.replace(by[0], "").trim();
    }
    const paren = text.match(/\(([^)]*)\)\s*$/);
    if (paren && !owner) {
      const parts = paren[1]!.split(",").map((p) => p.trim()).filter(Boolean);
      if (parts[0] && !/\d/.test(parts[0])) owner = parts[0];
      text = text.replace(paren[0], "").trim();
    }
    text = text.replace(/[\s,;:-]+$/, "");
    if (text.length >= 3) out.push({ title: text.slice(0, 300), owner, due });
  }
  return out;
}

// ── Redline compare ──────────────────────────────────────────────────────────

export type DiffPart = { kind: "same" | "add" | "del"; text: string };

/** Word-level diff (longest common subsequence). Whitespace is kept with each word. */
export function wordDiff(before: string, after: string): DiffPart[] {
  const a = before.match(/\s*\S+|\s+$/g) ?? [];
  const b = after.match(/\s*\S+|\s+$/g) ?? [];
  // Very long documents: fall back to a line diff to bound the work.
  if (a.length * b.length > 4_000_000) return lineDiff(before, after);
  const n = a.length;
  const m = b.length;
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i]![j] = a[i]!.trim() === b[j]!.trim() ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const out: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], text: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i]!.trim() === b[j]!.trim()) {
      push("same", b[j]!);
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) push("del", a[i++]!);
    else push("add", b[j++]!);
  }
  while (i < n) push("del", a[i++]!);
  while (j < m) push("add", b[j++]!);
  return out;
}

function lineDiff(before: string, after: string): DiffPart[] {
  const a = new Set(before.split("\n"));
  const b = new Set(after.split("\n"));
  const out: DiffPart[] = [];
  for (const l of before.split("\n")) out.push({ kind: b.has(l) ? "same" : "del", text: `${l}\n` });
  for (const l of after.split("\n")) if (!a.has(l)) out.push({ kind: "add", text: `${l}\n` });
  return out;
}
