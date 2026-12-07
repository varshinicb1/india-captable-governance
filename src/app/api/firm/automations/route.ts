import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission, type AccessContext } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { listMemberAccess } from "@/lib/access/member-access";
import type { Permission } from "@/lib/access/rbac";
import { todayInIndia } from "@/lib/filings/auto-calendar";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { balanceLeads, initialLastPeriod, periodFor } from "@/lib/firm/automations";
import { sendRulePeriod } from "@/lib/firm/automation-run";
import {
  addFee,
  createRule,
  deleteFee,
  deleteRule,
  getFee,
  getRule,
  getSettings,
  listFees,
  listRules,
  saveSettings,
  setFeeStatus,
  updateRule,
  type AutoRule,
} from "@/lib/firm/automation-store";
import { listAssignments, listFirmClients, listFirmStaff, setAssignments, startupsInFirm } from "@/lib/firm/store";

export const dynamic = "force-dynamic";

const noStore = { "cache-control": "no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });

/**
 * Firm automations: recurring document requests, chasers and escalation, the staff digest, client fee
 * reminders and auto-balancing of client leads. Everything is keyed on the caller's active organisation
 * and every client id is checked against it. A member limited to some clients only sees and changes rules
 * and fees for those clients.
 */
export async function GET(req: Request) {
  try {
    const g = await requirePermission(req, "company:read");
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;
    const p = g.ctx.permissions;
    const allowed = g.ctx.allowedStartupIds;
    const [settings, rules, fees] = await Promise.all([
      getSettings(firmId),
      listRules(firmId),
      p.has("finance:read") ? listFees(firmId) : Promise.resolve([]),
    ]);
    const { lastRunOn: _lastRun, ...publicSettings } = settings;
    void _lastRun;
    return json({
      today: todayInIndia(),
      settings: publicSettings,
      rules: allowed ? rules.filter((r) => !r.allClients && r.startupIds.some((id) => allowed.has(id))).map((r) => ({ ...r, startupIds: r.startupIds.filter((id) => allowed.has(id)) })) : rules,
      fees: allowed ? fees.filter((f) => allowed.has(f.startupId)) : fees,
      can: {
        settings: p.has("org:update"),
        rules: p.has("documents:write"),
        allClients: !allowed,
        fees: p.has("finance:read"),
        feesWrite: p.has("finance:write"),
        balance: p.has("members:manage") && !allowed,
      },
    });
  } catch (err) {
    return serverError(err, "Load firm automations");
  }
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31");
const ruleBody = {
  title: z.string().trim().min(2, "Say what you need").max(120),
  details: z.string().trim().max(2000).default(""),
  frequency: z.enum(["monthly", "quarterly", "yearly"]),
  dayOfMonth: z.number().int().min(1).max(28),
  month: z.number().int().min(1).max(12).default(1),
  dueInDays: z.number().int().min(1).max(90),
  allClients: z.boolean(),
  startupIds: z.array(z.string().uuid()).max(500).default([]),
  active: z.boolean().default(true),
};

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("settings"),
    chaseEnabled: z.boolean(),
    chaseEveryDays: z.number().int().min(1).max(30),
    maxChases: z.number().int().min(1).max(10),
    escalateAfterDays: z.number().int().min(0).max(60),
    digest: z.enum(["off", "daily", "weekly"]),
    feeReminders: z.boolean(),
  }),
  z.object({ action: z.literal("rule-save"), id: z.string().max(60).optional(), ...ruleBody }),
  z.object({ action: z.literal("rule-delete"), id: z.string().max(60) }),
  z.object({ action: z.literal("rule-send-now"), id: z.string().max(60) }),
  z.object({
    action: z.literal("fee-add"),
    startupId: z.string().uuid(),
    description: z.string().trim().min(2, "Say what the fee is for").max(160),
    amount: z.number().positive("Enter the amount").max(100_000_000),
    dueDate: isoDate,
    payNote: z.string().trim().max(300).default(""),
  }),
  z.object({ action: z.literal("fee-status"), id: z.string().max(60), status: z.enum(["unpaid", "paid", "written_off"]), paidOn: isoDate.optional() }),
  z.object({ action: z.literal("fee-delete"), id: z.string().max(60) }),
  z.object({ action: z.literal("balance") }),
]);

const PERM: Record<z.infer<typeof actionSchema>["action"], Permission> = {
  settings: "org:update",
  "rule-save": "documents:write",
  "rule-delete": "documents:write",
  "rule-send-now": "documents:write",
  "fee-add": "finance:write",
  "fee-status": "finance:write",
  "fee-delete": "finance:write",
  balance: "members:manage",
};

/** A member limited to some clients may only touch rules whose every client is one of theirs. */
function mayTouchRule(rule: Pick<AutoRule, "allClients" | "startupIds">, ctx: Pick<AccessContext, "allowedStartupIds">): boolean {
  const allowed = ctx.allowedStartupIds;
  if (!allowed) return true;
  return !rule.allClients && rule.startupIds.every((id) => allowed.has(id));
}

export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, actionSchema);
    if (!parsed.ok) return parsed.response;
    const d = parsed.data;
    const g = await requirePermission(req, PERM[d.action]);
    if (!g.ok) return g.response;
    const firmId = g.ctx.firmId!;
    const actor = g.ctx.actor;
    const allowed = g.ctx.allowedStartupIds;
    const notFound = () => json({ error: "Not found.", code: "not_found" }, 404);
    const today = todayInIndia();

    switch (d.action) {
      case "settings": {
        const { action: _a, ...s } = d;
        void _a;
        await saveSettings(firmId, s, actor);
        await appendAuditEntry({ actor, action: "firm.automations_updated", resourceType: "firm", resourceId: firmId, summary: "Changed firm automation settings", metadata: s, silentRealtime: true });
        return json({ ok: true, settings: s });
      }
      case "rule-save": {
        const { action: _a, id, ...input } = d;
        void _a;
        const ids = [...new Set(input.startupIds)];
        if (!input.allClients) {
          if (ids.length === 0) return json({ error: "Pick at least one client, or choose all clients." }, 400);
          const mine = await startupsInFirm(firmId, ids);
          if (mine.size !== ids.length || (allowed && ids.some((i) => !allowed.has(i)))) return notFound();
        }
        const clean = { ...input, startupIds: input.allClients ? [] : ids };
        if (!mayTouchRule(clean, g.ctx)) return json({ error: "You can only set rules for the clients you were given." }, 403);
        if (id) {
          const existing = await getRule(firmId, id);
          if (!existing || !mayTouchRule(existing, g.ctx)) return notFound();
          const rule = await updateRule(firmId, id, clean);
          return rule ? json({ ok: true, rule }) : notFound();
        }
        const rule = await createRule(firmId, clean, initialLastPeriod(clean, today), { actor, userId: g.ctx.userId });
        await appendAuditEntry({ actor, action: "firm.rule_created", resourceType: "firm_rule", resourceId: rule.id, summary: `Recurring request: ${rule.title}`, silentRealtime: true });
        return json({ ok: true, rule }, 201);
      }
      case "rule-delete": {
        const existing = await getRule(firmId, d.id);
        if (!existing || !mayTouchRule(existing, g.ctx)) return notFound();
        await deleteRule(firmId, d.id);
        return json({ ok: true });
      }
      case "rule-send-now": {
        const rule = await getRule(firmId, d.id);
        if (!rule || !mayTouchRule(rule, g.ctx)) return notFound();
        const period = periodFor(rule, today);
        if (rule.lastPeriod === period.key) return json({ error: `Already sent for ${period.label}.` }, 409);
        // "Send now" goes out today, so the due date counts from today rather than the rule's usual day.
        const due = new Date(Date.parse(`${today}T00:00:00Z`) + rule.dueInDays * 86_400_000).toISOString().slice(0, 10);
        const clients = (await listFirmClients(firmId)).map((c) => c.id).filter((i) => !allowed || allowed.has(i));
        const n = await sendRulePeriod(firmId, rule, { ...period, dueDate: due }, clients, { actor, userId: g.ctx.userId });
        if (n === null) return json({ error: `Already sent for ${period.label}.` }, 409);
        await appendAuditEntry({ actor, action: "firm.rule_sent", resourceType: "firm_rule", resourceId: rule.id, summary: `Sent "${rule.title}" for ${period.label} to ${n} client${n === 1 ? "" : "s"}`, silentRealtime: true });
        return json({ ok: true, sent: n, period: period.label });
      }
      case "fee-add": {
        if (!(await startupsInFirm(firmId, [d.startupId])).has(d.startupId) || (allowed && !allowed.has(d.startupId))) return notFound();
        const fee = await addFee(firmId, { startupId: d.startupId, description: d.description, amountPaise: Math.round(d.amount * 100), dueDate: d.dueDate, payNote: d.payNote }, actor);
        await appendAuditEntry({ startupId: d.startupId, actor, action: "firm.fee_added", resourceType: "firm_fee", resourceId: fee.id, summary: `Fee recorded: ${fee.description}`, silentRealtime: true });
        return json({ ok: true, fee }, 201);
      }
      case "fee-status": {
        const fee = await getFee(firmId, d.id);
        if (!fee || (allowed && !allowed.has(fee.startupId))) return notFound();
        const updated = await setFeeStatus(firmId, d.id, d.status, d.status === "paid" ? (d.paidOn ?? today) : null);
        if (!updated) return notFound();
        await appendAuditEntry({ startupId: fee.startupId, actor, action: "firm.fee_status", resourceType: "firm_fee", resourceId: fee.id, summary: `Fee "${fee.description}" marked ${d.status.replace("_", " ")}`, silentRealtime: true });
        return json({ ok: true, fee: updated });
      }
      case "fee-delete": {
        const fee = await getFee(firmId, d.id);
        if (!fee || (allowed && !allowed.has(fee.startupId))) return notFound();
        await deleteFee(firmId, d.id);
        await appendAuditEntry({ startupId: fee.startupId, actor, action: "firm.fee_deleted", resourceType: "firm_fee", resourceId: fee.id, summary: `Fee deleted: ${fee.description}`, silentRealtime: true });
        return json({ ok: true });
      }
      case "balance": {
        if (allowed) return json({ error: "Ask the primary user to balance the team." }, 403);
        const [clients, staff, assignments, access] = await Promise.all([listFirmClients(firmId), listFirmStaff(firmId), listAssignments(firmId), listMemberAccess(firmId)]);
        // People limited to some clients are left out, so nobody gets a client they can't open.
        const limited = new Set(access.filter((a) => a.companyIds !== null).map((a) => a.userId));
        const plan = balanceLeads({ staff: staff.filter((s) => s.role === "owner" || !limited.has(s.userId)), assignments, clientIds: clients.map((c) => c.id) });
        const byLead = new Map<string, string[]>();
        for (const p of plan) byLead.set(p.leadUserId, [...(byLead.get(p.leadUserId) ?? []), p.startupId]);
        for (const [lead, ids] of byLead) await setAssignments(firmId, ids, { leadUserId: lead }, actor);
        if (plan.length) {
          await appendAuditEntry({ actor, action: "firm.assigned", resourceType: "firm", resourceId: firmId, summary: `Auto-balanced ${plan.length} client${plan.length === 1 ? "" : "s"} across the team`, metadata: { plan }, silentRealtime: true });
        }
        return json({ ok: true, assigned: plan.length });
      }
    }
  } catch (err) {
    return serverError(err, "Firm automation action");
  }
}
