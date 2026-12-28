"use client";

import { CheckedForm } from "@/components/ui/checked-form";
import type { Refusal } from "@/components/ui/field-errors";
import { postOnce } from "@/lib/client/post-once";
import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeftRight, ChevronDown, ChevronRight, Download, PenLine, Printer } from "lucide-react";
import type { InstrumentRow, StartupRow } from "@/lib/queries";
import {
  allotmentsCsv,
  buildRegisters,
  esopCsv,
  membersCsv,
  otherSecuritiesCsv,
  transfersCsv,
  type LedgerEvent,
  type MemberEntry,
  type StakeholderProfile,
} from "@/lib/registers/registers";
import { fmtInr, fmtInrCompact, fmtNum, HOLDER_TYPE_LABEL, KIND_LABEL } from "@/lib/format";
import { Badge, Button, Card, Field, Input, Modal, Select, Textarea, cn } from "@/components/ui/primitives";
import { EmptyState } from "@/components/brand/RiveAsset";
import { useMoney } from "@/jurisdictions/react";
import { logGeneratedDocument } from "@/lib/audit/client";

export interface StakeholderRecord extends StakeholderProfile {
  id: string;
}

type RegisterView = "members" | "allotments" | "transfers" | "esop" | "other";

const VIEWS: { id: RegisterView; label: string; form: string }[] = [
  { id: "members", label: "Members", form: "MGT-1" },
  { id: "allotments", label: "Allotments", form: "PAS-3 basis" },
  { id: "transfers", label: "Transfers", form: "SH-4" },
  { id: "esop", label: "Employee options", form: "SH-6" },
  { id: "other", label: "Debentures & notes", form: "MGT-2" },
];

const RESIDENCY_LABEL: Record<string, string> = { resident: "Resident", non_resident: "Non-resident", unknown: "Residency unknown" };
const STAMP_DUTY_RATE = 0.00015;

function download(name: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function RegistersTab({
  startup,
  instruments,
  events,
  stakeholders,
  onRefresh,
}: {
  startup: StartupRow;
  instruments: InstrumentRow[];
  events: LedgerEvent[];
  stakeholders: StakeholderRecord[];
  onRefresh: () => Promise<void>;
}) {
  const { money: fmtInr, compact: fmtInrCompact, number: fmtNum } = useMoney();
  const [view, setView] = useState<RegisterView>("members");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<MemberEntry | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [onlyGaps, setOnlyGaps] = useState(false);

  const registers = useMemo(
    () =>
      buildRegisters({
        company: { name: startup.name, cin: startup.cin, faceValueInr: startup.faceValueInr },
        events,
        instruments,
        stakeholders,
      }),
    [startup, events, instruments, stakeholders],
  );

  const members = onlyGaps ? registers.members.filter((m) => !m.ceasedOn && m.missing.length > 0) : registers.members;
  const currentMembers = registers.members.filter((m) => !m.ceasedOn);

  const exportCurrent = async () => {
    const slug = startup.slug;
    const map: Record<RegisterView, [string, string]> = {
      members: [`${slug}-register-of-members-MGT-1.csv`, membersCsv(registers)],
      allotments: [`${slug}-register-of-allotments.csv`, allotmentsCsv(registers)],
      transfers: [`${slug}-register-of-transfers.csv`, transfersCsv(registers)],
      esop: [`${slug}-register-of-esops-SH-6.csv`, esopCsv(registers)],
      other: [`${slug}-register-of-other-security-holders-MGT-2.csv`, otherSecuritiesCsv(registers)],
    };
    const [name, csv] = map[view];
    try {
      await logGeneratedDocument({ kind: "register_csv", title: name, format: "csv", startupSlug: slug, content: csv });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export stopped.");
      return;
    }
    download(name, csv);
    toast.success("Register exported.");
  };

  return (
    <div className="space-y-6 print-area">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg">Statutory registers</h2>
          <p className="text-xs text-fg-muted mt-0.5">
            Built from {fmtNum(registers.eventCount)} ledger entries
            {registers.lastEventAt ? ` · last change ${new Date(registers.lastEventAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}. Every
            allotment, grant, transfer or edit on the cap table updates them. Drafts for CS review.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 no-print lg:shrink-0">
          <Button variant="secondary" size="sm" onClick={() => setTransferOpen(true)}>
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Record transfer
          </Button>
          <Button variant="secondary" size="sm" onClick={exportCurrent}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Metric label="Members" value={fmtNum(currentMembers.length)} hint={`${fmtNum(registers.members.length - currentMembers.length)} former`} />
        <Metric label="Shares on the register" value={fmtNum(currentMembers.reduce((a, m) => a + m.totalShares, 0))} hint={`FV ${fmtInr(startup.faceValueInr)}`} />
        <Metric label="Allotments recorded" value={fmtNum(registers.allotments.length)} hint={`${fmtNum(registers.transfers.length)} transfers`} />
        <Metric
          label="Details missing"
          value={fmtNum(registers.gaps.length)}
          hint={registers.gaps.length ? "members to complete" : "every member complete"}
          tone={registers.gaps.length ? "warn" : undefined}
        />
      </div>

      {registers.reconciliation.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-due/80 bg-due-soft dark:border-due/50 dark:bg-due-soft px-4 py-3 text-[13px] text-due dark:text-due">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            {registers.reconciliation.length} holding{registers.reconciliation.length === 1 ? "" : "s"} on the cap table don&apos;t match the ledger (
            {registers.reconciliation.slice(0, 3).map((r) => `${r.holder}: ${fmtNum(r.ledger)} vs ${fmtNum(r.capTable)}`).join("; ")}). Edit the holding once to post the difference.
          </span>
        </div>
      )}

      <div className="no-print flex items-center gap-1 overflow-x-auto rounded-lg bg-fg/[0.045] p-0.5 w-fit max-w-full" role="tablist" aria-label="Register">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            role="tab"
            aria-selected={view === v.id}
            onClick={() => setView(v.id)}
            className={cn(
              "whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-100 cursor-pointer",
              view === v.id ? "bg-surface text-fg shadow-[0_1px_2px_rgba(0,0,0,0.06)]" : "text-fg-muted hover:text-fg",
            )}
          >
            {v.label} <span className="text-fg-faint">· {v.form}</span>
          </button>
        ))}
      </div>

      <div className="hidden print:block">
        <h1 className="text-xl font-semibold">{startup.name}</h1>
        <p className="text-xs">
          {startup.cin} · {VIEWS.find((v) => v.id === view)!.label} register ({VIEWS.find((v) => v.id === view)!.form}) · draft as on {registers.asOf}
        </p>
      </div>

      {view === "members" && (
        <Card className="overflow-hidden">
          <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Register of members</h3>
              <p className="text-xs text-fg-muted">Form MGT-1 · equity and preference shareholders · click a member for their history</p>
            </div>
            {registers.gaps.length > 0 && (
              <label className="no-print flex items-center gap-2 text-xs text-fg-secondary cursor-pointer">
                <input type="checkbox" checked={onlyGaps} onChange={(e) => setOnlyGaps(e.target.checked)} className="accent-[var(--brand)]" />
                Only members with missing details
              </label>
            )}
          </div>
          {members.length === 0 ? (
            <EmptyState kind="people" title="No members yet" compact>
              Add equity or CCPS on the cap table, or import one, and members appear here.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-surface-subtle text-xs text-fg-muted">
                  <tr>
                    <th className="pl-6 pr-3 py-3 font-medium">Folio</th>
                    <th className="px-3 py-3 font-medium">Member</th>
                    <th className="px-3 py-3 font-medium">Class</th>
                    <th className="px-3 py-3 font-medium text-right">Shares</th>
                    <th className="px-3 py-3 font-medium text-right">Nominal value</th>
                    <th className="px-3 py-3 font-medium">Distinctive nos.</th>
                    <th className="px-3 py-3 font-medium">Member since</th>
                    <th className="px-3 pr-6 py-3 font-medium">Register details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {members.map((m) => {
                    const open = expanded === m.name;
                    const holdings = m.holdings.length ? m.holdings : null;
                    return (
                      <Fragment key={m.name}>
                        <tr
                          className={cn("cursor-pointer hover:bg-fg/[0.02] align-top", m.ceasedOn && "text-fg-muted")}
                          onClick={() => setExpanded(open ? null : m.name)}
                        >
                          <td className="pl-6 pr-3 py-3 font-num text-fg-secondary whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              {open ? <ChevronDown className="h-3.5 w-3.5 no-print" /> : <ChevronRight className="h-3.5 w-3.5 no-print" />}
                              {m.folio}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-medium text-fg">{m.name}</div>
                            <div className="text-xs text-fg-muted">
                              {HOLDER_TYPE_LABEL[m.holderType] ?? m.holderType} · {m.category === "body_corporate" ? "Body corporate" : "Individual"} ·{" "}
                              {RESIDENCY_LABEL[m.residentStatus] ?? m.residentStatus}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            {holdings ? holdings.map((h) => <div key={h.series}>{h.kind === "equity" ? "Equity" : h.series}</div>) : <span>—</span>}
                          </td>
                          <td className="px-3 py-3 text-right font-num">
                            {holdings ? holdings.map((h) => <div key={h.series}>{fmtNum(h.shares)}</div>) : "0"}
                          </td>
                          <td className="px-3 py-3 text-right font-num">
                            {holdings ? holdings.map((h) => <div key={h.series}>{fmtInr(h.nominalValueInr)}</div>) : "—"}
                          </td>
                          <td className="px-3 py-3 font-num text-xs text-fg-secondary max-w-[180px]">
                            {holdings ? holdings.map((h) => <div key={h.series} className="truncate" title={h.distinctive}>{h.distinctive}</div>) : "—"}
                          </td>
                          <td className="px-3 py-3 font-num whitespace-nowrap">
                            {m.becameMemberOn}
                            {m.ceasedOn && <div className="text-xs">Ceased {m.ceasedOn}</div>}
                          </td>
                          <td className="px-3 pr-6 py-3">
                            <div className="flex items-start justify-between gap-2">
                              {m.missing.length === 0 ? (
                                <span className="text-xs text-accent">Complete</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {m.missing.map((f) => (
                                    <Badge key={f} tone="amber">
                                      {f}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                              <button
                                type="button"
                                className="no-print shrink-0 rounded-md p-1 text-fg-muted hover:bg-fg/[0.06] hover:text-fg cursor-pointer"
                                aria-label={`Edit register details for ${m.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditing(m);
                                }}
                              >
                                <PenLine className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {open && (
                          <tr className="bg-surface-subtle/60">
                            <td colSpan={8} className="px-6 py-4">
                              <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
                                <dl className="text-xs space-y-1.5">
                                  <Detail label="PAN" value={m.pan} />
                                  <Detail label="Address" value={m.address} />
                                  <Detail label="Email" value={m.email} />
                                  <Detail label="Father's / spouse's name" value={m.fatherOrSpouseName} />
                                  <Detail label="Occupation" value={m.occupation} />
                                  <Detail label="Nationality" value={m.nationality} />
                                </dl>
                                <table className="w-full text-xs">
                                  <thead className="text-fg-muted">
                                    <tr>
                                      <th className="text-left font-medium py-1">Date</th>
                                      <th className="text-left font-medium py-1">Entry</th>
                                      <th className="text-left font-medium py-1">Class</th>
                                      <th className="text-right font-medium py-1">Shares</th>
                                      <th className="text-right font-medium py-1">Price</th>
                                      <th className="text-left font-medium py-1 pl-4">Distinctive nos.</th>
                                      <th className="text-right font-medium py-1">Balance</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {m.history.map((h, i) => (
                                      <tr key={i} className="border-t border-line">
                                        <td className="py-1.5 font-num">{h.date}</td>
                                        <td className="py-1.5">
                                          {h.type}
                                          {h.counterparty ? ` (${h.quantity < 0 ? "to" : "from"} ${h.counterparty})` : ""}
                                        </td>
                                        <td className="py-1.5">{h.series}</td>
                                        <td className={cn("py-1.5 text-right font-num", h.quantity < 0 && "text-late dark:text-late")}>
                                          {h.quantity > 0 ? "+" : ""}
                                          {fmtNum(h.quantity)}
                                        </td>
                                        <td className="py-1.5 text-right font-num">{h.pricePerUnit ? fmtInr(h.pricePerUnit) : "—"}</td>
                                        <td className="py-1.5 pl-4 font-num text-fg-secondary">{h.distinctive}</td>
                                        <td className="py-1.5 text-right font-num">{fmtNum(h.balance)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="px-6 py-3 border-t border-line text-xs text-fg-muted">
            Distinctive numbers apply to shares held in physical form; for dematerialised holdings the depository record is the register (s.88(3)).
          </p>
        </Card>
      )}

      {view === "allotments" && (
        <SimpleTable
          title="Register of allotments"
          subtitle="Every allotment in date order. Each allotment date feeds a PAS-3 pack in Filings."
          empty="No allotments yet."
          head={["Date", "Allottee", "Security", "Quantity", "Price", "Premium", "Consideration", "Distinctive nos."]}
          right={[3, 4, 5, 6]}
          rows={registers.allotments
            .slice()
            .reverse()
            .map((a) => [
              a.date,
              <span key="n">
                {a.allottee}
                {a.residentStatus === "non_resident" && (
                  <Badge tone="violet" className="ml-1.5">
                    Non-resident
                  </Badge>
                )}
              </span>,
              a.kind === "equity" ? "Equity" : a.series,
              fmtNum(a.quantity),
              a.pricePerUnit ? fmtInr(a.pricePerUnit) : "—",
              a.premiumPerUnit ? fmtInr(a.premiumPerUnit) : "—",
              a.amountInr ? fmtInrCompact(a.amountInr) : "—",
              a.distinctive,
            ])}
        />
      )}

      {view === "transfers" && (
        <SimpleTable
          title="Register of transfers"
          subtitle="Transfers recorded with an SH-4 instrument. Resident to non-resident transfers also need FC-TRS."
          empty="No transfers recorded. Use “Record transfer” when shares change hands."
          head={["Date", "Transferor", "Transferee", "Class", "Quantity", "Price", "Consideration", "Distinctive nos."]}
          right={[4, 5, 6]}
          rows={registers.transfers
            .slice()
            .reverse()
            .map((t) => [
              t.date,
              t.transferor,
              <span key="t">
                {t.transferee}
                {t.crossBorder && (
                  <Badge tone="violet" className="ml-1.5">
                    FC-TRS
                  </Badge>
                )}
              </span>,
              t.kind === "equity" ? "Equity" : t.series,
              fmtNum(t.quantity),
              t.pricePerUnit ? fmtInr(t.pricePerUnit) : "—",
              t.amountInr ? fmtInrCompact(t.amountInr) : "—",
              t.distinctive,
            ])}
        />
      )}

      {view === "esop" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {registers.esop.schemes.map((s) => (
              <Card key={s.scheme} className="p-5 space-y-2">
                <p className="text-sm font-semibold text-fg">{s.scheme}</p>
                <dl className="grid grid-cols-2 gap-y-1 text-xs">
                  <dt className="text-fg-muted">Granted</dt>
                  <dd className="text-right font-num">{fmtNum(s.granted)}</dd>
                  <dt className="text-fg-muted">Vested</dt>
                  <dd className="text-right font-num">{fmtNum(s.vested)}</dd>
                  <dt className="text-fg-muted">Lapsed</dt>
                  <dd className="text-right font-num">{fmtNum(s.lapsed)}</dd>
                  <dt className="text-fg-muted">Options in force</dt>
                  <dd className="text-right font-num">{fmtNum(s.outstanding)}</dd>
                  <dt className="text-fg-muted">Unallocated pool</dt>
                  <dd className="text-right font-num">{fmtNum(s.poolUnallocated)}</dd>
                </dl>
              </Card>
            ))}
          </div>
          <SimpleTable
            title="Register of employee stock options"
            subtitle="Form SH-6 · employee-wise details"
            empty="No option grants yet."
            head={["Employee", "Scheme", "Grant date", "Granted", "Vested", "Unvested", "Lapsed", "Exercise price", "In force"]}
            right={[3, 4, 5, 6, 7, 8]}
            rows={registers.esop.grants.map((g) => [
              g.grantee,
              g.scheme,
              g.grantDate,
              fmtNum(g.granted),
              fmtNum(g.vested),
              fmtNum(g.unvested),
              fmtNum(g.lapsed),
              fmtInr(g.exercisePriceInr),
              fmtNum(g.outstanding),
            ])}
          />
        </div>
      )}

      {view === "other" && (
        <SimpleTable
          title="Register of debenture holders and other security holders"
          subtitle="Form MGT-2 · CCDs and convertible notes until they convert"
          empty="No CCDs or convertible notes outstanding."
          head={["Holder", "Security", "Allotted on", "Principal", "Interest", "Discount", "Valuation cap", "Residency"]}
          right={[3, 4, 5, 6]}
          rows={registers.otherSecurities.map((o) => [
            o.holder,
            `${KIND_LABEL[o.kind] ?? o.kind} · ${o.series}`,
            o.allottedOn,
            fmtInrCompact(o.principalInr),
            o.interestPct ? `${o.interestPct}%` : "—",
            o.discountPct ? `${o.discountPct}%` : "—",
            o.capInr ? fmtInrCompact(o.capInr) : "—",
            RESIDENCY_LABEL[o.residentStatus] ?? o.residentStatus,
          ])}
        />
      )}

      <ProfileModal
        member={editing}
        startup={startup}
        stakeholder={editing ? stakeholders.find((s) => s.name === editing.name) ?? null : null}
        onClose={() => setEditing(null)}
        onSaved={onRefresh}
      />
      <TransferModal
        open={transferOpen}
        onOpenChange={setTransferOpen}
        startup={startup}
        instruments={instruments}
        stakeholders={stakeholders}
        onSaved={onRefresh}
      />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-fg-muted">{label}</dt>
      <dd className={cn(value ? "text-fg" : "text-due dark:text-due")}>{value || "Not on file"}</dd>
    </div>
  );
}

function Metric({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "warn" }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      <p className={cn("mt-1.5 font-num text-xl font-semibold", tone === "warn" ? "text-due dark:text-due" : "text-fg")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-fg-muted">{hint}</p>}
    </Card>
  );
}

function SimpleTable({
  title,
  subtitle,
  head,
  rows,
  right = [],
  empty,
}: {
  title: string;
  subtitle: string;
  head: string[];
  rows: React.ReactNode[][];
  right?: number[];
  empty: string;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="px-6 py-4 border-b border-line">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs text-fg-muted">{subtitle}</p>
      </div>
      {rows.length === 0 ? (
        <EmptyState kind="ledger" title="Nothing here yet" compact>
          {empty}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-surface-subtle text-xs text-fg-muted">
              <tr>
                {head.map((h, i) => (
                  <th key={h} className={cn("px-3 py-3 font-medium whitespace-nowrap", i === 0 && "pl-6", i === head.length - 1 && "pr-6", right.includes(i) && "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, i) => (
                    <td
                      key={i}
                      className={cn(
                        "px-3 py-2.5",
                        i === 0 && "pl-6 font-num whitespace-nowrap",
                        i === r.length - 1 && "pr-6",
                        right.includes(i) && "text-right font-num",
                      )}
                    >
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ProfileModal({
  member,
  stakeholder,
  startup,
  onClose,
  onSaved,
}: {
  member: MemberEntry | null;
  stakeholder: StakeholderRecord | null;
  startup: StartupRow;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  return (
    <Modal open={Boolean(member)} onOpenChange={(o) => !o && onClose()} title={member ? `Register details · ${member.name}` : ""} description="These fill the register of members and the filing packs.">
      {member && <ProfileForm key={member.name} member={member} stakeholder={stakeholder} startup={startup} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function ProfileForm({
  member,
  stakeholder,
  startup,
  onClose,
  onSaved,
}: {
  member: MemberEntry;
  stakeholder: StakeholderRecord | null;
  startup: StartupRow;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [f, setF] = useState({
    category: stakeholder?.category ?? member.category,
    pan: stakeholder?.pan ?? "",
    address: stakeholder?.address ?? "",
    email: stakeholder?.email ?? "",
    nationality: stakeholder?.nationality ?? "",
    residentStatus: stakeholder?.residentStatus ?? "unknown",
    fatherOrSpouseName: stakeholder?.fatherOrSpouseName ?? "",
    occupation: stakeholder?.occupation ?? "",
    folio: stakeholder?.folio ?? member.folio,
  });
  const [saving, setSaving] = useState(false);
  const save = async (): Promise<Refusal | void> => {
    setSaving(true);
    try {
      const res = await fetch(`/api/startups/${startup.slug}/stakeholders`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: member.name, ...f }),
      });
      if (!res.ok) return (await res.json().catch(() => ({}))) as Refusal;
      await onSaved();
      onClose();
      toast.success(`Saved details for ${member.name}.`);
    } finally {
      setSaving(false);
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <CheckedForm onSend={save} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="PAN" name="pan">
        <Input value={f.pan} onChange={(e) => setF({ ...f, pan: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" maxLength={10} />
      </Field>
      <Field label="Category" name="category">
        <Select value={f.category} onChange={set("category")}>
          <option value="individual">Individual</option>
          <option value="body_corporate">Body corporate / fund</option>
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Address" name="address">
          <Textarea rows={2} value={f.address} onChange={set("address")} />
        </Field>
      </div>
      <Field label="Residential status" name="residentStatus" hint="Non-resident allotments need FC-GPR">
        <Select value={f.residentStatus} onChange={set("residentStatus")}>
          <option value="resident">Resident in India</option>
          <option value="non_resident">Person resident outside India</option>
          <option value="unknown">Unknown</option>
        </Select>
      </Field>
      <Field label="Nationality / country" name="nationality">
        <Input value={f.nationality} onChange={set("nationality")} />
      </Field>
      <Field label="Father's / spouse's name" name="fatherOrSpouseName" hint="Individuals only">
        <Input value={f.fatherOrSpouseName} onChange={set("fatherOrSpouseName")} />
      </Field>
      <Field label="Occupation" name="occupation">
        <Input value={f.occupation} onChange={set("occupation")} />
      </Field>
      <Field label="Email" name="email">
        <Input type="email" value={f.email} onChange={set("email")} />
      </Field>
      <Field label="Folio no." name="folio">
        <Input value={f.folio} onChange={set("folio")} />
      </Field>
      <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save details"}
        </Button>
      </div>
    </CheckedForm>
  );
}

function TransferModal({
  open,
  onOpenChange,
  startup,
  instruments,
  stakeholders,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  startup: StartupRow;
  instruments: InstrumentRow[];
  stakeholders: StakeholderRecord[];
  onSaved: () => Promise<void>;
}) {
  const { money: fmtInr, number: fmtNum } = useMoney();
  const holdings = instruments.filter((i) => (i.kind === "equity" || i.kind === "ccps") && i.shares > 0);
  const [f, setF] = useState({
    fromInstrumentId: "",
    toHolder: "",
    toHolderType: "investor",
    quantity: "",
    date: new Date().toISOString().slice(0, 10),
    pricePerShare: "",
    toResidentStatus: "resident",
    toPan: "",
  });
  const [saving, setSaving] = useState(false);
  const fromId = f.fromInstrumentId || holdings[0]?.id || "";
  const from = holdings.find((h) => h.id === fromId);
  const qty = Number(f.quantity) || 0;
  const consideration = qty * (Number(f.pricePerShare) || 0);
  const fromResidency = from ? stakeholders.find((s) => s.name === from.holder)?.residentStatus ?? "unknown" : "unknown";
  const crossBorder = fromResidency !== "unknown" && (fromResidency === "non_resident") !== (f.toResidentStatus === "non_resident");

  const save = async (): Promise<Refusal | void> => {
    setSaving(true);
    try {
      const res = await postOnce(`/api/startups/${startup.slug}/transfers`, { ...f, fromInstrumentId: fromId, quantity: qty, pricePerShare: Number(f.pricePerShare) || 0 });
      if (!res.ok) return (await res.json().catch(() => ({}))) as Refusal;
      await onSaved();
      onOpenChange(false);
      toast.success("Transfer recorded. Registers and filings updated.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Record a share transfer" description="Moves shares on the cap table and writes the entry into the registers.">
      {holdings.length === 0 ? (
        <p className="text-[13px] text-fg-secondary">There are no equity or CCPS holdings to transfer yet.</p>
      ) : (
        <CheckedForm onSend={save} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="From" name="fromInstrumentId">
              <Select value={fromId} onChange={(e) => setF({ ...f, fromInstrumentId: e.target.value })}>
                {holdings.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.holder} · {h.series} · {fmtNum(h.shares)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="To (transferee)" name="toHolder">
            <Input list="transferee-names" value={f.toHolder} onChange={(e) => setF({ ...f, toHolder: e.target.value })} required />
            <datalist id="transferee-names">
              {stakeholders.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </Field>
          <Field label="Transferee role" name="toHolderType">
            <Select value={f.toHolderType} onChange={(e) => setF({ ...f, toHolderType: e.target.value })}>
              <option value="investor">Investor</option>
              <option value="founder">Founder</option>
              <option value="employee">Employee</option>
              <option value="advisor">Advisor</option>
            </Select>
          </Field>
          <Field label="Shares" name="quantity" hint={from ? `Up to ${fmtNum(from.shares)}` : undefined}>
            <Input inputMode="numeric" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value.replace(/[^\d]/g, "") })} required />
          </Field>
          <Field label="Price per share (₹)" name="pricePerShare">
            <Input inputMode="decimal" value={f.pricePerShare} onChange={(e) => setF({ ...f, pricePerShare: e.target.value })} />
          </Field>
          <Field label="Date of transfer" name="date">
            <Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
          </Field>
          <Field label="Transferee residency" name="toResidentStatus">
            <Select value={f.toResidentStatus} onChange={(e) => setF({ ...f, toResidentStatus: e.target.value })}>
              <option value="resident">Resident in India</option>
              <option value="non_resident">Person resident outside India</option>
            </Select>
          </Field>
          <Field label="Transferee PAN (optional)" name="toPan">
            <Input value={f.toPan} onChange={(e) => setF({ ...f, toPan: e.target.value.toUpperCase() })} maxLength={10} />
          </Field>
          <div className="sm:col-span-2 rounded-xl bg-surface-subtle border border-line px-4 py-3 text-xs text-fg-secondary space-y-1">
            <p>
              Consideration {fmtInr(consideration)} · stamp duty on the SH-4 at 0.015%: <span className="font-num text-fg">{fmtInr(Math.ceil(consideration * STAMP_DUTY_RATE))}</span>
            </p>
            {crossBorder && <p className="text-chart-4 dark:text-chart-4">Resident ↔ non-resident transfer: an FC-TRS pack (due within 60 days) will appear in Filings.</p>}
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Recording…" : "Record transfer"}
            </Button>
          </div>
        </CheckedForm>
      )}
    </Modal>
  );
}
