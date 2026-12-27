"use client";

import { CheckedForm } from "@/components/ui/checked-form";
import type { Refusal } from "@/components/ui/field-errors";
import { postOnce } from "@/lib/client/post-once";
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Info, Plus, Trash2 } from "lucide-react";
import type { CapEvent, CapitalEntryKind, CapitalOverview, CheckTone } from "@/lib/capital/capital";
import type { GrantVesting } from "@/lib/capital/vesting";
import { capTableAsOf, capTableVersions } from "@/lib/capital/history";
import { STAMP_DUTY_ISSUE_RATE, STAMP_DUTY_TRANSFER_RATE } from "@/lib/capital/capital";
import { fmtInr, fmtInr2, fmtInrCompact, fmtNum, KIND_LABEL, fmtDay } from "@/lib/format";
import { Badge, Button, Card, Field, Input, Modal, Select, cn } from "@/components/ui/primitives";
import type { BooksDoor } from "@/lib/books/door";
import { BooksCard } from "./books-card";
import { useMoney } from "@/jurisdictions/react";

interface Props {
  startup: { slug: string; name: string; faceValueInr: number; authorisedShares: number };
  overview: CapitalOverview;
  vesting: GrantVesting[];
  history: CapEvent[];
  holders: string[];
  series: string[];
  canWrite: boolean;
  /** Books here: "add" = switched on and this person can add them, "linked" = already there, null = off. */
  startBooks: BooksDoor | null;
}

const TONE_BADGE: Record<CheckTone, "emerald" | "amber" | "rose" | "neutral"> = { ok: "emerald", due: "amber", late: "rose", info: "neutral" };

const FORM_TITLE: Record<CapitalEntryKind, { title: string; description: string }> = {
  receipt: {
    title: "Record money received",
    description: "Application money that came in against an allotment. We check it was allotted within 60 days.",
  },
  valuation: {
    title: "Add a valuation report",
    description: "The fair market value per share from a merchant banker or registered valuer. Used for issue pricing, FEMA and ESOP tax.",
  },
  exercise: {
    title: "Record an ESOP exercise",
    description: "What the employee paid and the FMV on the exercise date. We work out the perquisite and the allotment paperwork.",
  },
  dividend: {
    title: "Record a dividend",
    description: "Declared by the board (interim) or at the AGM (final). We track the 30-day payment deadline.",
  },
  vesting: {
    title: "Set the vesting schedule",
    description: "When vesting starts, how long it runs and the cliff. Indian rules need at least one year before the first options vest.",
  },
};

const FREQ_LABEL: Record<number, string> = { 1: "monthly", 3: "quarterly", 12: "yearly" };
const scheduleLabel = (g: GrantVesting) =>
  `${g.schedule.totalMonths % 12 === 0 ? `${g.schedule.totalMonths / 12} yr` : `${g.schedule.totalMonths} mo`}, ${g.schedule.cliffMonths} mo cliff, ${FREQ_LABEL[g.schedule.frequencyMonths]}`;

const today = () => new Date().toISOString().slice(0, 10);

export function CapitalDesk({ startup, overview, vesting, history, holders, series, canWrite, startBooks }: Props) {
  const { money: fmtInr, money2: fmtInr2, compact: fmtInrCompact, number: fmtNum } = useMoney();
  const router = useRouter();
  const [form, setForm] = useState<CapitalEntryKind | null>(null);
  const [prefill, setPrefill] = useState<Record<string, string>>({});
  const { capital, rounds, issues, transfers, valuation, exercises, dividends, attention } = overview;

  const open = (kind: CapitalEntryKind, values: Record<string, string> = {}) => {
    setPrefill(values);
    setForm(kind);
  };

  const archive = async (id: string) => {
    const res = await fetch(`/api/startups/${startup.slug}/capital?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Could not remove that record.");
      return;
    }
    toast.success("Removed. It stays in the audit trail.");
    router.refresh();
  };

  return (
    <div className="page space-y-8">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2 max-w-2xl">
          <p className="eyebrow">Capital · {startup.name}</p>
          <h1 className="page-title text-fg">Money raised and share capital</h1>
          <p className="text-[15px] text-fg-secondary">
            The company-secretary side of money: what each round raised, what it bought, the stamp duty and filings it triggers,
            and the valuations behind the price. Sales, bills and the bank are in Books.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Link href={`/startups/${startup.slug}?tab=round`} className="btn btn-secondary">
            Model the next round
          </Link>
          {canWrite && (
            <Button onClick={() => open("receipt")}>
              <Plus className="h-4 w-4" />
              Record money received
            </Button>
          )}
        </div>
      </header>

      {/* Headline numbers */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <Stat label="Raised to date" value={fmtInrCompact(capital.totalRaisedInr)}>
          {rounds.length} round{rounds.length === 1 ? "" : "s"}
          {capital.convertiblePrincipalInr > 0 && <> · {fmtInrCompact(capital.convertiblePrincipalInr)} in notes still to convert</>}
        </Stat>
        <Stat label="Paid-up share capital" value={fmtInrCompact(capital.paidUpCapitalInr)}>
          of {fmtInrCompact(capital.authorisedCapitalInr)} authorised ·{" "}
          <span className={cn(capital.headroomPct < 10 ? "font-semibold text-due" : "")}>{capital.headroomPct}% headroom</span>
        </Stat>
        <Stat label="Securities premium" value={fmtInrCompact(capital.securitiesPremiumInr)}>
          Money paid above the {fmtInr(startup.faceValueInr)} face value
        </Stat>
        <Stat label="Stamp duty on issues and transfers" value={fmtInr(overview.stampDutyTotalInr)}>
          {(STAMP_DUTY_ISSUE_RATE * 100).toFixed(3)}% on issue · {(STAMP_DUTY_TRANSFER_RATE * 100).toFixed(3)}% on transfer
        </Stat>
      </div>

      {/* What needs doing */}
      <Card className="p-5 sm:p-6">
        <h2 className="section-title text-fg">Needs your attention</h2>
        {attention.length === 0 ? (
          <p className="mt-3 flex items-center gap-2 text-[14px] text-pos">
            <CheckCircle2 className="h-4 w-4" />
            Nothing pending on the capital side.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {attention.slice(0, 8).map((a, i) => (
              <li key={i} className="flex items-start gap-2.5 text-[14px] text-fg-secondary">
                {a.tone === "info" ? (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" />
                ) : (
                  <AlertTriangle className={cn("mt-0.5 h-4 w-4 shrink-0", a.tone === "late" ? "text-late" : "text-due")} />
                )}
                <span>{a.label}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Rounds */}
      <Section
        title="Funding rounds"
        hint="Investor money by round, and how much has actually arrived in the bank."
        action={canWrite ? <Button variant="secondary" size="sm" onClick={() => open("receipt")}><Plus className="h-3.5 w-3.5" />Money received</Button> : null}
      >
        {rounds.length === 0 ? (
          <Empty>No investor money on the cap table yet. Add investors on the cap table, or model a round first.</Empty>
        ) : (
          <Table head={["Round", "Instrument", "Investors", "Raised", "Received", "Still to come"]}>
            {rounds.map((r) => (
              <tr key={r.series}>
                <Td strong>{r.series}{r.firstDate && <span className="block text-xs font-normal text-fg-muted">{fmtDay(r.firstDate)}</span>}</Td>
                <Td>{r.kinds.map((k) => KIND_LABEL[k] ?? k).join(", ")}</Td>
                <Td>{r.investors.length}</Td>
                <Td num>{fmtInr(r.raisedInr)}</Td>
                <Td num>{r.receivedInr > 0 ? fmtInr(r.receivedInr) : <span className="text-fg-muted">Not recorded</span>}</Td>
                <Td num>
                  {r.receivedInr === 0 ? (
                    <span className="text-fg-muted">—</span>
                  ) : r.pendingInr > 0 ? (
                    <span className="font-semibold text-due">{fmtInr(r.pendingInr)}</span>
                  ) : (
                    <span className="text-pos">Fully received</span>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      {/* Issues */}
      <Section
        title="Share issues"
        hint="Every allotment of equity and preference shares, its consideration, stamp duty and the forms it triggers (PAS-3, FC-GPR)."
        action={issues.length > 0 ? <Link href={`/capital/${startup.slug}/certificates`} className="btn btn-secondary btn-sm">Share certificates (SH-1)</Link> : null}
      >
        {issues.length === 0 ? (
          <Empty>No share allotments on the ledger yet.</Empty>
        ) : (
          <Table head={["Date", "Allottee", "Security", "Shares", "Price", "Consideration", "Stamp duty", "Checks", ""]}>
            {issues.map((iss) => (
              <tr key={iss.eventId}>
                <Td num>{fmtDay(iss.date)}</Td>
                <Td strong>
                  {iss.holder}
                  {iss.nonResident && <span className="block text-xs font-normal text-fg-muted">Non-resident</span>}
                </Td>
                <Td>{iss.series}</Td>
                <Td num>{fmtNum(iss.quantity)}</Td>
                <Td num>{iss.considerationInr > 0 ? fmtInr2(iss.pricePerUnit) : <span className="text-fg-muted">Not recorded</span>}</Td>
                <Td num>{iss.considerationInr > 0 ? fmtInr(iss.considerationInr) : <span className="text-fg-muted">—</span>}</Td>
                <Td num>{fmtInr(iss.stampDutyInr)}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    {iss.checks.length === 0 ? <span className="text-fg-muted text-xs">—</span> : iss.checks.map((c, i) => <Badge key={i} tone={TONE_BADGE[c.tone]}>{c.label}</Badge>)}
                  </div>
                </Td>
                <Td>
                  {canWrite && iss.receivedInr === 0 && iss.considerationInr > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => open("receipt", { holder: iss.holder, series: iss.series, amountInr: String(Math.round(iss.considerationInr)), eventId: iss.eventId, mode: iss.nonResident ? "foreign_remittance" : "bank" })}
                    >
                      Money in
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      {/* Valuations */}
      <Section
        title="Valuations (fair market value)"
        hint="Fair value reports for FEMA pricing, income tax (Rule 57) and ESOP perquisite tax. Issue price to non-residents can't be below fair value."
        action={canWrite ? <Button variant="secondary" size="sm" onClick={() => open("valuation")}><Plus className="h-3.5 w-3.5" />Add report</Button> : null}
      >
        {valuation.latest ? (
          <div className="grid gap-3 sm:grid-cols-3 mb-4">
            <Mini label="Latest FMV per share" value={fmtInr2(valuation.latest.data.fmvPerShareInr)} sub={`${fmtDay(valuation.latest.entryDate)} · ${valuation.latest.data.valuer}`} />
            <Mini
              label="Good for foreign issues until"
              value={valuation.validForIssueUntil ?? "—"}
              sub="FEMA: certificate under 90 days old"
              warn={Boolean(valuation.validForIssueUntil && valuation.validForIssueUntil < today())}
            />
            <Mini
              label="Good for ESOP exercises until"
              value={valuation.validForEsopUntil ?? "—"}
              sub="Report dated up to 180 days before exercise"
              warn={Boolean(valuation.validForEsopUntil && valuation.validForEsopUntil < today())}
            />
          </div>
        ) : (
          <Empty>No valuation report on file yet. Add the latest one so issue prices and ESOP tax can be checked.</Empty>
        )}
        {valuation.issueBelowFmv.length > 0 && (
          <p className="mb-3 flex items-start gap-2 rounded-xl border border-late/40 bg-late-soft px-3 py-2 text-[13px] text-late">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {valuation.issueBelowFmv.length} issue{valuation.issueBelowFmv.length === 1 ? "" : "s"} to non-residents below FMV. Talk to your CS before filing FC-GPR.
          </p>
        )}
      </Section>

      {/* ESOP exercises */}
      <Section
        title="ESOP exercises"
        hint="What employees paid to exercise, the taxable perquisite (FMV minus strike) your payroll must withhold TDS on, and the allotment."
        action={canWrite ? <Button variant="secondary" size="sm" onClick={() => open("exercise", valuation.latest ? { fmvInr: String(valuation.latest.data.fmvPerShareInr) } : {})}><Plus className="h-3.5 w-3.5" />Record exercise</Button> : null}
      >
        {exercises.length === 0 ? (
          <Empty>No exercises recorded.</Empty>
        ) : (
          <Table head={["Date", "Employee", "Options", "Strike", "FMV", "Paid", "Perquisite", "PAS-3 by", ""]}>
            {exercises.map((x) => (
              <tr key={x.id}>
                <Td num>{fmtDay(x.date)}</Td>
                <Td strong>{x.holder}<span className="block text-xs font-normal text-fg-muted">{x.series}</span></Td>
                <Td num>{fmtNum(x.options)}</Td>
                <Td num>{fmtInr2(x.strikeInr)}</Td>
                <Td num>{fmtInr2(x.fmvInr)}</Td>
                <Td num>
                  {fmtInr(x.paidInr)}
                  {x.paidInr + 1 < x.exercisePriceTotalInr && <span className="block text-xs text-due">{fmtInr(x.exercisePriceTotalInr - x.paidInr)} short</span>}
                </Td>
                <Td num>{fmtInr(x.perquisiteInr)}</Td>
                <Td num>{fmtDay(x.pas3Due)}</Td>
                <Td>{canWrite && <RemoveButton onClick={() => archive(x.id)} />}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      {/* Vesting */}
      <Section
        title="ESOP vesting"
        hint="Each option grant's schedule and what has vested today. Grants without a schedule use 4 years with a 1-year cliff from the grant date."
      >
        {vesting.length === 0 ? (
          <Empty>No option grants yet. Grant options from the cap table or when you add a hire.</Empty>
        ) : (
          <Table head={["Employee", "Granted", "Vested today", "Next vest", "Fully vested", "Schedule", ""]}>
            {vesting.map((g) => (
              <tr key={`${g.holder}|${g.series}`}>
                <Td strong>{g.holder}<span className="block text-xs font-normal text-fg-muted">{g.series}</span></Td>
                <Td num>{fmtNum(g.granted)}</Td>
                <Td num>
                  {fmtNum(g.vestedAsOf)} <span className="text-fg-muted">({g.pctVested}%)</span>
                  {Math.abs(g.drift) >= 1 && (
                    <span className="block text-xs text-due">Cap table shows {fmtNum(g.recordedVested)}</span>
                  )}
                </Td>
                <Td num>{g.nextVestDate ? <>{fmtDay(g.nextVestDate)}<span className="block text-xs text-fg-muted">+{fmtNum(g.nextVestUnits)}</span></> : <span className="text-pos">Done</span>}</Td>
                <Td num>{fmtDay(g.fullyVestedOn)}</Td>
                <Td>
                  {scheduleLabel(g)}
                  {!g.custom && <span className="block text-xs text-fg-muted">Standard</span>}
                  {g.warnings.map((w, i) => <span key={i} className="block text-xs text-due">{w}</span>)}
                </Td>
                <Td>
                  {canWrite && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        open("vesting", {
                          holder: g.holder,
                          series: g.series,
                          entryDate: g.schedule.startDate,
                          totalMonths: String(g.schedule.totalMonths),
                          cliffMonths: String(g.schedule.cliffMonths),
                          frequencyMonths: String(g.schedule.frequencyMonths),
                        })
                      }
                    >
                      Edit
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <HistorySection history={history} />

      {/* Transfers */}
      <Section title="Share transfers" hint="Secondary sales between shareholders (SH-4). Stamp duty is the seller's by default unless the parties agree otherwise.">
        {transfers.length === 0 ? (
          <Empty>No transfers yet. Record one from the Registers tab on the cap table.</Empty>
        ) : (
          <Table head={["Date", "From", "To", "Security", "Shares", "Price", "Consideration", "Stamp duty"]}>
            {transfers.map((t, i) => (
              <tr key={i}>
                <Td num>{fmtDay(t.date)}</Td>
                <Td>{t.from}</Td>
                <Td strong>{t.to}</Td>
                <Td>{t.series}</Td>
                <Td num>{fmtNum(t.quantity)}</Td>
                <Td num>{t.pricePerUnit > 0 ? fmtInr2(t.pricePerUnit) : "—"}</Td>
                <Td num>{t.considerationInr > 0 ? fmtInr(t.considerationInr) : "—"}</Td>
                <Td num>{fmtInr(t.stampDutyInr)}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      {/* Dividends */}
      <Section
        title="Dividends"
        hint="Pay within 30 days of declaring; anything unpaid moves to the Unpaid Dividend Account within the next 7 days."
        action={canWrite ? <Button variant="secondary" size="sm" onClick={() => open("dividend")}><Plus className="h-3.5 w-3.5" />Record dividend</Button> : null}
      >
        {dividends.length === 0 ? (
          <Empty>No dividends declared. Most startups don&apos;t pay one until they are profitable.</Empty>
        ) : (
          <Table head={["Declared", "Type", "Class", "Per share", "Total", "Pay by", "Status", ""]}>
            {dividends.map((d) => (
              <tr key={d.id}>
                <Td num>{fmtDay(d.declaredOn)}</Td>
                <Td>{d.kind === "interim" ? "Interim" : "Final"}</Td>
                <Td>{d.series}</Td>
                <Td num>{fmtInr2(d.perShareInr)}</Td>
                <Td num>{fmtInr(d.totalInr)}</Td>
                <Td num>{d.payBy}</Td>
                <Td><Badge tone={TONE_BADGE[d.tone]}>{d.paidOn ? `Paid ${fmtDay(d.paidOn)}` : d.tone === "late" ? "Overdue" : "To pay"}</Badge></Td>
                <Td>{canWrite && <RemoveButton onClick={() => archive(d.id)} />}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      {startBooks && <BooksCard door={startBooks} />}

      <p className="text-xs text-fg-muted">
        Due dates and duty are worked out from the Companies Act, FEMA rules and the Indian Stamp Act as drafts for your CS to confirm. State stamp rules can differ.
      </p>

      {form && (
        <EntryForm
          kind={form}
          slug={startup.slug}
          prefill={prefill}
          holders={holders}
          series={series}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function Stat({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-[13px] font-medium text-fg-muted">{label}</p>
      <p className="mt-1.5 font-num text-2xl font-semibold text-fg">{value}</p>
      <p className="mt-2 text-xs text-fg-muted">{children}</p>
    </Card>
  );
}

function Mini({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-surface-subtle px-4 py-3">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className={cn("mt-1 font-num text-lg font-semibold", warn ? "text-due" : "text-fg")}>{value}</p>
      <p className="mt-0.5 text-xs text-fg-muted">{warn ? "Expired: get a fresh report" : sub}</p>
    </div>
  );
}

function Section({ title, hint, action, children }: { title: string; hint: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="section-title text-fg">{title}</h2>
          <p className="mt-1 text-[13px] text-fg-muted max-w-2xl">{hint}</p>
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-5 text-[14px] text-fg-muted">{children}</p>;
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
      <table className="w-full min-w-[640px] text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-xs text-fg-muted">
            {head.map((h, i) => (
              <th key={i} className="py-2 pr-4 font-medium whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

function Td({ children, num, strong }: { children: ReactNode; num?: boolean; strong?: boolean }) {
  return <td className={cn("py-2.5 pr-4 align-top text-fg-secondary", num && "font-num whitespace-nowrap", strong && "font-medium text-fg")}>{children}</td>;
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Remove record" className="grid h-7 w-7 place-items-center rounded-full text-fg-muted hover:bg-surface-subtle hover:text-late">
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
}

function EntryForm({
  kind,
  slug,
  prefill,
  holders,
  series,
  onClose,
  onSaved,
}: {
  kind: CapitalEntryKind;
  slug: string;
  prefill: Record<string, string>;
  holders: string[];
  series: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [v, setV] = useState<Record<string, string>>({ entryDate: today(), ...prefill });
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const meta = FORM_TITLE[kind];

  const submit = async (): Promise<Refusal | void> => {
    const n = (k: string) => Number(v[k] ?? 0);
    const data: Record<string, unknown> =
      kind === "receipt"
        ? { holder: v.holder, series: v.series, amountInr: n("amountInr"), mode: v.mode ?? "bank", reference: v.reference || undefined, eventId: v.eventId || null }
        : kind === "valuation"
          ? { fmvPerShareInr: n("fmvPerShareInr"), method: v.method ?? "dcf", valuer: v.valuer, valuerType: v.valuerType ?? "merchant_banker", purpose: v.purpose ?? "share_issue", reportRef: v.reportRef || undefined }
          : kind === "exercise"
            ? { holder: v.holder, series: v.series, options: n("options"), strikeInr: n("strikeInr"), fmvInr: n("fmvInr"), paidInr: v.paidInr ? n("paidInr") : n("options") * n("strikeInr") }
            : kind === "vesting"
              ? { holder: v.holder, series: v.series, totalMonths: n("totalMonths"), cliffMonths: n("cliffMonths"), frequencyMonths: Number(v.frequencyMonths ?? 1) }
              : { series: v.series, perShareInr: n("perShareInr"), sharesEligible: n("sharesEligible"), kind: v.divKind ?? "final", paidOn: v.paidOn || null };
    setSaving(true);
    try {
      const res = await postOnce(`/api/startups/${slug}/capital`, { kind, entryDate: v.entryDate, data });
      if (!res.ok) return (await res.json().catch(() => ({}))) as Refusal;
      toast.success("Saved");
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const holderField = (label: string) => (
    <Field label={label} name="holder">
      <Input list="capital-holders" required value={v.holder ?? ""} onChange={set("holder")} />
      <datalist id="capital-holders">{holders.map((h) => <option key={h} value={h} />)}</datalist>
    </Field>
  );
  const seriesField = (label: string) => (
    <Field label={label} name="series">
      <Input list="capital-series" required value={v.series ?? ""} onChange={set("series")} />
      <datalist id="capital-series">{series.map((s) => <option key={s} value={s} />)}</datalist>
    </Field>
  );

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={meta.title} description={meta.description}>
      <CheckedForm onSend={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={kind === "receipt" ? "Date received" : kind === "valuation" ? "Report date" : kind === "exercise" ? "Exercise date" : kind === "vesting" ? "Vesting starts" : "Declared on"} name="entryDate">
          <Input type="date" required value={v.entryDate} onChange={set("entryDate")} />
        </Field>
        {kind === "receipt" && (
          <>
            {holderField("From (investor)")}
            {seriesField("Round")}
            <Field label="Amount (₹)" name="amountInr"><Input type="number" min="1" step="any" required value={v.amountInr ?? ""} onChange={set("amountInr")} /></Field>
            <Field label="How it came in" name="mode">
              <Select value={v.mode ?? "bank"} onChange={set("mode")}>
                <option value="bank">Indian bank transfer</option>
                <option value="foreign_remittance">Foreign inward remittance (FIRC)</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Reference (UTR / FIRC no.)" name="reference" hint="Optional"><Input value={v.reference ?? ""} onChange={set("reference")} /></Field>
          </>
        )}
        {kind === "valuation" && (
          <>
            <Field label="FMV per share (₹)" name="fmvPerShareInr"><Input type="number" min="0.01" step="any" required value={v.fmvPerShareInr ?? ""} onChange={set("fmvPerShareInr")} /></Field>
            <Field label="Valuer" name="valuer"><Input required value={v.valuer ?? ""} onChange={set("valuer")} placeholder="Firm or person who signed" /></Field>
            <Field label="Valuer type" name="valuerType">
              <Select value={v.valuerType ?? "merchant_banker"} onChange={set("valuerType")}>
                <option value="merchant_banker">SEBI merchant banker</option>
                <option value="registered_valuer">IBBI registered valuer</option>
                <option value="chartered_accountant">Chartered accountant</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Method" name="method">
              <Select value={v.method ?? "dcf"} onChange={set("method")}>
                <option value="dcf">Discounted cash flow</option>
                <option value="nav">Net asset value</option>
                <option value="comparable">Comparable companies</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Purpose" name="purpose">
              <Select value={v.purpose ?? "share_issue"} onChange={set("purpose")}>
                <option value="share_issue">Share issue (income tax, Rule 57)</option>
                <option value="fema">Foreign investment (FEMA)</option>
                <option value="esop">ESOP perquisite</option>
                <option value="other">Other</option>
              </Select>
            </Field>
          </>
        )}
        {kind === "exercise" && (
          <>
            {holderField("Employee")}
            {seriesField("ESOP plan")}
            <Field label="Options exercised" name="options"><Input type="number" min="1" step="1" required value={v.options ?? ""} onChange={set("options")} /></Field>
            <Field label="Strike price (₹)" name="strikeInr"><Input type="number" min="0" step="any" required value={v.strikeInr ?? ""} onChange={set("strikeInr")} /></Field>
            <Field label="FMV on exercise date (₹)" name="fmvInr"><Input type="number" min="0" step="any" required value={v.fmvInr ?? ""} onChange={set("fmvInr")} /></Field>
            <Field label="Amount paid (₹)" name="paidInr" hint="Leave blank if paid in full"><Input type="number" min="0" step="any" value={v.paidInr ?? ""} onChange={set("paidInr")} /></Field>
          </>
        )}
        {kind === "dividend" && (
          <>
            {seriesField("Share class")}
            <Field label="Dividend per share (₹)" name="perShareInr"><Input type="number" min="0.01" step="any" required value={v.perShareInr ?? ""} onChange={set("perShareInr")} /></Field>
            <Field label="Shares eligible" name="sharesEligible"><Input type="number" min="0" step="1" required value={v.sharesEligible ?? ""} onChange={set("sharesEligible")} /></Field>
            <Field label="Type" name="kind">
              <Select value={v.divKind ?? "final"} onChange={set("divKind")}>
                <option value="final">Final (AGM)</option>
                <option value="interim">Interim (board)</option>
              </Select>
            </Field>
            <Field label="Paid on" name="paidOn" hint="Leave blank until paid"><Input type="date" value={v.paidOn ?? ""} onChange={set("paidOn")} /></Field>
          </>
        )}
        {kind === "vesting" && (
          <>
            {holderField("Employee")}
            {seriesField("ESOP plan")}
            <Field label="Vests over (months)" name="totalMonths"><Input type="number" min="1" max="240" step="1" required value={v.totalMonths ?? "48"} onChange={set("totalMonths")} /></Field>
            <Field label="Cliff (months)" name="cliffMonths" hint="At least 12 under Indian rules"><Input type="number" min="0" max="120" step="1" required value={v.cliffMonths ?? "12"} onChange={set("cliffMonths")} /></Field>
            <Field label="Vests every" name="frequencyMonths">
              <Select value={v.frequencyMonths ?? "1"} onChange={set("frequencyMonths")}>
                <option value="1">Month</option>
                <option value="3">Quarter</option>
                <option value="12">Year</option>
              </Select>
            </Field>
          </>
        )}
        <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </div>
      </CheckedForm>
    </Modal>
  );
}


function HistorySection({ history }: { history: CapEvent[] }) {
  const { number: fmtNum } = useMoney();
  const versions = useMemo(() => capTableVersions(history), [history]);
  const [date, setDate] = useState(versions[0] ?? today());
  const snap = useMemo(() => capTableAsOf(history, date), [history, date]);
  return (
    <Section title="Cap table on any date" hint="Replayed from the share ledger, so you can see exactly who owned what on a board meeting, filing or diligence date.">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-[11rem]" />
        </Field>
        {versions.length > 0 && (
          <Field label="Or jump to a change">
            <Select value={versions.includes(date) ? date : ""} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-[11rem]">
              <option value="">Pick a date</option>
              {versions.slice(0, 60).map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          </Field>
        )}
        <p className="pb-2 text-xs text-fg-muted">
          {fmtNum(snap.totalShares)} shares · {snap.holdings.length} holdings
          {snap.optionsOutstanding > 0 && <> · {fmtNum(snap.optionsOutstanding)} options granted</>}
        </p>
      </div>
      {snap.holdings.length === 0 ? (
        <Empty>No shares had been issued by this date.</Empty>
      ) : (
        <Table head={["Holder", "Security", "Shares", "Ownership"]}>
          {snap.holdings.map((h) => (
            <tr key={`${h.holder}|${h.series}`}>
              <Td strong>{h.holder}</Td>
              <Td>{h.series}</Td>
              <Td num>{fmtNum(h.units)}</Td>
              <Td num>{h.pct.toFixed(2)}%</Td>
            </tr>
          ))}
        </Table>
      )}
    </Section>
  );
}
