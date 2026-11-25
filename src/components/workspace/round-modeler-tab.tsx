"use client";

import { useMemo, useState } from "react";
import { AlertCircle, ArrowRightLeft, Calculator, CheckCircle2 } from "lucide-react";
import { modelRound, type PoolTiming } from "@/lib/domain/round";
import type { Instrument } from "@/lib/domain/types";
import type { StartupRow } from "@/lib/queries";
import { fmtInr2, fmtInrCompact, fmtNum, fmtPct, HOLDER_TYPE_LABEL } from "@/lib/format";
import { Badge, Card, Field, Input, NoticeBanner } from "@/components/ui/primitives";

interface Props {
  startup: StartupRow;
  instruments: Instrument[];
}

export function RoundModelerTab({ startup, instruments }: Props) {
  const defaultPreCr = Math.max(10, Math.round((startup.latestValuationInr || 300_000_000) / 1e7));
  const [preMoneyCr, setPreMoneyCr] = useState<number>(defaultPreCr);
  const [investmentCr, setInvestmentCr] = useState<number>(Math.max(5, Math.round(defaultPreCr * 0.25)));
  const [targetPoolPct, setTargetPoolPct] = useState<number>(10);
  const [poolTiming, setPoolTiming] = useState<PoolTiming>("pre_money");
  const [convertNotes, setConvertNotes] = useState<boolean>(true);
  const [investorName, setInvestorName] = useState<string>("Deccan Growth Ventures (synthetic)");
  const [seriesLabel, setSeriesLabel] = useState<string>("Series A CCPS");

  const { result, altResult, error } = useMemo(() => {
    try {
      const baseInput = {
        preMoneyInr: Math.max(0.1, preMoneyCr) * 1e7,
        investmentInr: Math.max(0, investmentCr) * 1e7,
        targetPoolPct: Math.min(49, Math.max(0, targetPoolPct)),
        investorName,
        seriesLabel,
        convertNotes,
      };
      const primary = modelRound(instruments, { ...baseInput, poolTiming });
      const alternate = modelRound(instruments, {
        ...baseInput,
        poolTiming: poolTiming === "pre_money" ? "post_money" : "pre_money",
      });
      return { result: primary, altResult: alternate, error: null };
    } catch (err) {
      return { result: null, altResult: null, error: err instanceof Error ? err.message : "Invalid inputs" };
    }
  }, [instruments, preMoneyCr, investmentCr, targetPoolPct, poolTiming, convertNotes, investorName, seriesLabel]);

  const founderComparison = useMemo(() => {
    if (!result || !altResult) return null;
    const sumFounders = (r: typeof result) =>
      r.holdings.filter((h) => h.holderType === "founder").reduce((a, h) => a + h.afterPct, 0);
    const currentFounderPct = sumFounders(result);
    const altFounderPct = sumFounders(altResult);
    return {
      currentFounderPct,
      altFounderPct,
      diffPts: currentFounderPct - altFounderPct,
    };
  }, [result, altResult]);

  const exceedsAuthorised = result ? result.postFd > startup.authorisedShares : false;

  return (
    <div className="space-y-6">
      {/* Controls Card */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold tracking-tight flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
              Priced Round &amp; ESOP Shuffle Modeler
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Simulate pre/post-money valuation, pre-money vs post-money ESOP pool expansion, and CCD / iSAFE note conversion.
            </p>
          </div>

          {/* Pre-money vs Post-money ESOP shuffle toggle */}
          <div className="inline-flex rounded-full bg-zinc-100 dark:bg-zinc-900 p-1 border border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setPoolTiming("pre_money")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                poolTiming === "pre_money"
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900"
              }`}
            >
              Pre-Money ESOP Shuffle
            </button>
            <button
              type="button"
              onClick={() => setPoolTiming("post_money")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                poolTiming === "post_money"
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900"
              }`}
            >
              Post-Money ESOP Expansion
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="Pre-Money Valuation (₹ Crore)" hint={`= ${fmtInrCompact(preMoneyCr * 1e7)}`}>
            <Input
              type="number"
              min={1}
              step={1}
              value={preMoneyCr}
              onChange={(e) => setPreMoneyCr(Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="New Investment Raised (₹ Crore)" hint={`= ${fmtInrCompact(investmentCr * 1e7)}`}>
            <Input
              type="number"
              min={0}
              step={1}
              value={investmentCr}
              onChange={(e) => setInvestmentCr(Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Target Post-Money Unallocated Pool (%)" hint="0% = no top-up">
            <Input
              type="number"
              min={0}
              max={45}
              step={0.5}
              value={targetPoolPct}
              onChange={(e) => setTargetPoolPct(Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Lead Investor Name (Synthetic)">
            <Input value={investorName} onChange={(e) => setInvestorName(e.target.value)} />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/70">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={convertNotes}
                onChange={(e) => setConvertNotes(e.target.checked)}
                className="rounded border-zinc-300"
              />
              Convert outstanding CCDs &amp; iSAFE notes in this round
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500">Series:</span>
              <input
                value={seriesLabel}
                onChange={(e) => setSeriesLabel(e.target.value)}
                className="w-36 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent px-2 py-1 text-xs"
              />
            </div>
          </div>

          {founderComparison && result && result.poolTopUpShares > 0 && (
            <div className="inline-flex items-center gap-2 rounded-full bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800/60 px-3.5 py-1 text-xs text-sky-800 dark:text-sky-200">
              <ArrowRightLeft className="h-3.5 w-3.5 shrink-0" />
              <span className="tabular-nums">
                {poolTiming === "pre_money"
                  ? `Pre-money shuffle costs founders ${Math.abs(founderComparison.diffPts).toFixed(2)} pts vs post-money expansion`
                  : `Post-money expansion saves founders +${founderComparison.diffPts.toFixed(2)} pts vs pre-money shuffle`}
              </span>
            </div>
          )}
        </div>
      </Card>

      {error && (
        <NoticeBanner tone="rose" title="Invalid Model Parameters">
          {error}
        </NoticeBanner>
      )}

      {result && (
        <>
          {exceedsAuthorised && (
            <NoticeBanner tone="amber" title="Authorised Share Capital Exceeded — Form SH-7 Likely Required">
              Post-round fully diluted shares ({fmtNum(result.postFd)}) exceed current authorised capital ({fmtNum(startup.authorisedShares)} shares). A shareholders&rsquo; resolution to increase authorised capital and an MCA Form SH-7 filing will typically be required prior to allotment — confirm with a qualified CS.
            </NoticeBanner>
          )}

          {/* Output KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Issue Price / Share</p>
              <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">₹{result.pricePerShareInr.toFixed(4)}</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                Pre-FD denom: {fmtNum(result.preFd)} shares
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Headline / Implied Post-Money</p>
              <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{fmtInrCompact(result.postMoneyInr)}</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                Implied: {fmtInrCompact(result.impliedPostMoneyInr)}
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">New Investor Allocation</p>
              <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{fmtPct(result.investorPct)}</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {fmtNum(result.newInvestorShares)} whole shares
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Post-Round Unallocated ESOP</p>
              <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{fmtPct(result.poolPctPost)}</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                +{fmtNum(result.poolTopUpShares)} top-up ({poolTiming === "pre_money" ? "pre-money" : "post-money"})
              </p>
            </Card>
          </div>

          {/* Warnings */}
          {result.warnings.length > 0 && (
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-1">
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5" /> Model Notes &amp; Edge-Case Warnings
              </p>
              <ul className="list-disc pl-5 text-xs text-amber-800 dark:text-amber-200/90 space-y-0.5">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Converted Notes Breakdown */}
          {result.convertedNotes.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between">
                <h4 className="text-sm font-semibold tracking-tight">Converting CCDs &amp; iSAFE Notes</h4>
                <Badge tone="amber">{result.convertedNotes.length} converted</Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-zinc-50/80 dark:bg-zinc-900/50 text-[11px] uppercase tracking-wider text-zinc-500">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Note Holder</th>
                      <th className="px-3 py-2.5 font-medium">Instrument</th>
                      <th className="px-3 py-2.5 font-medium text-right">Amount Converted (incl. interest)</th>
                      <th className="px-3 py-2.5 font-medium">Conversion Basis</th>
                      <th className="px-3 py-2.5 font-medium text-right">Conv. Price</th>
                      <th className="px-5 py-2.5 font-medium text-right">Shares Issued</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
                    {result.convertedNotes.map((c) => (
                      <tr key={c.id}>
                        <td className="px-5 py-2.5 font-medium">{c.holder}</td>
                        <td className="px-3 py-2.5 uppercase">{c.kind}</td>
                        <td className="px-3 py-2.5 text-right">{fmtInr2(c.amountConvertedInr)}</td>
                        <td className="px-3 py-2.5">
                          <Badge tone="blue">{c.basis}</Badge>
                        </td>
                        <td className="px-3 py-2.5 text-right">₹{c.conversionPriceInr.toFixed(4)}</td>
                        <td className="px-5 py-2.5 text-right font-semibold">{fmtNum(c.sharesIssued)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Before vs After Ownership Table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between">
              <h4 className="text-sm font-semibold tracking-tight">Before vs. After Round Dilution Schedule</h4>
              <span className="text-xs text-zinc-500 tabular-nums">Post-FD Total: {fmtNum(result.postFd)} shares</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead className="bg-zinc-50/80 dark:bg-zinc-900/50 text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Stakeholder</th>
                    <th className="px-3 py-3 font-medium">Role</th>
                    <th className="px-3 py-3 font-medium text-right">Before Shares</th>
                    <th className="px-3 py-3 font-medium text-right">Before %</th>
                    <th className="px-3 py-3 font-medium text-right">After Shares</th>
                    <th className="px-3 py-3 font-medium text-right">After %</th>
                    <th className="px-5 py-3 font-medium text-right">Change (pts)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
                  {result.holdings.map((h) => (
                    <tr key={`${h.holder}-${h.holderType}`} className="hover:bg-zinc-50/60 dark:hover:bg-zinc-900/40">
                      <td className="px-5 py-3 font-medium">{h.holder}</td>
                      <td className="px-3 py-3 text-xs text-zinc-500">{HOLDER_TYPE_LABEL[h.holderType] ?? h.holderType}</td>
                      <td className="px-3 py-3 text-right text-zinc-500">{fmtNum(h.beforeShares)}</td>
                      <td className="px-3 py-3 text-right text-zinc-500">{fmtPct(h.beforePct)}</td>
                      <td className="px-3 py-3 text-right font-medium">{fmtNum(h.afterShares)}</td>
                      <td className="px-3 py-3 text-right font-semibold">{fmtPct(h.afterPct)}</td>
                      <td
                        className={`px-5 py-3 text-right font-medium ${
                          h.dilutionPts > 0.005
                            ? "text-emerald-600 dark:text-emerald-400"
                            : h.dilutionPts < -0.005
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-zinc-400"
                        }`}
                      >
                        {h.dilutionPts > 0 ? "+" : ""}
                        {h.dilutionPts.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Explicit Calculation Assumptions */}
          <Card className="p-5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 mb-2.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              Explicit Rounding Rules &amp; Model Assumptions (Converged in {result.iterations + 1} iterations)
            </h4>
            <ul className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-300 list-disc pl-5 leading-relaxed">
              {result.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
