"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button, Card, Field, Input, Modal, Select } from "@/components/ui/primitives";
import { formatInr } from "@/lib/firm/automations";
import { addDays, fmtDate, todayIso, type Overview } from "./shared";
import { post, useAutomations, type Fee } from "./automations-panel";

type Filter = "unpaid" | "paid" | "all";

/** Fees the firm charges each client, with automatic reminders to the client until they're marked paid. */
export default function FeesPanel({ data: firm }: { data: Overview }) {
  const { data, error, load } = useAutomations();
  const [filter, setFilter] = useState<Filter>("unpaid");
  const [adding, setAdding] = useState(false);
  const names = useMemo(() => new Map(firm.clients.map((c) => [c.id, c.name])), [firm.clients]);
  const today = todayIso();

  if (error) return <Card className="p-6 text-sm text-fg-secondary">{error}</Card>;
  if (!data) return <div className="skeleton h-72 rounded-2xl" aria-busy />;
  if (!data.can.fees) return <Card className="p-6 text-sm text-fg-secondary">Ask your firm&rsquo;s owner for finance access to see client fees.</Card>;

  const unpaid = data.fees.filter((f) => f.status === "unpaid");
  const outstanding = unpaid.reduce((s, f) => s + f.amountPaise, 0);
  const overdue = unpaid.filter((f) => f.dueDate < today).reduce((s, f) => s + f.amountPaise, 0);
  const rows = data.fees.filter((f) => filter === "all" || (filter === "paid" ? f.status !== "unpaid" : f.status === "unpaid"));

  const setStatus = async (f: Fee, status: Fee["status"]) => {
    try {
      await post({ action: "fee-status", id: f.id, status });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update.");
    }
  };
  const remove = async (f: Fee) => {
    try {
      await post({ action: "fee-delete", id: f.id });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card className="p-4">
          <span className="block font-num text-2xl font-semibold text-fg">{formatInr(outstanding)}</span>
          <span className="block text-xs text-fg-muted mt-1">Outstanding across {unpaid.length} fee{unpaid.length === 1 ? "" : "s"}</span>
        </Card>
        <Card className="p-4">
          <span className={`block font-num text-2xl font-semibold ${overdue ? "text-late" : "text-fg"}`}>{formatInr(overdue)}</span>
          <span className="block text-xs text-fg-muted mt-1">Past due date</span>
        </Card>
      </div>
      <Card className="p-0 overflow-hidden">
        <div className="px-5 pt-5 pb-3 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="section-title">Client fees</h2>
            <p className="text-xs text-fg-muted">
              {data.settings.feeReminders ? "Clients get reminders on their own until you mark a fee paid." : "Fee reminders are off. Turn them on under Automations."} This is a reminder list, not an invoice or a tax document.
            </p>
          </div>
          <Select className="sm:w-36" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Show">
            <option value="unpaid">Unpaid</option>
            <option value="paid">Paid or written off</option>
            <option value="all">All</option>
          </Select>
          {data.can.feesWrite && firm.clients.length > 0 && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" aria-hidden /> Record fee
            </Button>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-fg-secondary">{filter === "unpaid" ? "Nothing outstanding." : "No fees here yet."}</p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {rows.map((f) => {
              const late = f.status === "unpaid" && f.dueDate < today;
              return (
                <li key={f.id} className="px-5 py-3 flex flex-col md:flex-row md:items-center gap-1 md:gap-4 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-fg break-words">{names.get(f.startupId) ?? "Former client"}</span>
                    <span className="block text-xs text-fg-muted break-words">
                      {f.description}
                      {f.remindersSent > 0 && f.status === "unpaid" && ` · ${f.remindersSent} reminder${f.remindersSent === 1 ? "" : "s"} sent`}
                    </span>
                  </span>
                  <span className="font-num font-semibold text-fg">{formatInr(f.amountPaise)}</span>
                  <span className={`text-xs md:w-40 ${late ? "text-late font-semibold" : "text-fg-muted"}`}>
                    {f.status === "paid" ? `Paid ${fmtDate(f.paidOn)}` : f.status === "written_off" ? "Written off" : `${late ? "Overdue since" : "Due"} ${fmtDate(f.dueDate)}`}
                  </span>
                  {data.can.feesWrite && (
                    <span className="flex items-center gap-3 shrink-0">
                      {f.status === "unpaid" ? (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => void setStatus(f, "paid")}>
                            Mark paid
                          </Button>
                          <button type="button" className="text-xs underline text-fg-muted cursor-pointer" onClick={() => void setStatus(f, "written_off")}>
                            Write off
                          </button>
                        </>
                      ) : (
                        <button type="button" className="text-xs underline text-fg-muted cursor-pointer" onClick={() => void setStatus(f, "unpaid")}>
                          Mark unpaid
                        </button>
                      )}
                      <Button size="sm" variant="ghost" className="btn-icon" aria-label={`Delete fee ${f.description}`} onClick={() => void remove(f)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {adding && (
        <FeeModal
          clients={firm.clients}
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            await load();
          }}
        />
      )}
    </div>
  );
}

function FeeModal({ clients, onClose, onSaved }: { clients: Overview["clients"]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState({ startupId: clients[0]?.id ?? "", description: "", amount: "", dueDate: addDays(todayIso(), 15), payNote: "" });
  const [busy, setBusy] = useState(false);
  const amount = Number(f.amount.replace(/,/g, ""));
  const save = async () => {
    setBusy(true);
    try {
      await post({ action: "fee-add", startupId: f.startupId, description: f.description, amount, dueDate: f.dueDate, payNote: f.payNote });
      toast.success("Fee recorded.");
      await onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Record a client fee" description="The client sees it on their requests page and gets reminders until you mark it paid.">
      <div className="space-y-4">
        <Field label="Client">
          <Select value={f.startupId} onChange={(e) => setF({ ...f, startupId: e.target.value })}>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="For">
          <Input value={f.description} maxLength={160} placeholder="Annual filing fees FY 2025-26" onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Amount (₹)">
            <Input inputMode="decimal" value={f.amount} placeholder="25,000" onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </Field>
          <Field label="Due on">
            <Input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
          </Field>
        </div>
        <Field label="How to pay (optional)" hint="Shown to the client, for example your UPI ID or bank details.">
          <Input value={f.payNote} maxLength={300} onChange={(e) => setF({ ...f, payNote: e.target.value })} />
        </Field>
        <div className="flex justify-end gap-3 items-center">
          <button type="button" className="text-sm underline text-fg-secondary cursor-pointer" onClick={onClose}>
            Cancel
          </button>
          <Button onClick={() => void save()} disabled={busy || !f.startupId || f.description.trim().length < 2 || !(amount > 0) || !f.dueDate}>
            Record fee
          </Button>
        </div>
      </div>
    </Modal>
  );
}
