"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlarmClock,
  ArrowLeftRight,
  BadgePercent,
  Banknote,
  Copy,
  DoorOpen,
  FileClock,
  GitFork,
  PieChart,
  Scale,
  ShieldHalf,
  Sprout,
  Timer,
  TrendingDown,
  Vote,
} from "lucide-react";
import type { Instrument } from "@/lib/domain/types";
import type { StartupRow } from "@/lib/queries";
import type { CapitalEntry } from "@/lib/capital/capital";
import { valuationAlerts } from "@/lib/capital/valuation-alerts";
import { ANTI_DILUTION_LABEL, antiDilution, type AntiDilutionMethod } from "@/lib/domain/antidilution";
import { pendingConversions } from "@/lib/domain/conversions";
import { applyCorporateAction, type CorporateAction } from "@/lib/domain/corporate-actions";
import { exerciseTax } from "@/lib/domain/esop-tax";
import { LEAVER_LABEL, leaverOutcome, type LeaverType } from "@/lib/domain/leaver";
import { poolHealth, poolTopUp } from "@/lib/domain/pool";
import { proRataRights, rightsEntitlement, rightsOfferLetter } from "@/lib/domain/prorata";
import { DEFAULT_TERMS, reviewTransfer } from "@/lib/domain/transfer-rights";
import { blackScholesCall, esopExpenseSchedule, tranchesFor } from "@/lib/domain/indas102";
import { liquidityProgramme } from "@/lib/domain/buyback";
import { classReport, sweatAnnualLimitInr, type ClassTerms } from "@/lib/domain/share-classes";
import { BASIS_LABEL, ownershipOnBasis, type OwnershipBasis } from "@/lib/domain/basis";
import { vestingWithTerms, type Milestone } from "@/lib/capital/vesting";
import { fmtInr, fmtInr2, fmtNum, fmtPct, HOLDER_TYPE_LABEL } from "@/lib/format";
import { Badge, Card, cn, Field, Input, NoticeBanner, Select } from "@/components/ui/primitives";
import { useMoney } from "@/jurisdictions/react";

/**
 * Equity tools: calculators for the equity and ESOP work a CS or founder does between rounds.
 * Everything runs in the browser on the company's current cap table; nothing here changes holdings.
 * Loaded on demand (next/dynamic) so none of it lands in the Worker bundle.
 */

type ToolId =
  | "alerts"
  | "basis"
  | "pool"
  | "conversions"
  | "antidilution"
  | "exercise"
  | "leaver"
  | "corporate"
  | "prorata"
  | "transfer"
  | "expense"
  | "liquidity"
  | "vesting"
  | "classes";

const TOOLS: { id: ToolId; label: string; icon: typeof PieChart }[] = [
  { id: "alerts", label: "Valuation expiry", icon: AlarmClock },
  { id: "basis", label: "Ownership basis", icon: PieChart },
  { id: "pool", label: "ESOP pool", icon: Sprout },
  { id: "conversions", label: "Pending conversions", icon: FileClock },
  { id: "antidilution", label: "Anti-dilution", icon: ShieldHalf },
  { id: "exercise", label: "Exercise and tax", icon: Banknote },
  { id: "vesting", label: "Vesting terms", icon: Timer },
  { id: "leaver", label: "Leavers", icon: DoorOpen },
  { id: "corporate", label: "Split and bonus", icon: GitFork },
  { id: "classes", label: "Voting, partly-paid, sweat", icon: Vote },
  { id: "prorata", label: "Pro-rata and rights", icon: BadgePercent },
  { id: "transfer", label: "Secondary transfer", icon: ArrowLeftRight },
  { id: "expense", label: "ESOP cost (Ind AS 102)", icon: Scale },
  { id: "liquidity", label: "Liquidity and buyback", icon: TrendingDown },
];

const today = () => new Date().toISOString().slice(0, 10);
const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

function NumField({ label, value, onChange, hint, step = 1, min = 0 }: { label: string; value: number; onChange: (n: number) => void; hint?: string; step?: number; min?: number }) {
  return (
    <Field label={label} hint={hint}>
      <Input type="number" inputMode="decimal" min={min} step={step} value={Number.isFinite(value) ? value : 0} onChange={(e) => onChange(num(e.target.value))} />
    </Field>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "late" | "due" | "pos" }) {
  return (
    <div className="rounded-xl border border-line bg-surface-subtle/60 p-4 min-w-0">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className={cn("mt-1 font-num text-lg font-semibold text-fg break-words", tone === "late" && "text-late", tone === "due" && "text-due", tone === "pos" && "text-pos")}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-fg-muted">{sub}</p>}
    </div>
  );
}

function Table({ head, rows, align }: { head: string[]; rows: ReactNode[][]; align?: ("l" | "r")[] }) {
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-fg-muted border-b border-line">
            {head.map((h, k) => (
              <th key={h} className={cn("px-2 py-2 font-medium whitespace-nowrap", (align?.[k] ?? (k === 0 ? "l" : "r")) === "r" ? "text-right" : "text-left")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line/60 last:border-0">
              {r.map((c, k) => (
                <td key={k} className={cn("px-2 py-2 align-top", (align?.[k] ?? (k === 0 ? "l" : "r")) === "r" ? "text-right font-num whitespace-nowrap" : "text-left")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Checks({ items }: { items: { label: string; ok?: boolean; tone?: string }[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((c, k) => {
        const tone = c.tone ?? (c.ok ? "ok" : "late");
        return (
          <li key={k} className="flex items-start gap-2 text-sm">
            <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", tone === "ok" && "bg-pos", tone === "due" && "bg-due", tone === "late" && "bg-late", tone === "info" && "bg-fg-muted")} />
            <span className="text-fg-secondary">{c.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Section({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <Card className="p-5 sm:p-6 space-y-5 min-w-0">
      <div>
        <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg">{title}</h2>
        <p className="text-sm text-fg-muted mt-1 max-w-3xl">{intro}</p>
      </div>
      {children}
    </Card>
  );
}

/** Runs a calculation and turns a thrown RangeError into a message. Cheap enough to run on every render. */
function safe<T>(fn: () => T): { value: T | null; error: string | null } {
  try {
    return { value: fn(), error: null };
  } catch (e) {
    return { value: null, error: e instanceof Error ? e.message : "Check the inputs" };
  }
}

function ErrorNote({ error }: { error: string | null }) {
  return error ? (
    <NoticeBanner tone="rose" title="Check the inputs">
      {error}
    </NoticeBanner>
  ) : null;
}

/** Posts an equity action (leaver, pool top-up) and reports the result in plain words. */
function useApply(slug: string, onDone?: () => void) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (body: Record<string, unknown>, success: (r: Record<string, unknown>) => string) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/startups/${slug}/equity`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; result?: Record<string, unknown> };
      if (!res.ok) setMsg({ ok: false, text: res.status === 403 ? "Your role can view the cap table but not change it." : (j.error ?? "That didn't work. Try again.") });
      else {
        setMsg({ ok: true, text: success(j.result ?? {}) });
        onDone?.();
      }
    } catch {
      setMsg({ ok: false, text: "Network problem. Try again." });
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, run };
}

function ApplyNote({ msg }: { msg: { ok: boolean; text: string } | null }) {
  return msg ? <p className={cn("text-sm", msg.ok ? "text-pos" : "text-late")}>{msg.text}</p> : null;
}

/* ---------------------------------------------------------------- tools */

function AlertsTool({ slug }: { slug: string }) {
  const [entries, setEntries] = useState<CapitalEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/startups/${slug}/capital`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { entries: CapitalEntry[] }) => live && setEntries(j.entries))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [slug]);
  const alerts = entries ? valuationAlerts(entries, today()) : [];
  return (
    <Section
      title="Valuation expiry"
      intro="Allotting on a stale valuation is a common and costly mistake. A foreign share issue needs a fair-value report under 90 days old; an ESOP exercise needs a merchant banker report under 180 days old."
    >
      {failed && <NoticeBanner tone="amber" title="Could not load valuation reports">Reload the page to try again.</NoticeBanner>}
      {!entries && !failed && <p className="text-sm text-fg-muted">Loading reports…</p>}
      {entries && (
        <div className="grid gap-3 sm:grid-cols-3">
          {alerts.map((a) => (
            <div key={a.kind} className="rounded-xl border border-line p-4 space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-fg">{a.label}</p>
                <Badge tone={a.status === "ok" ? "emerald" : a.status === "expiring" ? "amber" : a.status === "expired" ? "rose" : "neutral"}>
                  {a.status === "ok" ? "Valid" : a.status === "expiring" ? `${a.daysLeft} days left` : a.status === "expired" ? "Expired" : "None on file"}
                </Badge>
              </div>
              <p className="text-xs text-fg-muted">{a.message}</p>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-fg-muted">
        Add or update valuation reports on the <a className="underline" href={`/capital/${slug}`}>Capital</a> page.
      </p>
    </Section>
  );
}

function BasisTool({ instruments }: { instruments: Instrument[] }) {
  const { number: fmtNum } = useMoney();
  const [basis, setBasis] = useState<OwnershipBasis>("fully_diluted");
  const r = useMemo(() => ownershipOnBasis(instruments, basis), [instruments, basis]);
  return (
    <Section
      title="Ownership basis"
      intro="Issued counts shares on the register (CCPS as converted), which is what voting and MGT-7 follow. Outstanding adds options already granted. Fully diluted adds the unallocated pool too, which is what investors price on. SAFEs and CCDs are left out until they convert."
    >
      <div className="inline-flex flex-wrap rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-1 border border-line">
        {(Object.keys(BASIS_LABEL) as OwnershipBasis[]).map((b) => (
          <button key={b} type="button" onClick={() => setBasis(b)} className={cn("rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer", basis === b ? "bg-surface text-fg shadow-2xs" : "text-fg-muted")}>
            {BASIS_LABEL[b]}
          </button>
        ))}
      </div>
      <Table
        head={["Holder", "Type", "Shares", "%"]}
        align={["l", "l", "r", "r"]}
        rows={[
          ...r.rows.map((x) => [x.holder, HOLDER_TYPE_LABEL[x.holderType] ?? x.holderType, fmtNum(x.shares), fmtPct(x.pct)]),
          [<strong key="t">Total</strong>, "", <strong key="s">{fmtNum(r.total)}</strong>, "100.00%"],
        ]}
      />
    </Section>
  );
}

function PoolTool({ instruments, slug, onRefresh }: { instruments: Instrument[]; slug: string; onRefresh?: () => void }) {
  const { number: fmtNum } = useMoney();
  const apply = useApply(slug, onRefresh);
  const [planned, setPlanned] = useState(0);
  const [rate, setRate] = useState(0);
  const [target, setTarget] = useState(10);
  const h = useMemo(() => poolHealth(instruments, { plannedGrants: planned, monthlyGrantRate: rate }), [instruments, planned, rate]);
  const t = safe(() => poolTopUp(instruments, target));
  return (
    <Section title="ESOP pool headroom and top-up" intro="See how much of the pool is left, when it runs out at your hiring pace, and how many options a top-up needs. A bigger pool needs a special resolution of members and enough authorised capital.">
      <div className="grid gap-4 sm:grid-cols-3">
        <NumField label="Options you plan to grant" value={planned} onChange={setPlanned} />
        <NumField label="Options granted per month (pace)" value={rate} onChange={setRate} />
        <NumField label="Target unallocated pool (% of fully diluted)" value={target} onChange={setTarget} step={0.5} />
      </div>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Stat label="Total pool" value={fmtNum(h.totalPool)} sub={`${fmtPct(h.poolPctFd, 1)} of fully diluted`} />
        <Stat label="Granted" value={fmtNum(h.granted)} sub={`${fmtPct(h.usedPct, 1)} of the pool`} />
        <Stat label="Left to grant" value={fmtNum(h.unallocated)} sub={h.monthsLeft !== null ? `about ${h.monthsLeft} months at this pace` : `${fmtPct(h.unallocatedPctFd, 1)} of fully diluted`} tone={h.level === "out" ? "late" : h.level === "low" ? "due" : "pos"} />
        <Stat label={`Top-up to reach ${target}%`} value={t.value ? fmtNum(t.value.topUp) : "—"} sub={t.value ? `new fully diluted ${fmtNum(t.value.fdAfter)}` : undefined} />
      </div>
      {h.messages.length > 0 && <Checks items={h.messages.map((m) => ({ label: m, tone: h.level === "out" ? "late" : "due" }))} />}
      <ErrorNote error={t.error} />
      {t.value && t.value.topUp > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={apply.busy}
            onClick={() => apply.run({ action: "pool_topup", targetPct: target }, (r) => `Added ${fmtNum(Number(r.added ?? 0))} options to the pool. The ESOP register is updated.`)}
          >
            Add {fmtNum(t.value.topUp)} options to the pool
          </button>
          <span className="text-xs text-fg-muted">Only after members pass the special resolution.</span>
        </div>
      )}
      <ApplyNote msg={apply.msg} />
    </Section>
  );
}

function ConversionsTool({ instruments, startup }: { instruments: Instrument[]; startup: StartupRow }) {
  const { money: fmtInr, money2: fmtInr2, number: fmtNum } = useMoney();
  const [pre, setPre] = useState(Math.max(10, Math.round((startup.latestValuationInr || 300_000_000) / 1e7)));
  const [inv, setInv] = useState(Math.max(2, Math.round(pre * 0.2)));
  const [pool, setPool] = useState(0);
  const r = safe(() => pendingConversions(instruments, { preMoneyInr: pre * 1e7, investmentInr: inv * 1e7, targetPoolPct: pool }));
  return (
    <Section title="Pending conversions" intro="Every SAFE, CCD and CCPS converting into your next priced round, so you can see the dilution from notes before you sign a term sheet. Uses the same maths as the Round Modeler.">
      <div className="grid gap-4 sm:grid-cols-3">
        <NumField label="Next round pre-money (₹ crore)" value={pre} onChange={setPre} step={0.5} />
        <NumField label="New money (₹ crore)" value={inv} onChange={setInv} step={0.5} />
        <NumField label="Target pool after round (%)" value={pool} onChange={setPool} step={0.5} />
      </div>
      <ErrorNote error={r.error} />
      {r.value && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Stat label="Round price per share" value={fmtInr2(r.value.roundPriceInr)} />
            <Stat label="Shares from notes" value={fmtNum(r.value.noteShares)} sub={`${fmtPct(r.value.notePctPost)} after the round`} tone={r.value.notePctPost > 10 ? "due" : undefined} />
            <Stat label="Shares from CCPS" value={fmtNum(r.value.ccpsShares)} />
            <Stat label="Fully diluted after" value={fmtNum(r.value.postFd)} />
          </div>
          <Table
            head={["Holder", "Instrument", "Converting", "Price", "How priced", "Shares", "% after"]}
            align={["l", "l", "r", "r", "l", "r", "r"]}
            rows={r.value.rows.map((x) => [
              x.holder,
              `${x.series} (${x.kind === "isafe" ? "iSAFE" : x.kind.toUpperCase()})`,
              <span key="a">
                {fmtInr(x.amountConvertingInr)}
                {x.interestInr > 0 && <span className="block text-xs text-fg-muted">incl. {fmtInr(x.interestInr)} interest</span>}
              </span>,
              x.conversionPriceInr !== null ? fmtInr2(x.conversionPriceInr) : "—",
              <span key="b">
                {x.basis}
                {x.capBitesAbovePreMoneyInr && <span className="block text-xs text-fg-muted">cap sets the price above about {fmtInr(x.capBitesAbovePreMoneyInr)} pre-money</span>}
              </span>,
              fmtNum(x.shares),
              fmtPct(x.pctPost),
            ])}
          />
          {r.value.warnings.length > 0 && <Checks items={r.value.warnings.map((w) => ({ label: w, tone: "info" }))} />}
        </>
      )}
    </Section>
  );
}

function AntiDilutionTool({ instruments }: { instruments: Instrument[] }) {
  const { money2: fmtInr2, number: fmtNum } = useMoney();
  const series = [...new Set(instruments.filter((i) => i.kind === "ccps").map((i) => i.series))];
  const [method, setMethod] = useState<AntiDilutionMethod>("broad_weighted");
  const [newPrice, setNewPrice] = useState(50);
  const [newShares, setNewShares] = useState(100_000);
  const [only, setOnly] = useState("");
  const r = safe(
    () => antiDilution(instruments, { method, newPriceInr: newPrice, newSharesIssued: newShares, protectedSeries: only ? [only] : [] }),
  );
  return (
    <Section title="Anti-dilution in a down round" intro="Model how CCPS holders are protected if the next round is priced below what they paid. Weighted average: CP2 = CP1 × (A + B) ÷ (A + C). Full ratchet resets to the new price.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Protection">
          <Select value={method} onChange={(e) => setMethod(e.target.value as AntiDilutionMethod)}>
            {(Object.keys(ANTI_DILUTION_LABEL) as AntiDilutionMethod[]).map((m) => (
              <option key={m} value={m}>
                {ANTI_DILUTION_LABEL[m]}
              </option>
            ))}
          </Select>
        </Field>
        <NumField label="New round price per share (₹)" value={newPrice} onChange={setNewPrice} step={0.01} />
        <NumField label="Shares issued in new round" value={newShares} onChange={setNewShares} />
        <Field label="Protected series">
          <Select value={only} onChange={(e) => setOnly(e.target.value)}>
            <option value="">All CCPS</option>
            {series.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <ErrorNote error={r.error} />
      {r.value && r.value.rows.length === 0 && <p className="text-sm text-fg-muted">There are no CCPS with an amount invested on this cap table.</p>}
      {r.value && r.value.rows.length > 0 && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">
            <Stat label="Down round?" value={r.value.downRound ? "Yes" : "No"} tone={r.value.downRound ? "due" : "pos"} />
            <Stat label="Extra equity to CCPS holders" value={fmtNum(r.value.totalExtraShares)} tone={r.value.totalExtraShares > 0 ? "late" : undefined} />
            <Stat label="Base shares (A)" value={fmtNum(r.value.baseShares)} />
          </div>
          <Table
            head={["Holder", "Series", "Price paid", "Adjusted price", "Ratio", "Shares on conversion", "Extra"]}
            align={["l", "l", "r", "r", "r", "r", "r"]}
            rows={r.value.rows.map((x) => [x.holder, x.series, fmtInr2(x.originalPriceInr), fmtInr2(x.adjustedPriceInr), `1 : ${x.newRatio.toFixed(4)}`, fmtNum(x.sharesAfter), fmtNum(x.extraShares)])}
          />
          <Checks items={r.value.assumptions.map((a) => ({ label: a, tone: "info" }))} />
        </>
      )}
    </Section>
  );
}

function ExerciseTool() {
  const { money: fmtInr } = useMoney();
  const [options, setOptions] = useState(1_000);
  const [strike, setStrike] = useState(10);
  const [fmv, setFmv] = useState(250);
  const [date, setDate] = useState(today());
  const [rate, setRate] = useState(31.2);
  const [eligible, setEligible] = useState(false);
  const [valDate, setValDate] = useState("");
  const [leaving, setLeaving] = useState("");
  const r = safe(
    () => exerciseTax({ options, strikeInr: strike, fmvInr: fmv, exerciseDate: date, marginalRatePct: rate, eligibleStartup: eligible, valuationDate: valDate || null, leavingDate: leaving || null }),
  );
  return (
    <Section
      title="Exercise, perquisite tax and TDS"
      intro="On exercise the employee is taxed on (FMV − exercise price) × shares as salary, and the company deducts TDS. Eligible start-ups (DPIIT recognised with the inter-ministerial board certificate) let employees defer it: tax falls due within 14 days of the earliest of 60 months from the end of the tax year, a sale of the shares, or leaving the company."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <NumField label="Options exercised" value={options} onChange={setOptions} />
        <NumField label="Exercise price per share (₹)" value={strike} onChange={setStrike} step={0.01} />
        <NumField label="FMV per share on exercise (₹)" value={fmv} onChange={setFmv} step={0.01} />
        <NumField label="Employee's tax rate incl. cess (%)" value={rate} onChange={setRate} step={0.1} hint="31.2% = 30% slab + 4% cess" />
        <Field label="Exercise date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Valuation report date">
          <Input type="date" value={valDate} onChange={(e) => setValDate(e.target.value)} />
        </Field>
        <Field label="Leaving date (if known)">
          <Input type="date" value={leaving} onChange={(e) => setLeaving(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-fg-secondary cursor-pointer self-end pb-2">
          <input type="checkbox" checked={eligible} onChange={(e) => setEligible(e.target.checked)} className="accent-brand" />
          Eligible start-up (DPIIT + IMB certificate)
        </label>
      </div>
      <ErrorNote error={r.error} />
      {r.value && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Stat label="Exercise price to pay" value={fmtInr(r.value.exercisePriceInr)} />
            <Stat label="Taxable perquisite" value={fmtInr(r.value.perquisiteInr)} />
            <Stat label={r.value.deferred ? "Tax deferred" : "TDS now"} value={fmtInr(r.value.taxInr)} tone={r.value.deferred ? "pos" : "due"} sub={r.value.taxDueBy ? `due by ${r.value.taxDueBy}` : undefined} />
            <Stat label="Cash the employee needs now" value={fmtInr(r.value.netCashToExerciseInr)} />
          </div>
          <Checks items={r.value.checks} />
          {r.value.deferred && (
            <p className="text-xs text-fg-muted">
              The deferral window ends {r.value.deferralEndsOn}. The earliest trigger here is{" "}
              {r.value.deferralTrigger === "leaving" ? "leaving the company" : r.value.deferralTrigger === "sale" ? "the sale" : "the end of the window"}.
            </p>
          )}
        </>
      )}
    </Section>
  );
}

function VestingTool() {
  const { number: fmtNum } = useMoney();
  const [grantDate, setGrantDate] = useState("2025-04-01");
  const [asOf, setAsOf] = useState(today());
  const [timeOptions, setTimeOptions] = useState(4_800);
  const [months, setMonths] = useState(48);
  const [cliff, setCliff] = useState(12);
  const [freq, setFreq] = useState<1 | 3 | 12>(1);
  const [milestones, setMilestones] = useState<Milestone[]>([{ label: "Product launch", options: 1_000, achievedOn: null }]);
  const [trigger, setTrigger] = useState<"none" | "single" | "double">("double");
  const [pct, setPct] = useState(100);
  const [coc, setCoc] = useState("");
  const [term, setTerm] = useState("");
  const [windowM, setWindowM] = useState(12);
  const r = safe(() =>
    vestingWithTerms(
      {
        timeOptions,
        schedule: timeOptions > 0 ? { startDate: grantDate, totalMonths: months, cliffMonths: cliff, frequencyMonths: freq } : null,
        milestones: milestones.filter((m) => m.options > 0),
        acceleration: trigger === "none" ? null : { trigger, pct, changeOfControlOn: coc || null, terminatedOn: term || null, windowMonths: windowM },
      },
      grantDate,
      asOf,
    ),
  );
  const setM = (k: number, patch: Partial<Milestone>) => setMilestones((ms) => ms.map((m, i) => (i === k ? { ...m, ...patch } : m)));
  return (
    <Section
      title="Cliff, milestone and acceleration terms"
      intro="Model grants that mix time vesting, milestones and change-of-control acceleration. Indian law needs at least a year between grant and vesting (Rule 12(6)), so anything that would vest earlier waits for the first anniversary."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Grant date">
          <Input type="date" value={grantDate} onChange={(e) => setGrantDate(e.target.value)} />
        </Field>
        <Field label="Show vesting as of">
          <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </Field>
        <NumField label="Time-based options" value={timeOptions} onChange={setTimeOptions} />
        <Field label="Vests every">
          <Select value={freq} onChange={(e) => setFreq(Number(e.target.value) as 1 | 3 | 12)}>
            <option value={1}>Month</option>
            <option value={3}>Quarter</option>
            <option value={12}>Year</option>
          </Select>
        </Field>
        <NumField label="Vesting period (months)" value={months} onChange={setMonths} min={1} />
        <NumField label="Cliff (months)" value={cliff} onChange={setCliff} />
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-fg-muted">Milestones</p>
        {milestones.map((m, k) => (
          <div key={k} className="grid gap-3 sm:grid-cols-[1fr_140px_170px_auto] items-end">
            <Field label="Milestone">
              <Input value={m.label} onChange={(e) => setM(k, { label: e.target.value })} />
            </Field>
            <NumField label="Options" value={m.options} onChange={(n) => setM(k, { options: n })} />
            <Field label="Met on">
              <Input type="date" value={m.achievedOn ?? ""} onChange={(e) => setM(k, { achievedOn: e.target.value || null })} />
            </Field>
            <button type="button" className="btn btn-ghost btn-sm mb-0.5" onClick={() => setMilestones((ms) => ms.filter((_, i) => i !== k))}>
              Remove
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMilestones((ms) => [...ms, { label: "New milestone", options: 0, achievedOn: null }])}>
          Add milestone
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Acceleration">
          <Select value={trigger} onChange={(e) => setTrigger(e.target.value as "none" | "single" | "double")}>
            <option value="none">None</option>
            <option value="single">Single trigger (sale alone)</option>
            <option value="double">Double trigger (sale + let go)</option>
          </Select>
        </Field>
        {trigger !== "none" && (
          <>
            <NumField label="Unvested that accelerates (%)" value={pct} onChange={setPct} />
            <Field label="Change of control on">
              <Input type="date" value={coc} onChange={(e) => setCoc(e.target.value)} />
            </Field>
            {trigger === "double" && (
              <>
                <Field label="Let go on">
                  <Input type="date" value={term} onChange={(e) => setTerm(e.target.value)} />
                </Field>
                <NumField label="Window after the sale (months)" value={windowM} onChange={setWindowM} />
              </>
            )}
          </>
        )}
      </div>
      <ErrorNote error={r.error} />
      {r.value && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
            <Stat label="Granted" value={fmtNum(r.value.granted)} />
            <Stat label="Vested by time" value={fmtNum(r.value.timeVested)} />
            <Stat label="Vested by milestones" value={fmtNum(r.value.milestoneVested)} />
            <Stat label="Accelerated" value={fmtNum(r.value.accelerated)} tone={r.value.accelerated > 0 ? "pos" : undefined} />
            <Stat label="Total vested" value={fmtNum(r.value.vested)} sub={`${fmtNum(r.value.unvested)} unvested`} />
          </div>
          {r.value.notes.length > 0 && <Checks items={r.value.notes.map((n) => ({ label: n, tone: "info" }))} />}
        </>
      )}
    </Section>
  );
}

function ClassesTool({ instruments, startup }: { instruments: Instrument[]; startup: StartupRow }) {
  const { money: fmtInr, number: fmtNum } = useMoney();
  const series = useMemo(() => [...new Set(instruments.filter((i) => i.kind === "equity" && i.shares > 0).map((i) => i.series))], [instruments]);
  const fv = startup.faceValueInr || 10;
  const blank = (s: string): ClassTerms => ({ series: s, votesPerShare: 1, issuePriceInr: fv, calledUpInr: fv, paidUpInr: fv, sweat: false, sweatIssuedOn: null });
  const [terms, setTerms] = useState<Record<string, ClassTerms>>({});
  const [version, setVersion] = useState(0);
  const apply = useApply(startup.slug, () => setVersion((v) => v + 1));
  useEffect(() => {
    let live = true;
    fetch(`/api/startups/${startup.slug}/equity`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ classTerms?: ClassTerms[] }>) : null))
      .then((j) => {
        if (live && j?.classTerms) setTerms(Object.fromEntries(j.classTerms.map((t) => [t.series, t])));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [startup.slug, version]);
  const all = series.map((s) => terms[s] ?? blank(s));
  const r = safe(() => classReport(instruments, all, { faceValueInr: fv, incorporationYear: startup.incorporationYear, today: today() }));
  const set = (s: string, patch: Partial<ClassTerms>) => setTerms((t) => ({ ...t, [s]: { ...(t[s] ?? blank(s)), ...patch } }));
  const paidUpCapital = instruments.filter((i) => i.kind === "equity").reduce((a, i) => a + i.shares, 0) * fv;
  return (
    <Section
      title="Voting rights, partly-paid shares and sweat equity"
      intro="Set the terms of each equity class. Shares with differential voting rights may carry at most 74% of the votes (Rule 4). Partly-paid shares vote in proportion to what is paid up, and unpaid calls show as arrears. Sweat equity (s.54) is capped and locked in for 3 years."
    >
      {series.length === 0 ? (
        <p className="text-sm text-fg-muted">There are no equity shares on this cap table yet.</p>
      ) : (
        <div className="space-y-3">
          {all.map((t) => (
            <div key={t.series} className="rounded-xl border border-line p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-fg">{t.series}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={apply.busy}
                  onClick={() => apply.run({ action: "class_terms", terms: t }, () => `Saved the terms for ${t.series}.`)}
                >
                  Save terms
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <NumField label="Votes per share" value={t.votesPerShare} onChange={(n) => set(t.series, { votesPerShare: n })} step={0.01} />
                <NumField label="Issue price per share (₹)" value={t.issuePriceInr} onChange={(n) => set(t.series, { issuePriceInr: n })} step={0.01} />
                <NumField label="Called up per share (₹)" value={t.calledUpInr} onChange={(n) => set(t.series, { calledUpInr: n })} step={0.01} />
                <NumField label="Paid per share (₹)" value={t.paidUpInr} onChange={(n) => set(t.series, { paidUpInr: n })} step={0.01} />
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm text-fg-secondary cursor-pointer pt-6">
                    <input type="checkbox" checked={t.sweat} onChange={(e) => set(t.series, { sweat: e.target.checked })} className="accent-brand" />
                    Sweat equity
                  </label>
                </div>
                {t.sweat && (
                  <Field label="Sweat shares issued on">
                    <Input type="date" value={t.sweatIssuedOn ?? ""} onChange={(e) => set(t.series, { sweatIssuedOn: e.target.value || null })} />
                  </Field>
                )}
              </div>
            </div>
          ))}
          <ApplyNote msg={apply.msg} />
        </div>
      )}
      <ErrorNote error={r.error} />
      {r.value && r.value.voting.length > 0 && (
        <>
          <Table head={["Holder", "Equity shares", "Votes", "Voting %", "Economic %"]} rows={r.value.voting.map((v) => [v.holder, fmtNum(v.shares), fmtNum(v.votes), fmtPct(v.votingPct), fmtPct(v.economicPct)])} />
          {r.value.calls.length > 0 && (
            <Table
              head={["Partly-paid class", "Shares", "Called", "Paid", "In arrears", "Not yet called"]}
              rows={r.value.calls.map((c) => [c.series, fmtNum(c.shares), fmtInr(c.calledInr), fmtInr(c.paidInr), fmtInr(c.arrearsInr), fmtInr(c.uncalledInr)])}
            />
          )}
          {r.value.sweat.length > 0 && (
            <Table head={["Sweat equity class", "Shares", "Paid-up value", "Locked in until"]} rows={r.value.sweat.map((x) => [x.series, fmtNum(x.shares), fmtInr(x.paidUpValueInr), x.lockInUntil ?? "add the issue date"])} />
          )}
          {r.value.checks.length > 0 && <Checks items={r.value.checks} />}
          <p className="text-xs text-fg-muted">Largest sweat equity issue this year: {fmtInr(sweatAnnualLimitInr(paidUpCapital))} (the higher of 15% of paid-up capital and ₹5 crore). It needs a special resolution and a registered valuer&rsquo;s report.</p>
        </>
      )}
    </Section>
  );
}

function LeaverTool({ instruments, slug, onRefresh }: { instruments: Instrument[]; slug: string; onRefresh?: () => void }) {
  const { number: fmtNum } = useMoney();
  const apply = useApply(slug, onRefresh);
  const grants = instruments.filter((i) => i.kind === "esop_grant" && i.shares > 0);
  const [id, setId] = useState(grants[0]?.id ?? "");
  const g = grants.find((x) => x.id === id);
  const [type, setType] = useState<LeaverType>("good");
  const [date, setDate] = useState(today());
  const [windowM, setWindowM] = useState(3);
  const [forfeit, setForfeit] = useState(true);
  const [exercised, setExercised] = useState(0);
  const [vested, setVested] = useState<number | null>(null);
  const vestedNow = vested ?? g?.vestedShares ?? 0;
  const r = safe(
    () => (g ? leaverOutcome({ granted: g.shares, vestedAtLeaving: vestedNow, exercised, leavingDate: date, type, exerciseWindowMonths: windowM, badLeaverForfeitsVested: forfeit }) : null),
  );
  return (
    <Section title="Leavers" intro="Every departure changes the cap table. Unvested options lapse and go back to the pool; vested ones can be exercised within the window your scheme sets. On death or permanent incapacity every option vests at once (Rule 12(8)).">
      {grants.length === 0 ? (
        <p className="text-sm text-fg-muted">There are no option grants on this cap table yet.</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Grant">
              <Select value={id} onChange={(e) => { setId(e.target.value); setVested(null); }}>
                {grants.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.holder} · {x.series} ({fmtNum(x.shares)})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reason for leaving">
              <Select value={type} onChange={(e) => setType(e.target.value as LeaverType)}>
                {(Object.keys(LEAVER_LABEL) as LeaverType[]).map((t) => (
                  <option key={t} value={t}>
                    {LEAVER_LABEL[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Leaving date">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <NumField label="Months to exercise after leaving" value={windowM} onChange={setWindowM} />
            <NumField label="Vested on leaving date" value={vestedNow} onChange={(n) => setVested(n)} />
            <NumField label="Already exercised" value={exercised} onChange={setExercised} />
            <label className="flex items-center gap-2 text-sm text-fg-secondary cursor-pointer self-end pb-2 sm:col-span-2">
              <input type="checkbox" checked={forfeit} onChange={(e) => setForfeit(e.target.checked)} className="accent-brand" />
              Bad leavers lose vested options too
            </label>
          </div>
          <ErrorNote error={r.error} />
          {r.value && (
            <>
              <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
                <Stat label="Can still exercise" value={fmtNum(r.value.keepExercisable)} sub={r.value.exerciseBy ? `by ${r.value.exerciseBy}` : undefined} tone="pos" />
                <Stat label="Lapse now" value={fmtNum(r.value.lapseNow)} tone={r.value.lapseNow > 0 ? "due" : undefined} />
                <Stat label="Back to the pool now" value={fmtNum(r.value.returnToPoolNow)} />
                <Stat label="Lapse if not exercised" value={fmtNum(r.value.lapseIfNotExercised)} />
              </div>
              <p className="text-sm text-fg-secondary">{r.value.note}</p>
              {r.value.returnToPoolNow > 0 && g && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={apply.busy}
                    onClick={() =>
                      apply.run(
                        { action: "leaver", instrumentId: g.id, type, leavingDate: date, vestedAtLeaving: vestedNow, exercised, exerciseWindowMonths: windowM, badLeaverForfeitsVested: forfeit },
                        (x) => `Recorded. ${fmtNum(Number(x.lapsed ?? 0))} options lapsed and went back to the pool; the ESOP register shows the lapse.`,
                      )
                    }
                  >
                    Record this leaver
                  </button>
                  <span className="text-xs text-fg-muted">Updates the cap table, the pool and the ESOP register (SH-6).</span>
                </div>
              )}
              <ApplyNote msg={apply.msg} />
            </>
          )}
        </>
      )}
    </Section>
  );
}

function CorporateTool({ instruments, startup }: { instruments: Instrument[]; startup: StartupRow }) {
  const { money: fmtInr, money2: fmtInr2, number: fmtNum } = useMoney();
  const [type, setType] = useState<CorporateAction["type"]>("split");
  const [ratio, setRatio] = useState(10);
  const [bonusFor, setBonusFor] = useState(1);
  const [per, setPer] = useState(1);
  const [reserves, setReserves] = useState(0);
  const action: CorporateAction = type === "bonus" ? { type, bonusFor, per } : { type, ratio };
  const r = safe(
    () => applyCorporateAction(instruments, { faceValueInr: startup.faceValueInr, authorisedShares: startup.authorisedShares, freeReservesInr: type === "bonus" ? reserves : undefined }, action),
  );
  return (
    <Section title="Share split, consolidation and bonus" intro="Preview every holding before a pre-round split or a bonus issue. Options and the pool move with the shares and strikes adjust, so each grant's total exercise price stays the same. CCPS keep their count and convert into proportionally more equity.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Action">
          <Select value={type} onChange={(e) => setType(e.target.value as CorporateAction["type"])}>
            <option value="split">Split (sub-division)</option>
            <option value="consolidation">Consolidation</option>
            <option value="bonus">Bonus issue</option>
          </Select>
        </Field>
        {type === "bonus" ? (
          <>
            <NumField label="Bonus shares" value={bonusFor} onChange={setBonusFor} hint={`for every ${per} held`} />
            <NumField label="For every … held" value={per} onChange={setPer} min={1} />
            <NumField label="Free reserves + premium (₹)" value={reserves} onChange={setReserves} />
          </>
        ) : (
          <NumField label={type === "split" ? "Each share becomes" : "Shares that become one"} value={ratio} onChange={setRatio} min={2} />
        )}
      </div>
      <ErrorNote error={r.error} />
      {r.value && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Stat label="Face value" value={`${fmtInr2(r.value.faceValueBefore)} → ${fmtInr2(r.value.faceValueAfter)}`} />
            <Stat label="Authorised shares" value={`${fmtNum(r.value.authorisedBefore)} → ${fmtNum(r.value.authorisedAfter)}`} />
            <Stat label="New equity shares" value={fmtNum(r.value.newEquityShares)} />
            {type === "bonus" && <Stat label="Reserves capitalised" value={fmtInr(r.value.bonusCapitalisedInr)} />}
          </div>
          <Table
            head={["Holder", "Instrument", "Before", "After", "Fraction dropped", "Strike / ratio after"]}
            align={["l", "l", "r", "r", "r", "r"]}
            rows={r.value.lines.map((l) => [
              l.holder,
              `${l.series}`,
              fmtNum(l.sharesBefore),
              fmtNum(l.sharesAfter),
              l.fractionDropped > 1e-9 ? l.fractionDropped.toFixed(4) : "—",
              l.kind === "ccps" ? `1 : ${l.conversionRatioAfter}` : l.strikeAfter > 0 ? fmtInr2(l.strikeAfter) : "—",
            ])}
          />
          {r.value.checks.length > 0 && <Checks items={r.value.checks} />}
          <div>
            <p className="text-xs font-medium text-fg-muted mb-1">Paperwork</p>
            <Checks items={r.value.forms.map((f) => ({ label: f, tone: "info" }))} />
          </div>
        </>
      )}
    </Section>
  );
}

function ProRataTool({ instruments, startup }: { instruments: Instrument[]; startup: StartupRow }) {
  const { money: fmtInr, number: fmtNum } = useMoney();
  const [mode, setMode] = useState<"rights" | "prorata">("rights");
  const [shares, setShares] = useState(10_000);
  const [roundCr, setRoundCr] = useState(10);
  const [price, setPrice] = useState(100);
  const [days, setDays] = useState(15);
  const [copied, setCopied] = useState<string | null>(null);
  const r = safe(
    () => (mode === "rights" ? rightsEntitlement(instruments, Math.floor(shares), price) : proRataRights(instruments, roundCr * 1e7, price)),
  );
  const close = (() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  })();
  const copy = async (holder: string, held: number, offered: number) => {
    const text = rightsOfferLetter({ company: startup.name, holder, sharesHeld: held, sharesOffered: offered, pricePerShareInr: price, faceValueInr: startup.faceValueInr, offerDate: today(), closeDate: close, renounceable: true });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(holder);
    } catch {
      setCopied(null);
    }
  };
  return (
    <Section title="Pro-rata and pre-emptive rights" intro="A rights issue (s.62(1)(a)) must be offered to equity holders in proportion to their holding, open for 15 to 30 days. Contractual pro-rata lets investors keep their fully diluted percentage in a new round.">
      <div className="inline-flex rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-1 border border-line">
        {(["rights", "prorata"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={cn("rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer", mode === m ? "bg-surface text-fg shadow-2xs" : "text-fg-muted")}>
            {m === "rights" ? "Rights issue" : "Investor pro-rata"}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {mode === "rights" ? <NumField label="Shares offered" value={shares} onChange={setShares} /> : <NumField label="Round size (₹ crore)" value={roundCr} onChange={setRoundCr} step={0.5} />}
        <NumField label="Price per share (₹)" value={price} onChange={setPrice} step={0.01} />
        {mode === "rights" && <NumField label="Offer open for (days)" value={days} onChange={setDays} min={1} hint={days < 15 || days > 30 ? "15 to 30 days unless 90% of members agree" : `closes ${close}`} />}
      </div>
      <ErrorNote error={r.error} />
      {r.value && (
        <Table
          head={mode === "rights" ? ["Holder", "Equity held", "%", "Offered", "Amount", ""] : ["Investor", "Fully diluted", "%", "May buy", "Amount"]}
          align={mode === "rights" ? ["l", "r", "r", "r", "r", "r"] : ["l", "r", "r", "r", "r"]}
          rows={r.value.map((a) => {
            const row: ReactNode[] = [a.holder, fmtNum(a.basisShares), fmtPct(a.pct), fmtNum(a.shares), fmtInr(a.amountInr)];
            if (mode === "rights")
              row.push(
                <button key="c" type="button" className="btn btn-ghost btn-sm" onClick={() => copy(a.holder, a.basisShares, a.shares)}>
                  <Copy className="h-3.5 w-3.5" />
                  {copied === a.holder ? "Copied" : "Offer letter"}
                </button>,
              );
            return row;
          })}
        />
      )}
    </Section>
  );
}

function TransferTool({ instruments }: { instruments: Instrument[] }) {
  const { money: fmtInr, number: fmtNum } = useMoney();
  const sellers = [...new Set(instruments.filter((i) => (i.kind === "equity" || i.kind === "ccps") && i.shares > 0).map((i) => i.holder))];
  const [seller, setSeller] = useState(sellers[0] ?? "");
  const [buyer, setBuyer] = useState("New buyer");
  const [shares, setShares] = useState(1_000);
  const [price, setPrice] = useState(100);
  const [sellerRes, setSellerRes] = useState(true);
  const [buyerRes, setBuyerRes] = useState(true);
  const [fmv, setFmv] = useState(0);
  const [terms, setTerms] = useState(DEFAULT_TERMS);
  const r = safe(
    () => reviewTransfer(instruments, { seller, buyer, shares, pricePerShareInr: price, sellerResident: sellerRes, buyerResident: buyerRes, fmvPerShareInr: fmv > 0 ? fmv : null }, terms),
  );
  return (
    <Section title="Secondary transfer check" intro="Before a holder sells, check the SHA rights: who must be offered the shares first (ROFR), whether others can tag along, and whether drag-along is available. Also the SH-4, stamp duty and FEMA pricing rule.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Seller">
          <Select value={seller} onChange={(e) => setSeller(e.target.value)}>
            {sellers.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Buyer">
          <Input value={buyer} onChange={(e) => setBuyer(e.target.value)} />
        </Field>
        <NumField label="Shares" value={shares} onChange={setShares} />
        <NumField label="Price per share (₹)" value={price} onChange={setPrice} step={0.01} />
        <NumField label="Fair value per share (₹)" value={fmv} onChange={setFmv} step={0.01} hint="from a valuation under 90 days old" />
        <NumField label="ROFR response period (days)" value={terms.rofrDays} onChange={(n) => setTerms({ ...terms, rofrDays: n })} />
        <NumField label="Tag-along if buyer reaches (%)" value={terms.tagThresholdPct} onChange={(n) => setTerms({ ...terms, tagThresholdPct: n })} />
        <NumField label="Drag-along threshold (%)" value={terms.dragThresholdPct} onChange={(n) => setTerms({ ...terms, dragThresholdPct: n })} />
        <label className="flex items-center gap-2 text-sm text-fg-secondary cursor-pointer">
          <input type="checkbox" checked={sellerRes} onChange={(e) => setSellerRes(e.target.checked)} className="accent-brand" />
          Seller is resident in India
        </label>
        <label className="flex items-center gap-2 text-sm text-fg-secondary cursor-pointer">
          <input type="checkbox" checked={buyerRes} onChange={(e) => setBuyerRes(e.target.checked)} className="accent-brand" />
          Buyer is resident in India
        </label>
        <label className="flex items-center gap-2 text-sm text-fg-secondary cursor-pointer sm:col-span-2">
          <input type="checkbox" checked={terms.tagOnFounderSale} onChange={(e) => setTerms({ ...terms, tagOnFounderSale: e.target.checked })} className="accent-brand" />
          Any founder sale triggers tag-along
        </label>
      </div>
      <ErrorNote error={r.error} />
      {r.value && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Stat label="Consideration" value={fmtInr(r.value.considerationInr)} />
            <Stat label="Stamp duty (0.015%)" value={fmtInr(r.value.stampDutyInr)} />
            <Stat label="Buyer after sale" value={fmtPct(r.value.buyerPctAfter)} sub="of fully diluted" />
            <Stat label="Drag-along" value={r.value.dragAvailable ? "Available" : "Not available"} sub={`${fmtPct(r.value.agreeingPct, 1)} agree`} />
          </div>
          <Checks items={r.value.checks} />
          {r.value.rofr.length > 0 && (
            <div>
              <p className="text-xs font-medium text-fg-muted mb-1">ROFR offer, pro rata</p>
              <Table head={["Holder", "Shares offered"]} rows={r.value.rofr.map((x) => [x.holder, fmtNum(x.shares)])} />
            </div>
          )}
          {r.value.tagAlong && r.value.tagAlong.length > 0 && (
            <div>
              <p className="text-xs font-medium text-fg-muted mb-1">Tag-along: each may also sell up to</p>
              <Table head={["Holder", "Shares"]} rows={r.value.tagAlong.map((x) => [x.holder, fmtNum(x.mayAlsoSell)])} />
            </div>
          )}
          <div>
            <p className="text-xs font-medium text-fg-muted mb-1">Paperwork</p>
            <Checks items={r.value.forms.map((f) => ({ label: f, tone: "info" }))} />
          </div>
        </>
      )}
    </Section>
  );
}

function ExpenseTool({ instruments }: { instruments: Instrument[] }) {
  const { money: fmtInr, money2: fmtInr2 } = useMoney();
  const granted = instruments.filter((i) => i.kind === "esop_grant").reduce((a, i) => a + i.shares, 0);
  const strikeGuess = instruments.find((i) => i.kind === "esop_grant" && i.strikeInr > 0)?.strikeInr ?? 10;
  const [grantDate, setGrantDate] = useState(today());
  const [options, setOptions] = useState(granted || 10_000);
  const [spot, setSpot] = useState(100);
  const [strike, setStrike] = useState(strikeGuess);
  const [life, setLife] = useState(5);
  const [vol, setVol] = useState(45);
  const [rf, setRf] = useState(6.5);
  const [div, setDiv] = useState(0);
  const [forf, setForf] = useState(10);
  const [months, setMonths] = useState(48);
  const [cliff, setCliff] = useState(12);
  const [freq, setFreq] = useState(12);
  const r = safe(() => {
    const fv = blackScholesCall({ spotInr: spot, strikeInr: strike, years: life, volatilityPct: vol, riskFreePct: rf, dividendYieldPct: div });
    const tr = tranchesFor(grantDate, Math.floor(options), months, cliff, freq);
    return { fv, tr, s: esopExpenseSchedule({ grantDate, tranches: tr, fairValuePerOptionInr: fv, annualForfeiturePct: forf }) };
  });
  return (
    <Section title="ESOP cost for auditors (Ind AS 102)" intro="Fair value per option by Black-Scholes, and the expense for each financial year. Each vesting tranche is treated as its own award and spread from grant to its vesting date (graded vesting), so earlier years carry more. This is a valuation working for your auditor, not a ledger entry.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Grant date">
          <Input type="date" value={grantDate} onChange={(e) => setGrantDate(e.target.value)} />
        </Field>
        <NumField label="Options granted" value={options} onChange={setOptions} />
        <NumField label="FMV per share at grant (₹)" value={spot} onChange={setSpot} step={0.01} />
        <NumField label="Exercise price (₹)" value={strike} onChange={setStrike} step={0.01} />
        <NumField label="Expected life (years)" value={life} onChange={setLife} step={0.25} />
        <NumField label="Volatility (%)" value={vol} onChange={setVol} step={1} hint="from listed peers" />
        <NumField label="Risk-free rate (%)" value={rf} onChange={setRf} step={0.05} hint="G-sec yield for the expected life" />
        <NumField label="Dividend yield (%)" value={div} onChange={setDiv} step={0.1} />
        <NumField label="Expected leavers per year (%)" value={forf} onChange={setForf} step={1} />
        <NumField label="Vesting period (months)" value={months} onChange={setMonths} />
        <NumField label="Cliff (months)" value={cliff} onChange={setCliff} />
        <Field label="Vests every">
          <Select value={freq} onChange={(e) => setFreq(Number(e.target.value))}>
            <option value={1}>Month</option>
            <option value={3}>Quarter</option>
            <option value={12}>Year</option>
          </Select>
        </Field>
      </div>
      <ErrorNote error={r.error} />
      {r.value && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">
            <Stat label="Fair value per option" value={fmtInr2(r.value.fv)} />
            <Stat label="Total cost (expected to vest)" value={fmtInr(r.value.s.totalFairValueInr)} />
            <Stat label="Tranches" value={r.value.tr.length} />
          </div>
          <Table head={["Financial year", "Expense", "Cumulative"]} rows={r.value.s.years.map((y) => [y.label, fmtInr(y.expenseInr), fmtInr(y.cumulativeInr)])} />
        </>
      )}
    </Section>
  );
}

function LiquidityTool({ instruments }: { instruments: Instrument[] }) {
  const { money: fmtInr, number: fmtNum } = useMoney();
  const holders = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of instruments) {
      if (i.holderType !== "employee" && i.holderType !== "advisor") continue;
      const v = i.kind === "esop_grant" ? Math.min(i.shares, i.vestedShares ?? 0) : i.kind === "equity" ? i.shares : 0;
      if (v > 0) m.set(i.holder, (m.get(i.holder) ?? 0) + v);
    }
    return [...m.entries()];
  }, [instruments]);
  const [buyer, setBuyer] = useState<"investor" | "company">("investor");
  const [price, setPrice] = useState(100);
  const [budgetL, setBudgetL] = useState(50);
  const [maxPct, setMaxPct] = useState(25);
  const [uptake, setUptake] = useState(100);
  const [paidUp, setPaidUp] = useState(0);
  const [reserves, setReserves] = useState(0);
  const [special, setSpecial] = useState(true);
  const r = safe(
    () =>
      liquidityProgramme({
        buyer,
        pricePerShareInr: price,
        budgetInr: budgetL * 1e5,
        maxSellPct: maxPct,
        participants: holders.map(([holder, vested]) => ({ holder, vestedShares: vested, offered: Math.floor((vested * Math.min(100, maxPct) * uptake) / 10_000) })),
        paidUpCapitalInr: paidUp,
        freeReservesInr: reserves,
        specialResolution: special,
      }),
  );
  return (
    <Section title="ESOP liquidity and buyback" intro="Plan a liquidity event for employees: an investor buying vested shares (secondary) or the company buying them back (s.68). Each person can sell up to a cap; if offers exceed the budget everyone is cut back pro rata.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Who buys">
          <Select value={buyer} onChange={(e) => setBuyer(e.target.value as "investor" | "company")}>
            <option value="investor">An investor (secondary)</option>
            <option value="company">The company (buyback)</option>
          </Select>
        </Field>
        <NumField label="Price per share (₹)" value={price} onChange={setPrice} step={0.01} />
        <NumField label="Budget (₹ lakh)" value={budgetL} onChange={setBudgetL} step={1} />
        <NumField label="Each person may sell up to (% of vested)" value={maxPct} onChange={setMaxPct} />
        <NumField label="Expected take-up (%)" value={uptake} onChange={setUptake} />
        {buyer === "company" && (
          <>
            <NumField label="Paid-up capital (₹)" value={paidUp} onChange={setPaidUp} />
            <NumField label="Free reserves (₹)" value={reserves} onChange={setReserves} />
            <label className="flex items-center gap-2 text-sm text-fg-secondary cursor-pointer self-end pb-2">
              <input type="checkbox" checked={special} onChange={(e) => setSpecial(e.target.checked)} className="accent-brand" />
              Members pass a special resolution
            </label>
          </>
        )}
      </div>
      <ErrorNote error={r.error} />
      {holders.length === 0 && <p className="text-sm text-fg-muted">No employee or advisor holds vested options or shares yet.</p>}
      {r.value && holders.length > 0 && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">
            <Stat label="Shares bought" value={fmtNum(r.value.sharesBought)} />
            <Stat label="Total paid" value={fmtInr(r.value.spendInr)} />
            <Stat label="Cut back pro rata?" value={r.value.prorated ? "Yes" : "No"} tone={r.value.prorated ? "due" : undefined} />
          </div>
          <Table head={["Holder", "Vested", "Can sell", "Offered", "Accepted", "Proceeds"]} rows={r.value.rows.map((x) => [x.holder, fmtNum(holders.find(([h]) => h === x.holder)?.[1] ?? 0), fmtNum(x.eligible), fmtNum(x.offered), fmtNum(x.accepted), fmtInr(x.proceedsInr)])} />
          {r.value.checks.length > 0 && <Checks items={r.value.checks} />}
          <p className="text-xs text-fg-muted">
            Tax: options cashed out are salary for the employee. Shares sold in a buyback are taxed as capital gains for the seller from 1 April 2026. Confirm with your CA.
          </p>
        </>
      )}
    </Section>
  );
}

export default function EquityTools({ startup, instruments, onRefresh }: { startup: StartupRow; instruments: Instrument[]; onRefresh?: () => void }) {
  const [tool, setTool] = useState<ToolId>("alerts");
  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Equity tools" className="min-w-0">
        <div className="lg:hidden">
          <Select value={tool} onChange={(e) => setTool(e.target.value as ToolId)} aria-label="Choose a tool">
            {TOOLS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
        </div>
        <ul className="hidden lg:block space-y-0.5 sticky top-24">
          {TOOLS.map((t) => {
            const Icon = t.icon;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setTool(t.id)}
                  aria-current={tool === t.id ? "page" : undefined}
                  className={cn(
                    "w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-left cursor-pointer transition-colors",
                    tool === t.id ? "bg-surface text-fg shadow-2xs border border-line" : "text-fg-muted hover:text-fg hover:bg-black/[0.03] dark:hover:bg-white/[0.04]",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {t.label}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="min-w-0 space-y-4">
        {tool === "alerts" && <AlertsTool slug={startup.slug} />}
        {tool === "basis" && <BasisTool instruments={instruments} />}
        {tool === "pool" && <PoolTool instruments={instruments} slug={startup.slug} onRefresh={onRefresh} />}
        {tool === "conversions" && <ConversionsTool instruments={instruments} startup={startup} />}
        {tool === "antidilution" && <AntiDilutionTool instruments={instruments} />}
        {tool === "exercise" && <ExerciseTool />}
        {tool === "vesting" && <VestingTool />}
        {tool === "leaver" && <LeaverTool instruments={instruments} slug={startup.slug} onRefresh={onRefresh} />}
        {tool === "classes" && <ClassesTool instruments={instruments} startup={startup} />}
        {tool === "corporate" && <CorporateTool instruments={instruments} startup={startup} />}
        {tool === "prorata" && <ProRataTool instruments={instruments} startup={startup} />}
        {tool === "transfer" && <TransferTool instruments={instruments} />}
        {tool === "expense" && <ExpenseTool instruments={instruments} />}
        {tool === "liquidity" && <LiquidityTool instruments={instruments} />}
        <p className="text-xs text-fg-muted px-1">Working drafts for your CA or CS to check. Your SHA, scheme and the latest law win over these models.</p>
      </div>
    </div>
  );
}
