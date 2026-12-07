"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Pause, Pencil, Play, Plus, Send, Trash2 } from "lucide-react";
import { Button, Card, Field, Input, Modal, Select, Textarea } from "@/components/ui/primitives";
import { describeTiming, nextSendDate, periodFor, type DigestMode, type Frequency } from "@/lib/firm/automations";
import { api, fmtDate, type Overview } from "./shared";

export interface Rule {
  id: string;
  title: string;
  details: string;
  frequency: Frequency;
  dayOfMonth: number;
  month: number;
  dueInDays: number;
  allClients: boolean;
  startupIds: string[];
  active: boolean;
  lastPeriod: string | null;
  lastSentAt: string | null;
  lastSentCount: number;
}
export interface Settings {
  chaseEnabled: boolean;
  chaseEveryDays: number;
  maxChases: number;
  escalateAfterDays: number;
  digest: DigestMode;
  feeReminders: boolean;
}
export interface Fee {
  id: string;
  startupId: string;
  description: string;
  amountPaise: number;
  dueDate: string;
  status: "unpaid" | "paid" | "written_off";
  payNote: string;
  paidOn: string | null;
  remindersSent: number;
}
export interface AutomationData {
  today: string;
  settings: Settings;
  rules: Rule[];
  fees: Fee[];
  can: { settings: boolean; rules: boolean; allClients: boolean; fees: boolean; feesWrite: boolean; balance: boolean };
}

export function useAutomations() {
  const [data, setData] = useState<AutomationData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api<AutomationData>("/api/firm/automations"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load automations.");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);
  return { data, error, load };
}

export const post = (body: Record<string, unknown>) => api<Record<string, unknown>>("/api/firm/automations", { method: "POST", body: JSON.stringify(body) });

const PRESETS: Array<Pick<Rule, "title" | "details" | "frequency" | "dayOfMonth" | "month" | "dueInDays">> = [
  { title: "Bank statements", details: "Statements for every company bank account for last month, as PDFs from the bank.", frequency: "monthly", dayOfMonth: 1, month: 1, dueInDays: 7 },
  { title: "Sales and purchase invoices", details: "All sales and purchase invoices for last month, with credit and debit notes.", frequency: "monthly", dayOfMonth: 1, month: 1, dueInDays: 5 },
  { title: "Salary and contractor payments", details: "Salary sheet and contractor payments for last month, so TDS can be worked out.", frequency: "monthly", dayOfMonth: 1, month: 1, dueInDays: 5 },
  { title: "Board meeting papers", details: "Agenda items, financials and anything the board needs to approve this quarter.", frequency: "quarterly", dayOfMonth: 1, month: 3, dueInDays: 14 },
  { title: "Year-end documents for audit", details: "Trial balance, fixed asset list, loan statements, confirmations and anything else for the statutory audit.", frequency: "yearly", dayOfMonth: 5, month: 4, dueInDays: 30 },
];

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function AutomationsPanel({ data: firm }: { data: Overview }) {
  const { data, error, load } = useAutomations();
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const names = useMemo(() => new Map(firm.clients.map((c) => [c.id, c.name])), [firm.clients]);

  if (error) return <Card className="p-6 text-sm text-fg-secondary">{error}</Card>;
  if (!data) return <div className="skeleton h-72 rounded-2xl" aria-busy />;

  const toggle = async (r: Rule) => {
    try {
      await post({ action: "rule-save", id: r.id, ...pick(r), active: !r.active });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update.");
    }
  };
  const remove = async (r: Rule) => {
    try {
      await post({ action: "rule-delete", id: r.id });
      toast.success("Rule deleted. Requests it already sent stay open.");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete.");
    }
  };
  const sendNow = async (r: Rule) => {
    try {
      const res = (await post({ action: "rule-send-now", id: r.id })) as { sent?: number; period?: string };
      toast.success(`Sent for ${res.period} to ${res.sent} client${res.sent === 1 ? "" : "s"}.`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send.");
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-0 overflow-hidden">
        <div className="px-5 pt-5 pb-3 flex flex-col sm:flex-row sm:items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="section-title">Recurring document requests</h2>
            <p className="text-xs text-fg-muted">
              Ask clients for the same papers every month, quarter or year without lifting a finger. Requests go out at 8 AM on the day you pick and show up under Document requests.
            </p>
          </div>
          {data.can.rules && firm.clients.length > 0 && (
            <Button onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" aria-hidden /> New rule
            </Button>
          )}
        </div>
        {data.rules.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-fg-secondary">No rules yet. Start with bank statements every month: most firms chase those the most.</p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {data.rules.map((r) => {
              const current = periodFor(r, data.today);
              const sentThisPeriod = r.lastPeriod === current.key;
              return (
                <li key={r.id} className="px-5 py-3 flex flex-col md:flex-row md:items-center gap-2 md:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-medium break-words ${r.active ? "text-fg" : "text-fg-muted"}`}>
                      {r.title}
                      {!r.active && <span className="ml-2 text-xs font-normal">Paused</span>}
                    </p>
                    <p className="text-xs text-fg-muted break-words">
                      {describeTiming(r)} · {r.allClients ? "All clients" : r.startupIds.map((id) => names.get(id) ?? "Removed client").join(", ")}
                    </p>
                    <p className="text-xs text-fg-muted">
                      {r.active ? `Next: ${fmtDate(nextSendDate(r, data.today, r.lastPeriod))}` : "Won't send while paused"}
                      {r.lastSentAt && ` · Last sent ${fmtDate(r.lastSentAt)} to ${r.lastSentCount}`}
                    </p>
                  </div>
                  {data.can.rules && (
                    <div className="flex items-center gap-1 shrink-0">
                      {r.active && !sentThisPeriod && (
                        <Button size="sm" variant="ghost" onClick={() => void sendNow(r)}>
                          <Send className="h-4 w-4" aria-hidden /> Send for {current.label}
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="btn-icon" aria-label={r.active ? `Pause ${r.title}` : `Resume ${r.title}`} onClick={() => void toggle(r)}>
                        {r.active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      </Button>
                      <Button size="sm" variant="ghost" className="btn-icon" aria-label={`Edit ${r.title}`} onClick={() => setEditing(r)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" className="btn-icon" aria-label={`Delete ${r.title}`} onClick={() => void remove(r)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <SettingsCard initial={data.settings} canEdit={data.can.settings} onSaved={load} />

      {editing && (
        <RuleModal
          rule={editing === "new" ? null : editing}
          clients={firm.clients}
          allClientsAllowed={data.can.allClients}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      )}
    </div>
  );
}

const pick = (r: Rule) => ({
  title: r.title,
  details: r.details,
  frequency: r.frequency,
  dayOfMonth: r.dayOfMonth,
  month: r.month,
  dueInDays: r.dueInDays,
  allClients: r.allClients,
  startupIds: r.startupIds,
  active: r.active,
});

function RuleModal({
  rule,
  clients,
  allClientsAllowed,
  onClose,
  onSaved,
}: {
  rule: Rule | null;
  clients: Overview["clients"];
  allClientsAllowed: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [f, setF] = useState(() =>
    rule ? pick(rule) : { ...PRESETS[0]!, allClients: allClientsAllowed, startupIds: [] as string[], active: true },
  );
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true);
    try {
      await post({ action: "rule-save", ...(rule ? { id: rule.id } : {}), ...f });
      toast.success(rule ? "Rule updated." : "Rule saved. It sends from its next date; use Send to start this period now.");
      await onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={rule ? "Edit recurring request" : "New recurring request"} description={describeTiming(f)}>
      <div className="space-y-4">
        {!rule && (
          <Field label="Start from">
            <Select
              aria-label="Start from"
              onChange={(e) => {
                const p = PRESETS[Number(e.target.value)];
                if (p) setF((x) => ({ ...x, ...p }));
              }}
            >
              {PRESETS.map((p, i) => (
                <option key={p.title} value={i}>
                  {p.title}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="What you need" hint="The period is added for you, for example “Bank statements · Dec 2026”.">
          <Input value={f.title} maxLength={120} onChange={(e) => set("title", e.target.value)} />
        </Field>
        <Field label="Details for the client">
          <Textarea rows={3} value={f.details} maxLength={2000} onChange={(e) => set("details", e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="How often">
            <Select value={f.frequency} onChange={(e) => set("frequency", e.target.value as Frequency)}>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </Select>
          </Field>
          {f.frequency !== "monthly" && (
            <Field label={f.frequency === "yearly" ? "Month" : "Month of quarter"}>
              <Select value={f.month} onChange={(e) => set("month", Number(e.target.value))}>
                {(f.frequency === "yearly" ? MONTH_NAMES : ["First", "Second", "Third"]).map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Day">
            <Input type="number" min={1} max={28} value={f.dayOfMonth} onChange={(e) => set("dayOfMonth", Math.min(28, Math.max(1, Number(e.target.value) || 1)))} />
          </Field>
          <Field label="Days to answer">
            <Input type="number" min={1} max={90} value={f.dueInDays} onChange={(e) => set("dueInDays", Math.min(90, Math.max(1, Number(e.target.value) || 1)))} />
          </Field>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-[13px] font-medium text-fg-secondary">Clients</legend>
          {allClientsAllowed && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={f.allClients} onChange={(e) => set("allClients", e.target.checked)} />
              All clients, including ones you add later
            </label>
          )}
          {!f.allClients && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-line divide-y divide-line">
              {clients.map((c) => (
                <label key={c.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={f.startupIds.includes(c.id)}
                    onChange={(e) => set("startupIds", e.target.checked ? [...f.startupIds, c.id] : f.startupIds.filter((i) => i !== c.id))}
                  />
                  <span className="min-w-0 break-words">{c.name}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <div className="flex justify-end gap-3 items-center">
          <button type="button" className="text-sm underline text-fg-secondary cursor-pointer" onClick={onClose}>
            Cancel
          </button>
          <Button onClick={() => void save()} disabled={busy || f.title.trim().length < 2 || (!f.allClients && f.startupIds.length === 0)}>
            {rule ? "Save rule" : "Create rule"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function SettingsCard({ initial, canEdit, onSaved }: { initial: Settings; canEdit: boolean; onSaved: () => Promise<void> }) {
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((x) => ({ ...x, [k]: v }));
  const changed = JSON.stringify(s) !== JSON.stringify(initial);
  const save = async () => {
    setBusy(true);
    try {
      await post({ action: "settings", ...s });
      toast.success("Saved. Automations run every morning at 8 AM.");
      await onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };
  const num = (k: "chaseEveryDays" | "maxChases" | "escalateAfterDays", lo: number, hi: number) => (
    <Input type="number" min={lo} max={hi} value={s[k]} disabled={!canEdit} onChange={(e) => set(k, Math.min(hi, Math.max(lo, Number(e.target.value) || lo)))} />
  );
  return (
    <Card className="p-5 space-y-5">
      <div>
        <h2 className="section-title">Chasers, digest and fee reminders</h2>
        <p className="text-xs text-fg-muted">What happens on its own each morning. Clients only hear from you; your team only hears about their own clients.</p>
      </div>
      <section className="space-y-3">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={s.chaseEnabled} disabled={!canEdit} onChange={(e) => set("chaseEnabled", e.target.checked)} />
          <span>
            <span className="font-medium text-fg">Chase overdue document requests</span>
            <span className="block text-xs text-fg-muted">Clients get a reminder in the app and by email until they answer, and the client&rsquo;s lead hears when it drags on.</span>
          </span>
        </label>
        {s.chaseEnabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:pl-6">
            <Field label="Remind every (days)">{num("chaseEveryDays", 1, 30)}</Field>
            <Field label="At most (reminders)">{num("maxChases", 1, 10)}</Field>
            <Field label="Tell the lead after (days late)" hint="0 to never tell them">
              {num("escalateAfterDays", 0, 60)}
            </Field>
          </div>
        )}
      </section>
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Team digest" hint="Each person gets what’s overdue, due this week, to review, DSCs expiring and fees late, for the clients they lead or review. Quiet days send nothing.">
          <Select value={s.digest} disabled={!canEdit} onChange={(e) => set("digest", e.target.value as DigestMode)}>
            <option value="off">Off</option>
            <option value="daily">Every morning</option>
            <option value="weekly">Monday mornings</option>
          </Select>
        </Field>
        <label className="flex items-start gap-2 text-sm sm:pt-6">
          <input type="checkbox" className="mt-1" checked={s.feeReminders} disabled={!canEdit} onChange={(e) => set("feeReminders", e.target.checked)} />
          <span>
            <span className="font-medium text-fg">Remind clients about unpaid fees</span>
            <span className="block text-xs text-fg-muted">3 days before, on the day, then 1, 14 and 30 days late. Record fees on the Fees tab.</span>
          </span>
        </label>
      </section>
      {canEdit ? (
        <div className="flex justify-end">
          <Button onClick={() => void save()} disabled={busy || !changed}>
            Save automations
          </Button>
        </div>
      ) : (
        <p className="text-xs text-fg-muted">Only the firm&rsquo;s owner or an admin can change these.</p>
      )}
    </Card>
  );
}
