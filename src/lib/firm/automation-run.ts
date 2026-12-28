import { listMemberAccess, memberMayOpenCompany } from "@/lib/access/member-access";
import { isOrgRole } from "@/lib/access/rbac";
import { listFirmDeadlines } from "@/lib/cacs/store";
import { companyLinksForFirm } from "@/lib/ops/company-link";
import { logger } from "@/lib/logger";
import { deliver } from "@/lib/notifications/sweep";
import { insertNotifications, markDeliveryTried } from "@/lib/notifications/store";
import { meetingTwoStep } from "@/lib/security/org-policy";
import { listDirectorsForCompanies } from "@/lib/registers/g2-store";
import { addDaysIso, buildDigest, chaseAction, digestDueToday, feeStage, formatInr, periodToSend, type RulePeriod } from "./automations";
import {
  bumpFeeReminders,
  claimFirmsForRun,
  getSettings,
  listRules,
  listUnpaidFees,
  markRuleSent,
  setRuleSentCount,
  type AutoRule,
} from "./automation-store";
import { notifyClientUsers } from "./notify";
import { createRequests, listAssignments, listFirmClients, listFirmRequests, listFirmStaff, updateRequestStatus } from "./store";

/** Most clients one rule sends to in one go (Workers subrequests). The rest wait for "Send now" or the next run. */
export const MAX_CLIENTS_PER_RULE = 50;
/** Most chasers per firm per day; the oldest overdue go first. */
const MAX_CHASES_PER_RUN = 40;

const FEE_TITLE: Record<string, string> = {
  soon: "Fee due soon",
  due: "Fee due today",
  late1: "Fee overdue",
  late14: "Fee overdue by two weeks",
  late30: "Fee overdue by a month",
};

/**
 * Sends one period of a recurring request rule to its clients. The rule's last period is moved first
 * (conditionally), so two runs racing on the same rule can't both send. Returns how many requests went out,
 * or null when another run already sent this period.
 */
export async function sendRulePeriod(
  firmId: string,
  rule: AutoRule,
  period: RulePeriod,
  clientIds: string[],
  by: { actor: string; userId: string | null },
): Promise<number | null> {
  if (!(await markRuleSent(firmId, rule.id, rule.lastPeriod, period.key))) return null;
  const firmClients = new Set(clientIds);
  const targets = (rule.allClients ? clientIds : rule.startupIds.filter((id) => firmClients.has(id))).slice(0, MAX_CLIENTS_PER_RULE);
  if (targets.length === 0) {
    await setRuleSentCount(firmId, rule.id, 0);
    return 0;
  }
  const created = await createRequests(firmId, targets, { title: `${rule.title} · ${period.label}`.slice(0, 160), details: rule.details, dueDate: period.dueDate }, by);
  for (const r of created) {
    // In-app now; the daily catch-up emails them (one batch email per person instead of one per request).
    await notifyClientUsers(
      r.startupId,
      { kind: "document_request", dedupeKey: `docreq:new:${r.id}`, title: `Your CA/CS asked for: ${r.title}`, body: `Due ${r.dueDate}`, url: "/requests", severity: "info" },
      { deliverNow: false },
    );
  }
  await setRuleSentCount(firmId, rule.id, created.length);
  return created.length;
}

export interface FirmRunResult {
  firmId: string;
  requestsCreated: number;
  chasers: number;
  escalations: number;
  feeReminders: number;
  digests: number;
}

/** Runs every automation for one firm for `today`. Each part is independent: one failing doesn't stop the rest. */
export async function runFirm(firmId: string, today: string): Promise<FirmRunResult> {
  const out: FirmRunResult = { firmId, requestsCreated: 0, chasers: 0, escalations: 0, feeReminders: 0, digests: 0 };
  const settings = await getSettings(firmId);
  const clients = await listFirmClients(firmId);
  const clientIds = clients.map((c) => c.id);
  const names = new Map(clients.map((c) => [c.id, c.name] as const));
  const part = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      logger.warn("Firm automation step failed", { step: name, error: err instanceof Error ? err.message : String(err) });
    }
  };

  // 1. Recurring document requests.
  await part("rules", async () => {
    for (const rule of await listRules(firmId)) {
      if (!rule.active) continue;
      const p = periodToSend(rule, today, rule.lastPeriod);
      if (!p) continue;
      const n = await sendRulePeriod(firmId, rule, p, clientIds, { actor: "Automation", userId: rule.createdById });
      out.requestsCreated += n ?? 0;
    }
  });

  const [assignments, everyone] = await Promise.all([listAssignments(firmId), listFirmStaff(firmId)]);
  // Someone the firm's two-step rule keeps out isn't sent its clients' names.
  const mayOpen = await meetingTwoStep(firmId, everyone.map((s) => s.userId));
  const staff = everyone.filter((s) => mayOpen.has(s.userId));
  const leadOf = new Map(assignments.map((a) => [a.startupId, a.leadUserId ?? a.reviewerUserId] as const));
  const staffIds = new Set(staff.map((s) => s.userId));
  let requests = await listFirmRequests(firmId);

  // 2. Chasers for overdue requests, and a nudge to the lead when one is badly late.
  await part("chasers", async () => {
    const overdue = requests.filter((r) => r.status === "open" && r.dueDate < today && names.has(r.startupId)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    let sent = 0;
    for (const r of overdue) {
      const a = chaseAction(r, settings, today);
      if (a.chase && sent < MAX_CHASES_PER_RUN) {
        sent++;
        await notifyClientUsers(
          r.startupId,
          {
            kind: "document_request",
            dedupeKey: `docreq:chase:${r.id}:${r.remindersSent + 1}`,
            title: `Still needed: ${r.title}`,
            body: `${a.daysLate} day${a.daysLate === 1 ? "" : "s"} past the date your CA/CS asked for (${r.dueDate}).`,
            url: "/requests",
            severity: "late",
          },
          { deliverNow: sent <= 3 },
        );
        await updateRequestStatus(firmId, r.id, "reminded");
        out.chasers++;
      }
      const lead = leadOf.get(r.startupId);
      if (a.escalate && lead && staffIds.has(lead)) {
        const fresh = await insertNotifications(lead, [
          {
            kind: "firm_escalation",
            dedupeKey: `docreq:esc:${r.id}`,
            title: `${names.get(r.startupId)} hasn't sent: ${r.title}`,
            body: `${a.daysLate} days late after ${r.remindersSent} reminder${r.remindersSent === 1 ? "" : "s"}. A call may help.`,
            url: "/practice?tab=requests",
            severity: "late",
          },
        ]);
        out.escalations += fresh.length;
      }
    }
    if (out.chasers) requests = await listFirmRequests(firmId);
  });

  // 3. Client fee reminders.
  const unpaid = await listUnpaidFees(firmId).catch(() => []);
  if (settings.feeReminders) {
    await part("fees", async () => {
      let n = 0;
      for (const f of unpaid) {
        if (!names.has(f.startupId)) continue;
        const stage = feeStage(f, today);
        if (!stage) continue;
        n++;
        await notifyClientUsers(
          f.startupId,
          {
            kind: "fee_reminder",
            dedupeKey: `fee:${f.id}:${stage}`,
            title: `${FEE_TITLE[stage]}: ${f.description}`,
            body: [`${formatInr(f.amountPaise)}, due ${f.dueDate}`, f.payNote].filter(Boolean).join(" · "),
            url: "/requests",
            severity: stage.startsWith("late") ? "late" : "due",
          },
          { deliverNow: n <= 3 },
        );
        await bumpFeeReminders(firmId, f.id);
        out.feeReminders++;
      }
    });
  }

  // 4. Staff digest: each person gets a summary of the clients they lead or review (owners and admins
  //    without clients of their own get the whole practice). Quiet days send nothing.
  if (digestDueToday(settings.digest, today)) {
    await part("digest", async () => {
      const [firmDeadlines, directors, access, links] = await Promise.all([
        listFirmDeadlines(firmId, addDaysIso(today, 7)),
        listDirectorsForCompanies(clientIds),
        listMemberAccess(firmId),
        companyLinksForFirm(firmId),
      ]);
      const deadlines = firmDeadlines.map((d) => ({ startupId: links.get(d.companyId) ?? null, dueDate: d.dueDate }));
      const overrides = new Map(access.map((a) => [a.userId, a] as const));
      let delivered = 0;
      for (const s of staff) {
        const role = isOrgRole(s.role) ? s.role : null;
        if (!role || role === "viewer" || role === "billing_admin") continue;
        let mine = new Set(assignments.filter((a) => a.leadUserId === s.userId || a.reviewerUserId === s.userId).map((a) => a.startupId));
        if (mine.size === 0 && (role === "owner" || role === "admin")) mine = new Set(clientIds);
        mine = new Set([...mine].filter((id) => names.has(id) && memberMayOpenCompany(role, overrides.get(s.userId), id)));
        if (mine.size === 0) continue;
        const d = buildDigest({
          today,
          clientIds: mine,
          requests,
          deadlines,
          directors: directors.filter((x) => x.active),
          fees: unpaid,
        });
        if (!d) continue;
        const fresh = await insertNotifications(s.userId, [
          { kind: "firm_digest", dedupeKey: `firm:digest:${firmId}:${today}`, title: d.title, body: d.body, url: "/practice", severity: d.late ? "late" : "info" },
        ]);
        if (fresh.length) {
          out.digests++;
          if (delivered++ < 3) {
            await markDeliveryTried(s.userId, fresh.map((f) => f.id));
            await deliver(s.userId, fresh);
          }
        }
      }
    });
  }
  return out;
}

/** The daily job's entry: a small batch of firms per call. `more` says whether another call should follow. */
export async function runFirmAutomations(today: string, batch = 3): Promise<{ firms: FirmRunResult[]; more: boolean }> {
  const ids = await claimFirmsForRun(today, batch);
  const firms: FirmRunResult[] = [];
  for (const id of ids) {
    try {
      firms.push(await runFirm(id, today));
    } catch (err) {
      logger.warn("Firm automations failed", { error: err instanceof Error ? err.message : String(err) });
    }
  }
  return { firms, more: ids.length === batch };
}
