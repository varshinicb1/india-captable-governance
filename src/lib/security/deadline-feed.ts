import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureOpsTenancy } from "@/lib/access/ops-guard";
import { listComplianceDeadlines } from "@/lib/ops/extended-store";
import { rowsOf } from "./store";

export interface FeedDeadline {
  id: string;
  companyId: string;
  company: string;
  title: string;
  authority: string;
  dueDate: string;
  status: string;
  penaltyRisk: string;
}

/** Open compliance deadlines for the given ops companies, with company names, soonest first. */
export async function deadlinesForCompanies(companyIds: string[], opts: { includeDone?: boolean } = {}): Promise<FeedDeadline[]> {
  if (companyIds.length === 0) return [];
  const db = await getDb();
  const names = new Map(
    rowsOf(
      await db.execute(sql`SELECT "id", "company_name" FROM "company_letterheads" WHERE "id" IN (${sql.join(companyIds.map((id) => sql`${id}`), sql`, `)})`),
    ).map((r) => [String(r.id), String(r.company_name)]),
  );
  const out: FeedDeadline[] = [];
  // A firm can manage many companies; cap the work per request.
  for (const cid of companyIds.slice(0, 200)) {
    const items = await listComplianceDeadlines(cid);
    for (const d of items) {
      if (!opts.includeDone && d.status === "filed") continue;
      out.push({ id: d.id, companyId: cid, company: names.get(cid) ?? "Company", title: d.title, authority: d.authority, dueDate: d.dueDate, status: d.status, penaltyRisk: d.penaltyRisk });
    }
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** Ops company ids in one organisation. */
export async function opsCompanyIdsForFirm(firmId: string): Promise<string[]> {
  await ensureOpsTenancy();
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT "id" FROM "company_letterheads" WHERE "firm_id" = ${firmId}::uuid ORDER BY "id"`)).map((r) => String(r.id));
}

const icsEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** RFC 5545 lines are folded at 75 octets. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let curLen = 0;
  for (const ch of line) {
    const l = new TextEncoder().encode(ch).length;
    if (curLen + l > (out.length === 0 ? 75 : 74)) {
      out.push(cur);
      cur = "";
      curLen = 0;
    }
    cur += ch;
    curLen += l;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/**
 * A subscribable calendar: one all-day event per deadline with stable UIDs (so calendar apps update events
 * in place instead of duplicating them) and reminders 7 and 1 days before.
 */
export function buildDeadlineIcs(items: FeedDeadline[], opts: { name: string; appUrl: string; now?: Date }): string {
  const stamp = (opts.now ?? new Date()).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const multi = new Set(items.map((i) => i.companyId)).size > 1;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Stakethread//Compliance deadlines//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(opts.name)}`,
    "X-PUBLISHED-TTL:PT6H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
  ];
  for (const it of items) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(it.dueDate)) continue;
    const day = it.dueDate.replace(/-/g, "");
    const next = new Date(`${it.dueDate}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const uid = `${it.id.replace(/[^A-Za-z0-9_-]/g, "")}-${it.companyId.replace(/[^A-Za-z0-9_-]/g, "")}@stakethread`;
    const title = multi ? `${it.title} · ${it.company}` : it.title;
    const desc = [`${it.authority} deadline for ${it.company}.`, it.penaltyRisk ? `If missed: ${it.penaltyRisk}` : "", `Open: ${opts.appUrl}/calendar?company=${encodeURIComponent(it.companyId)}`]
      .filter(Boolean)
      .join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day}`,
      `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`,
      `SUMMARY:${icsEscape(title)}`,
      `DESCRIPTION:${icsEscape(desc)}`,
      "TRANSP:TRANSPARENT",
    );
    for (const [trigger, label] of [["-P7D", "in a week"], ["-P1D", "tomorrow"]] as const) {
      lines.push("BEGIN:VALARM", `TRIGGER:${trigger}`, "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(`Due ${label}: ${title}`)}`, "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
