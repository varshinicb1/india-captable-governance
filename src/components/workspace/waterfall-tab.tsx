"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Layers } from "lucide-react";
import { exitWaterfall, exitWaterfallScenarios } from "@/lib/domain/waterfall";
import type { Instrument } from "@/lib/domain/types";
import type { StartupRow } from "@/lib/queries";
import { fmtInr2, fmtInrCompact, fmtPct, KIND_LABEL } from "@/lib/format";
import { Badge, Card, Field, Input } from "@/components/ui/primitives";
import { ExitWaterfallAreaChart, OwnershipSvgBar, type WaterfallCurvePoint } from "@/components/ui/equity-charts-lazy";
import { KineticInrCompact, KineticMultiple, KineticPrice } from "@/components/ui/kinetic-number";
import { useMoney } from "@/jurisdictions/react";

interface Props {
  startup: StartupRow;
  instruments: Instrument[];
}

const PRESETS_CR = [15, 50, 100, 250, 500, 1000];
const CURVE_SAMPLES_CR = [10, 25, 50, 75, 100, 150, 200, 300, 450, 600, 800, 1000, 1250, 1500];

export function WaterfallTab({ startup, instruments }: Props) {
  const { money2: fmtInr2, compact: fmtInrCompact, symbol: CUR, unit: U } = useMoney();
  const defaultExitCr = Math.max(50, Math.round(((startup.latestValuationInr || 300_000_000) * 1.5) / U.factor));
  const [exitCr, setExitCr] = useState<number>(defaultExitCr);

  const result = useMemo(() => {
    return exitWaterfall(instruments, Math.max(0, exitCr) * U.factor);
  }, [instruments, exitCr, U.factor]);

  const totalInvestedInr = useMemo(
    () => instruments.filter((i) => i.holderType === "investor").reduce((a, i) => a + Math.max(0, i.investedInr), 0),
    [instruments],
  );

  const scenarios = useMemo(() => {
    const points = [...new Set([...PRESETS_CR, defaultExitCr])].sort((a, b) => a - b).map((cr) => cr * U.factor);
    return exitWaterfallScenarios(instruments, points);
  }, [instruments, defaultExitCr, U.factor]);

  const curvePoints: WaterfallCurvePoint[] = useMemo(() => {
    const crGrid = [...new Set([...CURVE_SAMPLES_CR, Math.max(10, Math.min(1500, exitCr))])].sort((a, b) => a - b);
    const evaluated = exitWaterfallScenarios(
      instruments,
      crGrid.map((cr) => cr * U.factor),
    );
    return evaluated.map((s) => ({
      exitCr: Math.round((s.exitValueInr / U.factor) * 100) / 100,
      foundersCr: Math.round((s.founderPayoutInr / U.factor) * 100) / 100,
      investorsCr: Math.round((s.investorPayoutInr / U.factor) * 100) / 100,
      esopCr: Math.round((s.employeeAdvisorPayoutInr / U.factor) * 100) / 100,
      obligationsCr: Math.round((s.obligationsPaidInr / U.factor) * 100) / 100,
      investorMoic: totalInvestedInr > 0 ? s.investorPayoutInr / totalInvestedInr : 0,
    }));
  }, [instruments, exitCr, totalInvestedInr, U.factor]);

  const groupTotals = useMemo(() => {
    const byId = new Map(instruments.map((i) => [`${i.holder}|${i.series}|${i.kind}`, i.holderType]));
    const totals = { obligations: result.obligationsPaidInr, investor: 0, founder: 0, employee: 0 };
    for (const p of result.payouts) {
      if (p.kind === "rev_share") continue;
      const ht = byId.get(`${p.holder}|${p.series}|${p.kind}`);
      if (ht === "founder") totals.founder += p.amountInr;
      else if (ht === "investor") totals.investor += p.amountInr;
      else totals.employee += p.amountInr;
    }
    return totals;
  }, [instruments, result]);

  const investorMoic = totalInvestedInr > 0 ? groupTotals.investor / totalInvestedInr : 0;

  return (
    <div className="space-y-6">
      <Card className="p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg flex items-center gap-2">
              <Layers className="h-4 w-4 text-accent" />
              Exit waterfall and liquidation preferences
            </h2>
            <p className="text-xs text-fg-muted mt-0.5">
              See who gets paid what at any exit value, including senior and pari passu CCPS preferences, participation caps, conversion points, ESOPs, phantom units and revenue-based financing.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS_CR.map((cr) => (
              <button
                key={cr}
                type="button"
                onClick={() => setExitCr(cr)}
                className={`rounded-lg px-3 py-1 text-xs font-num font-medium transition cursor-pointer ${
                  exitCr === cr
                    ? "bg-surface text-fg shadow-[0_1px_2px_rgba(46,38,24,0.12)]"
                    : "bg-surface-subtle text-fg-secondary hover:bg-black/[0.08] dark:bg-white/[0.06]"
                }`}
              >
                {CUR}{cr} {U.short}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-end">
          <div className="md:col-span-2 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-fg-secondary">Net Exit Equity Proceeds</span>
              <span className="font-num text-lg font-semibold text-accent">
                <KineticInrCompact value={exitCr * U.factor} />
              </span>
            </div>
            <input
              type="range"
              aria-label="Exit equity value in INR crores"
              min={10}
              max={1500}
              step={5}
              value={Math.min(1500, Math.max(10, exitCr))}
              onChange={(e) => setExitCr(Number(e.target.value))}
              className="w-full accent-accent cursor-pointer"
            />
            <div className="flex justify-between text-xs font-num text-fg-muted">
              <span>{CUR}10 {U.short}</span>
              <span>{CUR}250 {U.short}</span>
              <span>{CUR}750 {U.short}</span>
              <span>{CUR}1,500 {U.short}</span>
            </div>
          </div>
          <Field label={`Exact Exit Value (${CUR} ${U.long})`}>
            <Input
              type="number"
              min={0}
              step={5}
              value={exitCr}
              onChange={(e) => setExitCr(Math.max(0, Number(e.target.value) || 0))}
            />
          </Field>
        </div>

        {/* Continuous Recharts AreaChart Exit Waterfall Payout Curve */}
        <div className="rounded-2xl border border-line bg-surface-subtle/60 dark:bg-surface-subtle p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-fg">
                Continuous Exit Payout Curve ({CUR}10 {U.short} → {CUR}1,500 {U.short})
              </p>
              <p className="text-xs text-fg-muted">
                Hover for exact {CUR} {U.short} proceeds &amp; Investor MOIC · Click any valuation on the curve to jump the slider
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-fg-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-brand" /> Founders
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-fg-secondary" /> CCPS Investors
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-due" /> ESOP / Phantom
              </span>
              {groupTotals.obligations > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-late" /> RBF
                </span>
              )}
            </div>
          </div>

          <ExitWaterfallAreaChart
            points={curvePoints}
            selectedExitCr={exitCr}
            totalInvestedInr={totalInvestedInr}
            onSelectExitCr={(cr) => setExitCr(Math.round(cr))}
          />
        </div>
      </Card>

      {/* Kinetic Financial Odometers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">Founders Payout</p>
          <p className="mt-2 font-num text-2xl font-semibold text-accent">
            <KineticInrCompact value={groupTotals.founder} />
          </p>
          <p className="mt-1.5 text-xs font-num text-fg-muted">
            {fmtPct(result.exitEquityValueInr > 0 ? (groupTotals.founder / result.exitEquityValueInr) * 100 : 0, 1)} of proceeds
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">CCPS Investors Payout</p>
          <p className="mt-2 font-num text-2xl font-semibold text-fg">
            <KineticInrCompact value={groupTotals.investor} />
          </p>
          <p className="mt-1.5 text-xs font-num text-accent">
            {totalInvestedInr > 0 ? (
              <>
                <KineticMultiple value={investorMoic} /> blended MOIC
              </>
            ) : (
              "No investor capital recorded"
            )}
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">Implied Common Share</p>
          <p className="mt-2 font-num text-2xl font-semibold text-fg">
            <KineticPrice value={result.pricePerCommonShareInr} decimals={4} />
          </p>
          <p className="mt-1.5 text-xs font-num text-fg-muted">
            ESOP / Phantom: <KineticInrCompact value={groupTotals.employee} />
          </p>
        </Card>
        <Card className="p-6">
          <p className="text-xs font-medium text-fg-muted">Total Distributed</p>
          <p className="mt-2 font-num text-2xl font-semibold text-fg">
            <KineticInrCompact value={result.distributedInr} />
          </p>
          <p className="mt-1.5 text-xs font-num text-fg-muted">
            Residual: {fmtInr2(result.roundingResidualInr)}
          </p>
        </Card>
      </div>

      {result.warnings.length > 0 && (
        <div className="rounded-xl border border-line bg-surface-subtle/80 dark:bg-surface-subtle p-4 space-y-1">
          <p className="text-xs font-semibold flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 text-accent" /> Waterfall Notes
          </p>
          <ul className="list-disc pl-5 text-xs text-fg-secondary space-y-0.5">
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-line flex items-center justify-between">
          <h4 className="text-sm font-semibold tracking-tight">Payout Breakdown at {fmtInrCompact(result.exitEquityValueInr)}</h4>
          <span className="text-xs text-fg-muted">Rounded to INR paise</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-subtle font-medium text-xs text-fg-muted">
              <tr>
                <th className="px-6 py-3.5 font-medium">Stakeholder</th>
                <th className="px-3 py-3.5 font-medium">Series / Class</th>
                <th className="px-3 py-3.5 font-medium">Optimal Election / Treatment</th>
                <th className="px-3 py-3.5 font-medium text-right">Payout (INR)</th>
                <th className="px-6 py-3.5 font-medium text-right">% of Exit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {result.payouts.map((p, idx) => (
                <tr key={`${p.holder}-${p.series}-${idx}`} className="hover:bg-surface-subtle/80 dark:hover:bg-white/[0.025]">
                  <td className="px-6 py-3.5 font-medium">{p.holder}</td>
                  <td className="px-3 py-3.5 text-xs text-fg-muted">
                    {p.series} · {KIND_LABEL[p.kind] ?? p.kind}
                  </td>
                  <td className="px-3 py-3.5">
                    <Badge
                      tone={
                        p.treatment.includes("converts")
                          ? "emerald"
                          : p.treatment.includes("preference")
                            ? "violet"
                            : p.treatment.includes("obligation")
                              ? "rose"
                              : p.treatment.includes("out of the money")
                                ? "neutral"
                                : "blue"
                      }
                    >
                      {p.treatment}
                    </Badge>
                  </td>
                  <td className="px-3 py-3.5 text-right font-num text-xs font-semibold">{fmtInrCompact(p.amountInr)}</td>
                  <td className="px-6 py-3.5 text-right font-num text-xs text-fg-secondary">
                    {fmtPct(p.pctOfProceeds)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-line">
          <h4 className="text-sm font-semibold tracking-tight">Exit Scenarios Comparison Matrix</h4>
          <p className="text-xs text-fg-muted">Select a row to see its breakdown above.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-subtle font-medium text-xs text-fg-muted">
              <tr>
                <th className="px-6 py-3 font-medium">Exit Value</th>
                <th className="px-3 py-3 font-medium text-right">Common / Sh</th>
                <th className="px-3 py-3 font-medium text-right">Founders</th>
                <th className="px-3 py-3 font-medium text-right">Investors</th>
                <th className="px-3 py-3 font-medium text-right">Employees</th>
                <th className="px-6 py-3 font-medium w-44">Payout Split</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06] font-num">
              {scenarios.map((s) => {
                const denom = Math.max(1, s.exitValueInr);
                const selected = Math.round(s.exitValueInr / U.factor) === exitCr;
                return (
                  <tr
                    key={s.exitValueInr}
                    onClick={() => setExitCr(Math.round(s.exitValueInr / U.factor))}
                    className={`cursor-pointer transition-colors ${
                      selected
                        ? "bg-brand/8 dark:bg-brand/12"
                        : "hover:bg-surface-subtle/80 dark:hover:bg-white/[0.025]"
                    }`}
                  >
                    <td className="px-6 py-3 font-semibold">{fmtInrCompact(s.exitValueInr)}</td>
                    <td className="px-3 py-3 text-right text-fg-muted">{CUR}{s.pricePerCommonShareInr.toFixed(2)}</td>
                    <td className="px-3 py-3 text-right font-medium text-accent">
                      {fmtInrCompact(s.founderPayoutInr)}
                    </td>
                    <td className="px-3 py-3 text-right font-medium text-fg-secondary">
                      {fmtInrCompact(s.investorPayoutInr)}
                    </td>
                    <td className="px-3 py-3 text-right text-due dark:text-due">
                      {fmtInrCompact(s.employeeAdvisorPayoutInr)}
                    </td>
                    <td className="px-6 py-3">
                      <OwnershipSvgBar
                        height={8}
                        showLegend={false}
                        ariaLabel={`Exit split at ${fmtInrCompact(s.exitValueInr)}`}
                        segments={[
                          { label: "RBF", pct: (s.obligationsPaidInr / denom) * 100, color: "var(--late)" },
                          { label: "Investors", pct: (s.investorPayoutInr / denom) * 100, color: "var(--chart-2)" },
                          { label: "Founders", pct: (s.founderPayoutInr / denom) * 100, color: "var(--chart-1)" },
                          { label: "Employees", pct: (s.employeeAdvisorPayoutInr / denom) * 100, color: "var(--chart-3)" },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-6">
        <h4 className="text-xs font-medium text-fg-muted flex items-center gap-1.5 mb-2.5">
          <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
          Waterfall Calculation Assumptions &amp; Limitations
        </h4>
        <ul className="space-y-1.5 text-xs text-fg-secondary list-disc pl-5 leading-relaxed">
          {result.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
