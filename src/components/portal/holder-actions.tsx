"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, BadgeIndianRupee, FileText, IdCard, ReceiptText, X } from "lucide-react";
import { Badge, Button, Card, Field, Input, Select, Textarea, cn } from "@/components/ui/primitives";
import { fmtInr, fmtInrCompact, fmtNum } from "@/lib/format";
import { taxStatements, type ExerciseRecord } from "@/lib/portal/equity";
import type { PortalRequest } from "@/lib/portal/requests";

type Mode = "exercise" | "transfer" | "kyc" | null;

interface Props {
  slug: string;
  companyName: string;
  grants: { id: string; series: string; exercisable: number; strikeInr: number }[];
  holdings: { id: string; series: string; shares: number }[];
  exercises: ExerciseRecord[];
  perShareInr: number;
}

const STATUS_TONE = { submitted: "amber", approved: "emerald", rejected: "rose", cancelled: "neutral" } as const;
const STATUS_LABEL = { submitted: "Waiting for the company", approved: "Approved", rejected: "Not approved", cancelled: "Cancelled" } as const;
const KIND_ICON = { exercise: BadgeIndianRupee, transfer: ArrowRightLeft, kyc: IdCard } as const;

/**
 * Holder self-service: exercise vested options, ask to transfer shares, send KYC details, see tax figures.
 * Loaded only in the browser (kept out of the Worker bundle).
 */
export default function HolderActions({ slug, companyName, grants, holdings, exercises, perShareInr }: Props) {
  const [mode, setMode] = useState<Mode>(null);
  const [requests, setRequests] = useState<PortalRequest[] | null>(null);
  const api = `/api/portal/${encodeURIComponent(slug)}/requests`;

  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);
  useEffect(() => {
    let alive = true;
    fetch(api, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ requests: PortalRequest[] }>) : null))
      .then((j) => {
        if (alive && j) setRequests(j.requests);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, version]);

  const submit = async (body: Record<string, unknown>) => {
    const res = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      toast.error(json.error ?? "Could not send the request.");
      return false;
    }
    toast.success(`Sent to ${companyName}. You'll get a notification when they reply.`);
    setMode(null);
    load();
    return true;
  };

  const cancel = async (id: string) => {
    const res = await fetch(api, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, action: "cancel" }) });
    if (!res.ok) return void toast.error("Could not cancel that request.");
    load();
  };

  const exercisable = grants.filter((g) => g.exercisable > 0);
  const tax = taxStatements(exercises);
  const perqIfAll = exercisable.reduce((a, g) => a + g.exercisable * Math.max(0, perShareInr - g.strikeInr), 0);

  return (
    <div className="space-y-4">
      <Card className="p-5 sm:p-6 space-y-4">
        <h2 className="section-title text-fg">Requests to {companyName}</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant={mode === "exercise" ? "primary" : "secondary"} size="sm" disabled={exercisable.length === 0} onClick={() => setMode(mode === "exercise" ? null : "exercise")}>
            <BadgeIndianRupee className="h-4 w-4" /> Exercise options
          </Button>
          <Button variant={mode === "transfer" ? "primary" : "secondary"} size="sm" disabled={holdings.length === 0} onClick={() => setMode(mode === "transfer" ? null : "transfer")}>
            <ArrowRightLeft className="h-4 w-4" /> Transfer shares
          </Button>
          <Button variant={mode === "kyc" ? "primary" : "secondary"} size="sm" onClick={() => setMode(mode === "kyc" ? null : "kyc")}>
            <IdCard className="h-4 w-4" /> Send KYC details
          </Button>
        </div>
        {mode === "exercise" && <ExerciseForm grants={exercisable} perShareInr={perShareInr} onSubmit={submit} onClose={() => setMode(null)} />}
        {mode === "transfer" && <TransferForm holdings={holdings} perShareInr={perShareInr} onSubmit={submit} onClose={() => setMode(null)} />}
        {mode === "kyc" && <KycForm onSubmit={submit} onClose={() => setMode(null)} />}

        {requests && requests.length > 0 && (
          <ul className="divide-y divide-line border-t border-line">
            {requests.map((r) => {
              const Icon = KIND_ICON[r.kind];
              return (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 gap-2.5">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" />
                    <div className="min-w-0">
                      <p className="text-[14px] text-fg">{r.summary}</p>
                      <p className="text-xs text-fg-muted">Sent {new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
                      {r.adminNote && <p className="mt-1 whitespace-pre-line text-[13px] text-fg-secondary">{r.adminNote}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                    {r.status === "submitted" && (
                      <Button variant="ghost" size="sm" onClick={() => void cancel(r.id)}>
                        Cancel
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {(tax.length > 0 || perqIfAll > 0) && (
        <Card className="p-5 sm:p-6 space-y-3">
          <h2 className="section-title text-fg flex items-center gap-2">
            <ReceiptText className="h-5 w-5 text-fg-muted" /> Tax statement
          </h2>
          <p className="text-[13px] text-fg-muted">
            When you exercise, the gain over the exercise price (FMV on the exercise date minus what you pay) is a perquisite, taxed with
            your salary. Your employer reports it in Form 12BA and Form 16. These are the inputs.
          </p>
          {tax.map((y) => (
            <div key={y.fy} className="rounded-xl border border-line">
              <div className="flex items-baseline justify-between px-4 py-2.5 border-b border-line">
                <span className="text-[14px] font-medium text-fg">{y.fy}</span>
                <span className="text-[13px] text-fg-secondary">
                  Perquisite <span className="font-medium text-fg tabular-nums">{fmtInr(y.perquisiteInr)}</span>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="text-fg-muted">
                    <tr className="text-left">
                      <th className="px-4 py-2 font-normal">Date</th>
                      <th className="px-4 py-2 font-normal">Options</th>
                      <th className="px-4 py-2 font-normal">FMV</th>
                      <th className="px-4 py-2 font-normal">Exercise price</th>
                      <th className="px-4 py-2 font-normal text-right">Perquisite</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums text-fg">
                    {y.exercises.map((e, i) => (
                      <tr key={i} className="border-t border-line">
                        <td className="px-4 py-2 whitespace-nowrap">{e.date}</td>
                        <td className="px-4 py-2">{fmtNum(e.options)}</td>
                        <td className="px-4 py-2">{fmtInr(e.fmvInr)}</td>
                        <td className="px-4 py-2">{fmtInr(e.strikeInr)}</td>
                        <td className="px-4 py-2 text-right">{fmtInr(e.perquisiteInr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {perqIfAll > 0 && (
            <p className="text-[13px] text-fg-secondary">
              If you exercised every vested option today, the perquisite would be about <span className="font-medium text-fg">{fmtInrCompact(perqIfAll)}</span>.
              Employees of DPIIT-recognised startups may be able to defer the tax; ask your employer.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}

function FormShell({ title, onClose, children, onSubmit, busy, canSubmit, cta }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  onSubmit: () => Promise<unknown>;
  busy: boolean;
  canSubmit: boolean;
  cta: string;
}) {
  return (
    <form
      className="space-y-3 rounded-xl border border-line p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void onSubmit();
      }}
    >
      <div className="flex items-center justify-between">
        <p className="text-[14px] font-medium text-fg">{title}</p>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {children}
      <Button type="submit" disabled={busy || !canSubmit}>
        <FileText className="h-4 w-4" /> {busy ? "Sending…" : cta}
      </Button>
    </form>
  );
}

type Submit = (body: Record<string, unknown>) => Promise<boolean>;

function useBusy(onSubmit: Submit) {
  const [busy, setBusy] = useState(false);
  return {
    busy,
    send: async (body: Record<string, unknown>) => {
      setBusy(true);
      try {
        await onSubmit(body);
      } finally {
        setBusy(false);
      }
    },
  };
}

function ExerciseForm({ grants, perShareInr, onSubmit, onClose }: { grants: Props["grants"]; perShareInr: number; onSubmit: Submit; onClose: () => void }) {
  const [grantId, setGrantId] = useState(grants[0]?.id ?? "");
  const grant = grants.find((g) => g.id === grantId);
  const [options, setOptions] = useState(String(grant?.exercisable ?? ""));
  const [note, setNote] = useState("");
  const { busy, send } = useBusy(onSubmit);
  const n = Math.max(0, Math.floor(Number(options) || 0));
  const cost = grant ? n * grant.strikeInr : 0;
  const perq = grant ? n * Math.max(0, perShareInr - grant.strikeInr) : 0;
  return (
    <FormShell title="Exercise vested options" onClose={onClose} busy={busy} canSubmit={Boolean(grant) && n > 0 && n <= (grant?.exercisable ?? 0)} cta="Send exercise request" onSubmit={() => send({ kind: "exercise", grantId, options: n, note })}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Grant">
          <Select value={grantId} onChange={(e) => setGrantId(e.target.value)}>
            {grants.map((g) => (
              <option key={g.id} value={g.id}>
                {g.series} · {fmtNum(g.exercisable)} vested
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Options to exercise" hint={grant ? `Up to ${fmtNum(grant.exercisable)}` : undefined}>
          <Input inputMode="numeric" value={options} onChange={(e) => setOptions(e.target.value.replace(/[^0-9]/g, ""))} />
        </Field>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 text-[13px]">
        <p className="rounded-xl bg-surface-subtle px-3 py-2.5">
          <span className="text-fg-muted">You pay the company</span>
          <br />
          <span className="font-medium text-fg tabular-nums">{fmtInr(cost)}</span>
        </p>
        <p className="rounded-xl bg-surface-subtle px-3 py-2.5">
          <span className="text-fg-muted">Taxable perquisite, estimated</span>
          <br />
          <span className="font-medium text-fg tabular-nums">{fmtInr(perq)}</span>
        </p>
      </div>
      <p className="text-xs text-fg-muted">
        The company replies with its bank details for the payment. Shares are allotted once the money is received, and your employer
        deducts TDS on the perquisite through payroll.
      </p>
      <Field label="Note (optional)">
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
    </FormShell>
  );
}

function TransferForm({ holdings, perShareInr, onSubmit, onClose }: { holdings: Props["holdings"]; perShareInr: number; onSubmit: Submit; onClose: () => void }) {
  const [holdingId, setHoldingId] = useState(holdings[0]?.id ?? "");
  const h = holdings.find((x) => x.id === holdingId);
  const [shares, setShares] = useState("");
  const [transferee, setTransferee] = useState("");
  const [resident, setResident] = useState(true);
  const [price, setPrice] = useState(perShareInr > 0 ? String(Math.round(perShareInr)) : "");
  const [reason, setReason] = useState("");
  const { busy, send } = useBusy(onSubmit);
  const n = Math.max(0, Math.floor(Number(shares) || 0));
  return (
    <FormShell
      title="Ask to transfer shares"
      onClose={onClose}
      busy={busy}
      canSubmit={Boolean(h) && n > 0 && n <= (h?.shares ?? 0) && transferee.trim().length > 1}
      cta="Send transfer request"
      onSubmit={() => send({ kind: "transfer", holdingId, shares: n, transferee, transfereeResident: resident, pricePerShareInr: Number(price) || 0, reason })}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From">
          <Select value={holdingId} onChange={(e) => setHoldingId(e.target.value)}>
            {holdings.map((x) => (
              <option key={x.id} value={x.id}>
                {x.series} · {fmtNum(x.shares)} shares
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Shares to transfer">
          <Input inputMode="numeric" value={shares} onChange={(e) => setShares(e.target.value.replace(/[^0-9]/g, ""))} />
        </Field>
        <Field label="Buyer's name">
          <Input value={transferee} onChange={(e) => setTransferee(e.target.value)} maxLength={160} />
        </Field>
        <Field label="Price per share (₹)">
          <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-[13px] text-fg-secondary">
        <input type="checkbox" className="h-4 w-4 accent-[var(--brand)]" checked={!resident} onChange={(e) => setResident(!e.target.checked)} />
        The buyer lives outside India (needs FEMA pricing and Form FC-TRS)
      </label>
      <Field label="Reason (optional)">
        <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </Field>
      <p className="text-xs text-fg-muted">
        Most shareholders&apos; agreements give other holders a right of first refusal and need board approval. The company checks these
        before the transfer (Form SH-4) goes ahead.
      </p>
    </FormShell>
  );
}

function KycForm({ onSubmit, onClose }: { onSubmit: Submit; onClose: () => void }) {
  const [f, setF] = useState({ pan: "", address: "", residentStatus: "resident", nationality: "Indian", fatherOrSpouseName: "", occupation: "", dematAccount: "", bankIfsc: "", bankAccount: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const { busy, send } = useBusy(onSubmit);
  const panOk = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(f.pan.trim().toUpperCase());
  return (
    <FormShell title="KYC details for the share registers" onClose={onClose} busy={busy} canSubmit={panOk && f.address.trim().length >= 10} cta="Send securely" onSubmit={() => send({ kind: "kyc", ...f })}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="PAN">
          <Input value={f.pan} onChange={set("pan")} maxLength={10} autoComplete="off" className={cn("uppercase", f.pan && !panOk && "border-late")} />
        </Field>
        <Field label="Residency">
          <Select value={f.residentStatus} onChange={set("residentStatus")}>
            <option value="resident">Resident in India</option>
            <option value="non_resident">Non-resident</option>
          </Select>
        </Field>
        <Field label="Nationality">
          <Input value={f.nationality} onChange={set("nationality")} maxLength={60} />
        </Field>
        <Field label="Father's or spouse's name" hint="Needed for the register of members">
          <Input value={f.fatherOrSpouseName} onChange={set("fatherOrSpouseName")} maxLength={160} />
        </Field>
        <Field label="Occupation">
          <Input value={f.occupation} onChange={set("occupation")} maxLength={80} />
        </Field>
        <Field label="Demat account (optional)" hint="NSDL: IN + 14 characters. CDSL: 16 digits.">
          <Input value={f.dematAccount} onChange={set("dematAccount")} maxLength={20} autoComplete="off" className="uppercase" />
        </Field>
        <Field label="Bank IFSC (optional)">
          <Input value={f.bankIfsc} onChange={set("bankIfsc")} maxLength={11} autoComplete="off" className="uppercase" />
        </Field>
        <Field label="Bank account number (optional)">
          <Input inputMode="numeric" value={f.bankAccount} onChange={set("bankAccount")} maxLength={18} autoComplete="off" />
        </Field>
      </div>
      <Field label="Address">
        <Textarea rows={2} value={f.address} onChange={set("address")} maxLength={400} />
      </Field>
      <p className="text-xs text-fg-muted">Encrypted when stored. Only the company&apos;s admins see it, to fill the statutory registers and filings.</p>
    </FormShell>
  );
}
