"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { AlertCircle, ArrowRightLeft, Calculator, CheckCircle2 } from "lucide-react";
import { modelRound, type PoolTiming } from "@/lib/domain/round";
import type { Instrument } from "@/lib/domain/types";
import type { StartupRow } from "@/lib/queries";
import { fmtInr2, fmtInrCompact, fmtNum, fmtPct, HOLDER_TYPE_LABEL } from "@/lib/format";
import { Badge, Card, Field, Input, NoticeBanner } from "@/components/ui/primitives";
import { DilutionBarChart } from "@/components/ui/equity-charts";
import { KineticInrCompact, KineticInt, KineticPct, KineticPrice } from "@/components/ui/kinetic-number";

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
    const sumFoundersAfter = (r: typeof result) =>
      r.holdings.filter((h) => h.holderType === "founder").reduce((a, h) => a + h.afterPct, 0);
    const sumFoundersBefore = (r: typeof result) =>
      r.holdings.filter((h) => h.holderType === "founder").reduce((a, h) => a + h.beforePct, 0);
    const beforeFounderPct = sumFoundersBefore(result);
    const currentFounderPct = sumFoundersAfter(result);
    const altFounderPct = sumFoundersAfter(altResult);
    const effectiveDilutionPct = beforeFounderPct > 0 ? ((beforeFounderPct - currentFounderPct) / beforeFounderPct) * 100 : 0;
    return {
      beforeFounderPct,
      currentFounderPct,
      altFounderPct,
      diffPts: currentFounderPct - altFounderPct,
      founderPtsChange: currentFounderPct - beforeFounderPct,
      effectiveDilutionPct,
    };
  }, [result, altResult]);

  const exceedsAuthorised = result ? result.postFd > startup.authorisedShares : false;

  return (
    <div className="space-y-6">
      {/* Controls Card */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0] flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
              Priced Round &amp; ESOP Shuffle Modeler
            </h2>
            <p className="text-xs text-[#787670] dark:text-[#8c96a2] mt-0.5">
              Compare pre-money vs. post-money ESOP pool expansion alongside automatic CCD &amp; iSAFE note conversion.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-1 border border-black/[0.06] dark:border-white/[0.07]">
            {(
              [
                { id: "pre_money", label: "Pre-Money Shuffle" },
                { id: "post_money", label: "Post-Money Expansion" },
              ] as const
            ).map((opt) => {
              const active = poolTiming === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPoolTiming(opt.id)}
                  className={`relative rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active ? "text-[#141413] dark:text-[#f5f4f0]" : "text-[#6b6963] dark:text-[#8c96a2]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="round-pool-timing-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white dark:bg-[#1a2029] shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="Pre-Money Valuation (₹ Cr)" hint={`= ${fmtInrCompact(preMoneyCr * 1e7)}`}>
            <Input type="number" min={1} step={1} value={preMoneyCr} onChange={(e) => setPreMoneyCr(Number(e.target.value) || 0)} />
          </Field>
          <Field label="New Investment Raised (₹ Cr)" hint={`= ${fmtInrCompact(investmentCr * 1e7)}`}>
            <Input type="number" min={0} step={1} value={investmentCr} onChange={(e) => setInvestmentCr(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Target Unallocated ESOP (%)" hint="0% = no top-up">
            <Input type="number" min={0} max={45} step={0.5} value={targetPoolPct} onChange={(e) => setTargetPoolPct(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Lead Investor (Synthetic)">
            <Input value={investorName} onChange={(e) => setInvestorName(e.target.value)} />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3b3a36] dark:text-[#c7cdd6] cursor-pointer">
              <input
                type="checkbox"
                checked={convertNotes}
                onChange={(e) => setConvertNotes(e.target.checked)}
                className="rounded border-black/20 accent-[#0f766e]"
              />
              Convert outstanding CCDs &amp; iSAFE notes
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#787670]">Series:</span>
              <input
                value={seriesLabel}
                onChange={(e) => setSeriesLabel(e.target.value)}
                className="w-36 rounded-lg border border-black/[0.1] dark:border-white/[0.1] bg-transparent px-2.5 py-1 text-xs"
              />
            </div>
          </div>

          {founderComparison && result && result.poolTopUpShares > 0 && (
            <div className="inline-flex items-center gap-2 rounded-full bg-[#0f766e]/10 dark:bg-[#14b8a6]/15 px-3.5 py-1 text-xs text-[#0f766e] dark:text-[#2dd4bf] font-num">
              <ArrowRightLeft className="h-3.5 w-3.5 shrink-0" />
              <span>
                {poolTiming === "pre_money" ? (
                  <>
                    Pre-money shuffle costs founders{" "}
                    <KineticPct value={Math.abs(founderComparison.diffPts)} decimals={2} className="font-semibold" /> vs post-money
                  </>
                ) : (
                  <>
                    Post-money expansion preserves{" "}
                    <KineticPct value={founderComparison.diffPts} decimals={2} sign className="font-semibold" /> for founders
                  </>
                )}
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
            <NoticeBanner tone="amber" title="Authorised Share Capital Headroom Exceeded — Review Form SH-7">
              Post-round fully diluted shares ({fmtNum(result.postFd)}) exceed authorised capital ({fmtNum(startup.authorisedShares)}). A shareholders&rsquo; resolution and MCA Form SH-7 filing are typically required prior to allotment — verify with a qualified CS.
            </NoticeBanner>
          )}

          {/* Kinetic Financial Odometers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">Issue Price / Share</p>
              <p className="mt-2 font-num text-2xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
                <KineticPrice value={result.pricePerShareInr} decimals={4} />
              </p>
              <p className="mt-1.5 text-xs font-num text-[#787670]">
                Pre-FD: <KineticInt value={result.preFd} />
              </p>
            </Card>
            <Card className="p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">Headline / Implied Post</p>
              <p className="mt-2 font-num text-2xl font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                <KineticInrCompact value={result.postMoneyInr} />
              </p>
              <p className="mt-1.5 text-xs font-num text-[#787670]">
                Implied: <KineticInrCompact value={result.impliedPostMoneyInr} />
              </p>
            </Card>
            <Card className="p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">New Investor Stake</p>
              <p className="mt-2 font-num text-2xl font-semibold text-[#141413] dark:text-[#f5f4f0]">
                <KineticPct value={result.investorPct} />
              </p>
              <p className="mt-1.5 text-xs font-num text-[#787670]">
                <KineticInt value={result.newInvestorShares} /> whole shares
              </p>
            </Card>
            <Card className="p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670]">
                {founderComparison ? "Founder Dilution / Pool" : "Post-Round ESOP Pool"}
              </p>
              <p className="mt-2 font-num text-2xl font-semibold text-rose-600 dark:text-rose-400">
                {founderComparison ? (
                  <KineticPct value={founderComparison.founderPtsChange} sign />
                ) : (
                  <KineticPct value={result.poolPctPost} />
                )}
              </p>
              <p className="mt-1.5 text-xs font-num text-[#787670]">
                ESOP <KineticPct value={result.poolPctPost} decimals={1} /> (+<KineticInt value={result.poolTopUpShares} /> {poolTiming === "pre_money" ? "pre" : "post"})
              </p>
            </Card>
          </div>

          {/* Interactive Recharts Before/After Dilution BarChart */}
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0]">
                  Pre-Round vs. Post-Round Ownership Dilution
                </h3>
                <p className="text-xs text-[#787670] dark:text-[#8c96a2] mt-0.5">
                  Hover any stakeholder bar to inspect exact pre-money vs. post-money ownership shifts and ESOP shuffle impact.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[#52514c] dark:text-[#a8b0ba]">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#94a3b8]" />
                  Pre-Round %
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#52514c] dark:text-[#a8b0ba]">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#0f766e]" />
                  Post-Round %
                </span>
              </div>
            </div>
            <DilutionBarChart rows={result.holdings} />
          </Card>

          {result.warnings.length > 0 && (
            <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-[#f3f1ec]/80 dark:bg-[#141820] p-4 space-y-1">
              <p className="text-xs font-semibold flex items-center gap-1.5 text-[#141413] dark:text-[#f5f4f0]">
                <AlertCircle className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#14b8a6]" /> Model Notes &amp; Edge Cases
              </p>
              <ul className="list-disc pl-5 text-xs text-[#52514c] dark:text-[#98a1ab] space-y-0.5">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {result.convertedNotes.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between">
                <h4 className="text-sm font-semibold tracking-tight">Converting CCDs &amp; iSAFE Notes</h4>
                <Badge tone="blue">{result.convertedNotes.length} converted</Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f8f7f4] dark:bg-[#0e1116] text-[11px] uppercase tracking-[0.08em] text-[#787670]">
                    <tr>
                      <th className="px-6 py-3 font-medium">Note Holder</th>
                      <th className="px-3 py-3 font-medium">Instrument</th>
                      <th className="px-3 py-3 font-medium text-right">Amount Converted</th>
                      <th className="px-3 py-3 font-medium">Basis</th>
                      <th className="px-3 py-3 font-medium text-right">Conv. Price</th>
                      <th className="px-6 py-3 font-medium text-right">Shares Issued</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06] font-num">
                    {result.convertedNotes.map((c) => (
                      <tr key={c.id}>
                        <td className="px-6 py-3 font-sans font-medium">{c.holder}</td>
                        <td className="px-3 py-3 uppercase">{c.kind}</td>
                        <td className="px-3 py-3 text-right">{fmtInr2(c.amountConvertedInr)}</td>
                        <td className="px-3 py-3 font-sans">
                          <Badge tone="blue">{c.basis}</Badge>
                        </td>
                        <td className="px-3 py-3 text-right">₹{c.conversionPriceInr.toFixed(4)}</td>
                        <td className="px-6 py-3 text-right font-semibold">{fmtNum(c.sharesIssued)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Card className="overflow-hidden">
            <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between">
              <h4 className="text-sm font-semibold tracking-tight">Before vs. After Dilution Schedule</h4>
              <span className="text-xs font-num text-[#787670]">Post-FD: {fmtNum(result.postFd)} shares</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f8f7f4] dark:bg-[#0e1116] text-[11px] uppercase tracking-[0.08em] text-[#787670]">
                  <tr>
                    <th className="px-6 py-3.5 font-medium">Stakeholder</th>
                    <th className="px-3 py-3.5 font-medium">Role</th>
                    <th className="px-3 py-3.5 font-medium text-right">Before Shares</th>
                    <th className="px-3 py-3.5 font-medium text-right">Before %</th>
                    <th className="px-3 py-3.5 font-medium text-right">After Shares</th>
                    <th className="px-3 py-3.5 font-medium text-right">After %</th>
                    <th className="px-6 py-3.5 font-medium text-right">Delta (pts)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {result.holdings.map((h) => (
                    <tr key={`${h.holder}-${h.holderType}`} className="hover:bg-[#f8f7f4]/80 dark:hover:bg-white/[0.025]">
                      <td className="px-6 py-3.5 font-medium">{h.holder}</td>
                      <td className="px-3 py-3.5 text-xs text-[#787670]">{HOLDER_TYPE_LABEL[h.holderType] ?? h.holderType}</td>
                      <td className="px-3 py-3.5 text-right font-num text-xs text-[#787670]">{fmtNum(h.beforeShares)}</td>
                      <td className="px-3 py-3.5 text-right font-num text-xs text-[#787670]">{fmtPct(h.beforePct)}</td>
                      <td className="px-3 py-3.5 text-right font-num text-xs font-medium">{fmtNum(h.afterShares)}</td>
                      <td className="px-3 py-3.5 text-right font-num text-xs font-semibold">{fmtPct(h.afterPct)}</td>
                      <td
                        className={`px-6 py-3.5 text-right font-num text-xs font-medium ${
                          h.dilutionPts > 0.005
                            ? "text-[#0f766e] dark:text-[#2dd4bf]"
                            : h.dilutionPts < -0.005
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-[#8c8a84]"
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

          <Card className="p-6">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] flex items-center gap-1.5 mb-2.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#14b8a6]" />
              Explicit Rounding Rules &amp; Model Assumptions ({result.iterations + 1} iterations)
            </h4>
            <ul className="space-y-1.5 text-xs text-[#52514c] dark:text-[#98a1ab] list-disc pl-5 leading-relaxed">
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
