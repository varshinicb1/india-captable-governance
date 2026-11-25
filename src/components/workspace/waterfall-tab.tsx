"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Layers } from "lucide-react";
import { exitWaterfall, exitWaterfallScenarios } from "@/lib/domain/waterfall";
import type { Instrument } from "@/lib/domain/types";
import type { StartupRow } from "@/lib/queries";
import { fmtInr2, fmtInrCompact, fmtPct, KIND_LABEL } from "@/lib/format";
import { Badge, Card, Field, Input } from "@/components/ui/primitives";

interface Props {
  startup: StartupRow;
  instruments: Instrument[];
}

const PRESETS_CR = [15, 50, 100, 250, 500, 1000];

export function WaterfallTab({ startup, instruments }: Props) {
  const defaultExitCr = Math.max(50, Math.round(((startup.latestValuationInr || 300_000_000) * 1.5) / 1e7));
  const [exitCr, setExitCr] = useState<number>(defaultExitCr);

  const result = useMemo(() => {
    return exitWaterfall(instruments, Math.max(0, exitCr) * 1e7);
  }, [instruments, exitCr]);

  const scenarios = useMemo(() => {
    const points = [...new Set([...PRESETS_CR, defaultExitCr])].sort((a, b) => a - b).map((cr) => cr * 1e7);
    return exitWaterfallScenarios(instruments, points);
  }, [instruments, defaultExitCr]);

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

  const totalExit = Math.max(1, result.exitEquityValueInr);

  return (
    <div className="space-y-6">
      {/* Exit Value Controls */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold tracking-tight flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
              Exit Waterfall &amp; Liquidation Preference Simulator
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Models senior/pari-passu CCPS preferences, participating vs non-participating caps, optimal conversion thresholds, in-the-money ESOPs, phantom settlements, and revenue-share obligations.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS_CR.map((cr) => (
              <button
                key={cr}
                type="button"
                onClick={() => setExitCr(cr)}
                className={`rounded-full px-3 py-1 text-xs font-medium tabular-nums transition cursor-pointer ${
                  exitCr === cr
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
                }`}
              >
                ₹{cr} Cr
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-end">
          <div className="md:col-span-2 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">Net Exit Equity Proceeds</span>
              <span className="text-sm font-semibold tabular-nums text-[#0071e3] dark:text-[#2997ff]">
                {fmtInrCompact(exitCr * 1e7)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Exit equity value in INR crores"
              min={0}
              max={1500}
              step={5}
              value={Math.min(1500, exitCr)}
              onChange={(e) => setExitCr(Number(e.target.value))}
              className="w-full accent-[#0071e3] cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-zinc-400 tabular-nums">
              <span>₹0</span>
              <span>₹250 Cr</span>
              <span>₹750 Cr</span>
              <span>₹1,500 Cr</span>
            </div>
          </div>
          <Field label="Exact Exit Value (₹ Crore)">
            <Input
              type="number"
              min={0}
              step={5}
              value={exitCr}
              onChange={(e) => setExitCr(Math.max(0, Number(e.target.value) || 0))}
            />
          </Field>
        </div>

        {/* Stacked Distribution Bar */}
        <div className="space-y-2 pt-2">
          <div className="h-4 w-full rounded-full overflow-hidden bg-zinc-100 dark:bg-zinc-800 flex">
            {groupTotals.obligations > 0 && (
              <div
                className="bg-rose-500 h-full transition-all"
                style={{ width: `${(groupTotals.obligations / totalExit) * 100}%` }}
                title={`RBF Obligations: ${fmtInrCompact(groupTotals.obligations)}`}
              />
            )}
            {groupTotals.investor > 0 && (
              <div
                className="bg-violet-500 h-full transition-all"
                style={{ width: `${(groupTotals.investor / totalExit) * 100}%` }}
                title={`Investors: ${fmtInrCompact(groupTotals.investor)}`}
              />
            )}
            {groupTotals.founder > 0 && (
              <div
                className="bg-[#0071e3] dark:bg-[#2997ff] h-full transition-all"
                style={{ width: `${(groupTotals.founder / totalExit) * 100}%` }}
                title={`Founders: ${fmtInrCompact(groupTotals.founder)}`}
              />
            )}
            {groupTotals.employee > 0 && (
              <div
                className="bg-emerald-500 h-full transition-all"
                style={{ width: `${(groupTotals.employee / totalExit) * 100}%` }}
                title={`Employees & Advisors: ${fmtInrCompact(groupTotals.employee)}`}
              />
            )}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0071e3] dark:bg-[#2997ff]" /> Founders {fmtInrCompact(groupTotals.founder)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-violet-500" /> Investors {fmtInrCompact(groupTotals.investor)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Employees / Phantom {fmtInrCompact(groupTotals.employee)}
            </span>
            {groupTotals.obligations > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> RBF Obligations {fmtInrCompact(groupTotals.obligations)}
              </span>
            )}
          </div>
        </div>
      </Card>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Implied Common Share Value</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">
            ₹{result.pricePerCommonShareInr.toFixed(4)}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Total Proceeds Distributed</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{fmtInrCompact(result.distributedInr)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Paise Rounding Residual</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{fmtInr2(result.roundingResidualInr)}</p>
        </Card>
      </div>

      {/* Warnings */}
      {result.warnings.length > 0 && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-1">
          <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5" /> Waterfall Notes
          </p>
          <ul className="list-disc pl-5 text-xs text-amber-800 dark:text-amber-200/90 space-y-0.5">
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Detailed Payouts Table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between">
          <h4 className="text-sm font-semibold tracking-tight">Payout Breakdown at {fmtInrCompact(result.exitEquityValueInr)}</h4>
          <span className="text-xs text-zinc-500">Rounded to INR paise</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="bg-zinc-50/80 dark:bg-zinc-900/50 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-5 py-3 font-medium">Stakeholder</th>
                <th className="px-3 py-3 font-medium">Series / Class</th>
                <th className="px-3 py-3 font-medium">Optimal Election / Treatment</th>
                <th className="px-3 py-3 font-medium text-right">Payout (INR)</th>
                <th className="px-5 py-3 font-medium text-right">% of Exit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
              {result.payouts.map((p, idx) => (
                <tr key={`${p.holder}-${p.series}-${idx}`} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-900/40">
                  <td className="px-5 py-3 font-medium">{p.holder}</td>
                  <td className="px-3 py-3 text-xs text-zinc-500">
                    {p.series} · {KIND_LABEL[p.kind] ?? p.kind}
                  </td>
                  <td className="px-3 py-3">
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
                  <td className="px-3 py-3 text-right font-semibold">{fmtInrCompact(p.amountInr)}</td>
                  <td className="px-5 py-3 text-right text-zinc-600 dark:text-zinc-300">{fmtPct(p.pctOfProceeds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Multi-Scenario Matrix */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-zinc-800/70">
          <h4 className="text-sm font-semibold tracking-tight">Exit Scenarios Comparison Matrix</h4>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Click any scenario row to inspect its detailed instrument-level breakdown above.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-zinc-50/80 dark:bg-zinc-900/50 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-5 py-2.5 font-medium">Exit Value</th>
                <th className="px-3 py-2.5 font-medium text-right">Common / Sh</th>
                <th className="px-3 py-2.5 font-medium text-right">Founders</th>
                <th className="px-3 py-2.5 font-medium text-right">Investors</th>
                <th className="px-3 py-2.5 font-medium text-right">Employees / Phantom</th>
                <th className="px-5 py-2.5 font-medium w-44">Visual Split</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
              {scenarios.map((s) => {
                const denom = Math.max(1, s.exitValueInr);
                const selected = Math.round(s.exitValueInr / 1e7) === exitCr;
                return (
                  <tr
                    key={s.exitValueInr}
                    onClick={() => setExitCr(Math.round(s.exitValueInr / 1e7))}
                    className={`cursor-pointer transition-colors ${
                      selected
                        ? "bg-sky-50/70 dark:bg-sky-950/40"
                        : "hover:bg-zinc-50/80 dark:hover:bg-zinc-900/40"
                    }`}
                  >
                    <td className="px-5 py-2.5 font-semibold">{fmtInrCompact(s.exitValueInr)}</td>
                    <td className="px-3 py-2.5 text-right text-zinc-500">₹{s.pricePerCommonShareInr.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right font-medium text-[#0071e3] dark:text-[#2997ff]">{fmtInrCompact(s.founderPayoutInr)}</td>
                    <td className="px-3 py-2.5 text-right font-medium text-violet-600 dark:text-violet-400">{fmtInrCompact(s.investorPayoutInr)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-600 dark:text-emerald-400">{fmtInrCompact(s.employeeAdvisorPayoutInr)}</td>
                    <td className="px-5 py-2.5">
                      <div className="h-2.5 w-full rounded-full overflow-hidden bg-zinc-100 dark:bg-zinc-800 flex">
                        <div className="bg-rose-500 h-full" style={{ width: `${(s.obligationsPaidInr / denom) * 100}%` }} />
                        <div className="bg-violet-500 h-full" style={{ width: `${(s.investorPayoutInr / denom) * 100}%` }} />
                        <div className="bg-[#0071e3] dark:bg-[#2997ff] h-full" style={{ width: `${(s.founderPayoutInr / denom) * 100}%` }} />
                        <div className="bg-emerald-500 h-full" style={{ width: `${(s.employeeAdvisorPayoutInr / denom) * 100}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Explicit Assumptions */}
      <Card className="p-5">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 mb-2.5">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
          Waterfall Calculation Assumptions &amp; Limitations
        </h4>
        <ul className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-300 list-disc pl-5 leading-relaxed">
          {result.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
