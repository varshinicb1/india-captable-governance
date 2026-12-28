import { applyMemberAccess, listMemberAccess, memberMayOpenCompany } from "@/lib/access/member-access";
import { inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getUserMemberships, listAccessibleStartupIds } from "@/lib/access/accounts";
import { listOpsCompanyIdsForUser } from "@/lib/access/ops-guard";
import { companyPermissions, isCompanyRole, isOrgRole, orgPermissions, type Permission } from "@/lib/access/rbac";
import { todayInIndia } from "@/lib/filings/auto-calendar";
import { getCompanyFilings } from "@/lib/filings/queue";
import { listComplianceDeadlines } from "@/lib/ops/extended-store";
import { listCompanies } from "@/lib/ops/store";
import { logger } from "@/lib/logger";
import { firmsWantingTwoStep, meetingTwoStep } from "@/lib/security/org-policy";
import { appBaseUrlFromEnv, isEmailConfigured, sendEmail, type OptionalKind } from "@/lib/email/mailer";
import { SITE } from "@/lib/site";
import {
  dropPushSubscription,
  getPrefs,
  insertNotifications,
  listPushSubscriptions,
  markDelivered,
  markDeliveryTried,
  touchPushSubscription,
  type NewNotification,
  type NotificationRow,
} from "./store";
import { isPushConfigured, sendPush } from "./webpush";

/** A dated obligation the user can act on, from either the compliance calendar or a filing pack. */
export interface DeadlineSource {
  id: string;
  company: string;
  title: string;
  dueDate: string;
  cost: string | null;
  url: string;
}

const MAX_NEW_PER_SWEEP = 20;
const OVERDUE_WINDOW_DAYS = 90;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * Turns deadlines into reminders. Each deadline gets at most three reminders over its life: one when it
 * enters the lead window, one the day before, one when it goes overdue. Pure, for testing.
 */
export function remindersFor(items: DeadlineSource[], today: string, leadDays: number): NewNotification[] {
  const out: NewNotification[] = [];
  for (const d of items) {
    const left = daysBetween(today, d.dueDate);
    if (left > leadDays || left < -OVERDUE_WINDOW_DAYS) continue;
    const stage = left < 0 ? "overdue" : left <= 1 ? "d1" : "lead";
    const when = left < 0 ? `${-left} day${left === -1 ? "" : "s"} late` : left === 0 ? "due today" : left === 1 ? "due tomorrow" : `due in ${left} days`;
    out.push({
      kind: "deadline",
      dedupeKey: `deadline:${d.id}:${d.dueDate}:${stage}`,
      title: `${d.title} · ${when}`,
      body: [d.company, d.cost ? `If late: ${d.cost}` : null].filter(Boolean).join(" · "),
      url: d.url,
      severity: left < 0 ? "late" : left <= 3 ? "due" : "info",
    });
  }
  // Most urgent first, so the cap never drops an overdue item in favour of a far-off one.
  const rank = { late: 0, due: 1, info: 2 } as const;
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/** Every open deadline across the companies this user may see, without those whose two-step rule they don't meet. */
export async function collectDeadlines(userId: string): Promise<DeadlineSource[]> {
  const all = await getUserMemberships(userId);
  const blocked = await firmsWantingTwoStep(userId, [...all.orgs, ...all.companies].map((m) => m.firmId));
  const memberships = { orgs: all.orgs.filter((o) => !blocked.has(o.firmId)), companies: all.companies.filter((c) => !blocked.has(c.firmId)) };
  const out: DeadlineSource[] = [];

  const opsIds = await listOpsCompanyIdsForUser({ memberships, userId }, "compliance:read");
  if (opsIds.size > 0) {
    const names = new Map((await listCompanies()).map((c) => [c.id, c.companyName] as const));
    for (const companyId of [...opsIds.keys()].slice(0, 25)) {
      for (const d of await listComplianceDeadlines(companyId)) {
        if (d.status === "filed") continue;
        out.push({
          id: `ops:${d.id}`,
          company: names.get(companyId) ?? "Your company",
          title: d.title,
          dueDate: d.dueDate,
          cost: d.penaltyRisk || null,
          url: `/calendar?company=${encodeURIComponent(companyId)}`,
        });
      }
    }
  }

  const startupIds = await listAccessibleStartupIds(userId, "filings:read", blocked);
  if (startupIds.size > 0) {
    const db = await getDb();
    const startups = await db.select().from(schema.startups).where(inArray(schema.startups.id, [...startupIds].slice(0, 25)));
    for (const s of startups) {
      const { packs } = await getCompanyFilings(s);
      for (const p of packs) {
        if (p.status === "filed" || !p.dueDate) continue;
        out.push({
          id: `pack:${s.id}:${p.key}`,
          company: s.name,
          title: `${p.form}: ${p.title}`,
          dueDate: p.dueDate,
          cost: null,
          url: `/startups/${encodeURIComponent(s.slug)}?tab=filings`,
        });
      }
    }
  }
  // Document requests from the user's CA/CS firm (client users only).
  try {
    const { collectRequestDeadlines } = await import("@/lib/firm/reminders");
    out.push(...(await collectRequestDeadlines(memberships.companies)));
  } catch (err) {
    logger.warn("Document request reminders skipped", { error: err instanceof Error ? err.message : String(err) });
  }
  return out;
}

/** Which email category a batch of alerts belongs to (decides the footer and unsubscribe wording). */
export function emailKindFor(fresh: Array<{ kind: string }>): OptionalKind {
  const kinds = new Set(fresh.map((n) => n.kind));
  if ([...kinds].every((k) => k === "deadline")) return "reminder";
  if (kinds.size === 1 && kinds.has("investor_update")) return "investor_update";
  if ([...kinds].every((k) => k === "document_request")) return "document_request";
  return kinds.has("deadline") ? "reminder" : "activity";
}

function subjectFor(kind: OptionalKind, fresh: NotificationRow[], late: number): string {
  if (late > 0) return `${late} overdue item${late === 1 ? "" : "s"} need you · ${SITE.name}`;
  if (fresh.length === 1) return `${fresh[0]!.title} · ${SITE.name}`;
  const noun = kind === "reminder" ? "reminders" : kind === "document_request" ? "document requests" : "updates";
  return `${fresh.length} ${noun} · ${SITE.name}`;
}

/** Sends new notifications out by email and push, per the user's preferences. Never throws. */
export async function deliver(userId: string, fresh: NotificationRow[]): Promise<void> {
  if (fresh.length === 0) return;
  try {
    const prefs = await getPrefs(userId);
    if (prefs.email && isEmailConfigured()) {
      const db = await getDb();
      const user = (
        await db.execute(sql`SELECT "email", "name", "email_verified_at" FROM "workspace_users" WHERE "id" = ${userId}::uuid AND "deleted_at" IS NULL`)
      ) as unknown;
      const row = (Array.isArray(user) ? user : (user as { rows: Record<string, unknown>[] }).rows)[0];
      if (row?.email && row.email_verified_at) {
        const base = appBaseUrlFromEnv();
        const late = fresh.filter((n) => n.severity === "late").length;
        const kind = emailKindFor(fresh);
        const res = await sendEmail({
          kind,
          userId,
          prefsChecked: true,
          to: String(row.email),
          mood: late > 0 ? "panic" : kind === "investor_update" ? "celebrate" : "point",
          subject: subjectFor(kind, fresh, late),
          heading: late > 0 ? `${late} overdue item${late === 1 ? "" : "s"} need you` : kind === "reminder" ? "Coming up" : "New on Stakethread",
          text: `Hi ${String(row.name ?? "").split(" ")[0] || "there"},${fresh.length > 10 ? `\n\nHere are the first 10 of ${fresh.length}. The rest are in the app.` : ""}`,
          items: fresh.slice(0, 10).map((n) => ({ title: n.title, detail: n.body || undefined, late: n.severity === "late" })),
          action: { label: "Open in Stakethread", url: `${base}${fresh[0]!.url.startsWith("/") ? fresh[0]!.url : "/dashboard"}` },
        });
        if (res.delivered) await markDelivered(fresh.map((n) => n.id), "email");
      }
    }
    if (prefs.push && isPushConfigured()) {
      const subs = await listPushSubscriptions(userId);
      let any = false;
      for (const s of subs.slice(0, 10)) {
        const r = await sendPush(s.endpoint);
        if (r === "gone") await dropPushSubscription(s.id);
        if (r === "sent") {
          any = true;
          await touchPushSubscription(s.id);
        }
      }
      if (any) await markDelivered(fresh.map((n) => n.id), "push");
    }
  } catch (err) {
    logger.warn("Notification delivery failed", { error: err instanceof Error ? err.message : String(err) });
  }
}

/** Builds and stores this user's deadline reminders, then delivers the new ones. Returns how many were new. */
export async function sweepUser(userId: string, today = todayInIndia()): Promise<number> {
  const prefs = await getPrefs(userId);
  const reminders = remindersFor(await collectDeadlines(userId), today, prefs.leadDays).slice(0, MAX_NEW_PER_SWEEP);
  const fresh = await insertNotifications(userId, reminders);
  await deliver(userId, fresh);
  return fresh.length;
}

/**
 * Activity alerts: tells everyone else who can see a company (with `perm`) that something happened.
 * Fire-and-forget from route handlers; failures are logged, never surfaced.
 */
export async function notifyCompanyMembers(input: {
  startupId: string;
  exceptUserId: string;
  perm: Permission;
  notification: NewNotification;
}): Promise<void> {
  try {
    const db = await getDb();
    const res = (await db.execute(sql`
      SELECT m."user_id", m."role", 'org' AS "scope", m."firm_id" FROM "org_memberships" m
        JOIN "startups" s ON s."firm_id" = m."firm_id" WHERE s."id" = ${input.startupId}::uuid
      UNION ALL
      SELECT c."user_id", c."role", 'company' AS "scope", s."firm_id" FROM "company_memberships" c
        JOIN "startups" s ON s."id" = c."startup_id" WHERE c."startup_id" = ${input.startupId}::uuid
    `)) as unknown;
    const rows = (Array.isArray(res) ? res : (res as { rows: Record<string, unknown>[] }).rows) ?? [];
    const recipients = new Set<string>();
    // Per-member access set by the primary user: removed permissions and company limits apply to alerts too.
    const orgFirm = rows[0]?.firm_id;
    const overrides = orgFirm ? new Map((await listMemberAccess(String(orgFirm))).map((a) => [a.userId, a])) : new Map();
    for (const r of rows) {
      const uid = String(r.user_id);
      if (uid === input.exceptUserId) continue;
      const role = String(r.role);
      const perms =
        r.scope === "org"
          ? isOrgRole(role) && memberMayOpenCompany(role, overrides.get(uid), input.startupId)
            ? applyMemberAccess(role, overrides.get(uid))
            : null
          : isCompanyRole(role)
            ? companyPermissions(role)
            : null;
      if (perms?.has(input.perm)) recipients.add(uid);
    }
    // Everyone gets the in-app alert; the first few get email/push now and the daily job sends the rest
    // (each send is several subrequests, and Workers allows 50 per call on the free plan).
    const mayOpen = orgFirm ? await meetingTwoStep(String(orgFirm), [...recipients]) : recipients;
    let n = 0;
    for (const uid of [...recipients].filter((u) => mayOpen.has(u)).slice(0, 50)) {
      const fresh = await insertNotifications(uid, [input.notification]);
      if (fresh.length && n++ < 3) {
        await markDeliveryTried(uid, fresh.map((f) => f.id));
        await deliver(uid, fresh);
      }
    }
  } catch (err) {
    logger.warn("Activity notification failed", { error: err instanceof Error ? err.message : String(err) });
  }
}
