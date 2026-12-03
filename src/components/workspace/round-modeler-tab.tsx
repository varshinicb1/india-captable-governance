"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { AlertCircle, ArrowRightLeft, Calculator, CheckCircle2 } from "lucide-react";
import { modelRound, type PoolTiming } from "@/lib/domain/round";
import type { Instrument } from "@/lib/domain/types";
import type { StartupRow } from "@/lib/queries";
import { fmtInr2, fmtInrCompact, fmtNum, fmtPct, HOLDER_TYPE_LABEL } from "@/lib/format";
import { Badge, Card, Field, Input, NoticeBanner } from "@/components/ui/primitives";
import { DilutionBarChart } from "@/components/ui/equity-charts-lazy";
import { KineticInrCompact, KineticInt, KineticPct, KineticPrice } from "@/components/ui/kinetic-number";
import dynamic from "next/dynamic";
import type { ScenarioInputs } from "@/components/capital/saved-scenarios";
import { useMoney } from "@/jurisdictions/react";

// Saved scenarios load in the browser only, so they stay out of the Worker bundle.
const SavedScenarios = dynamic(() => import("@/components/capital/saved-scenarios"), { ssr: false });

interface Props {
  startup: StartupRow;
  instruments: Instrument[];
}

export function RoundModelerTab({ startup, instruments }: Props) {
  const { money2: fmtInr2, compact: fmtInrCompact, number: fmtNum, symbol: CUR, unit: U } = useMoney();
  const defaultPreCr = Math.max(10, Math.round((startup.latestValuationInr || 300_000_000) / U.factor));
  const [preMoneyCr, setPreMoneyCr] = useState<number>(defaultPreCr);
  const [investmentCr, setInvestmentCr] = useState<number>(Math.max(5, Math.round(defaultPreCr * 0.25)));
  const [targetPoolPct, setTargetPoolPct] = useState<number>(10);
  const [poolTiming, setPoolTiming] = useState<PoolTiming>("pre_money");
  const [convertNotes, setConvertNotes] = useState<boolean>(true);
  const [investorName, setInvestorName] = useState<string>("Lead investor");
  const [seriesLabel, setSeriesLabel] = useState<string>("Series A CCPS");

  const { result, altResult, error } = useMemo(() => {
    try {
      const baseInput = {
        preMoneyInr: Math.max(0.1, preMoneyCr) * U.factor,
        investmentInr: Math.max(0, investmentCr) * U.factor,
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
  }, [instruments, preMoneyCr, investmentCr, targetPoolPct, poolTiming, convertNotes, investorName, seriesLabel, U.factor]);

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
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg flex items-center gap-2">
              <Calculator className="h-4 w-4 text-accent" />
              Priced Round &amp; ESOP Shuffle Modeler
            </h2>
            <p className="text-xs text-fg-muted mt-0.5">
              Compare pre-money vs. post-money ESOP pool expansion alongside automatic CCD &amp; iSAFE note conversion.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-1 border border-line">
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
                    active ? "text-fg" : "text-fg-muted"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="round-pool-timing-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-surface shadow-2xs"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <Field label={`Pre-Money Valuation (${CUR} ${U.short})`} hint={`= ${fmtInrCompact(preMoneyCr * U.factor)}`}>
            <Input type="number" min={1} step={1} value={preMoneyCr} onChange={(e) => setPreMoneyCr(Number(e.target.value) || 0)} />
          </Field>
          <Field label={`New Investment Raised (${CUR} ${U.short})`} hint={`= ${fmtInrCompact(investmentCr * U.factor)}`}>
            <Input type="number" min={0} step={1} value={investmentCr} onChange={(e) => setInvestmentCr(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Target Unallocated ESOP (%)" hint="0% = no top-up">
            <Input type="number" min={0} max={45} step={0.5} value={targetPoolPct} onChange={(e) => setTargetPoolPct(Number(e.target.value) || 0)} />
          </Field>
          <Field label="Lead Investor">
            <Input value={investorName} onChange={(e) => setInvestorName(e.target.value)} />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-line">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-fg-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={convertNotes}
                onChange={(e) => setConvertNotes(e.target.checked)}
                className="rounded border-line-strong accent-brand"
              />
              Convert outstanding CCDs &amp; iSAFE notes
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-fg-muted">Series:</span>
              <input
                value={seriesLabel}
                onChange={(e) => setSeriesLabel(e.target.value)}
                className="w-36 rounded-lg border border-line bg-transparent px-2.5 py-1 text-xs"
              />
            </div>
          </div>

          {founderComparison && result && result.poolTopUpShares > 0 && (
            <div className="inline-flex items-center gap-2 rounded-full bg-brand/10 dark:bg-brand/15 px-3.5 py-1 text-xs text-accent font-num">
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

      <SavedScenarios
        slug={startup.slug}
        instruments={instruments}
        current={{ preMoneyCr, investmentCr, targetPoolPct, poolTiming, convertNotes, investorName, seriesLabel }}
        onLoad={(s: ScenarioInputs) => {
          setPreMoneyCr(s.preMoneyCr);
          setInvestmentCr(s.investmentCr);
          setTargetPoolPct(s.targetPoolPct);
          setPoolTiming(s.poolTiming);
          setConvertNotes(s.convertNotes);
          setInvestorName(s.investorName);
          setSeriesLabel(s.seriesLabel);
        }}
      />

      {error && (
        <NoticeBanner tone="rose" title="Check the inputs">
          {error}
        </NoticeBanner>
      )}

      {result && (
        <>
          {exceedsAuthorised && (
            <NoticeBanner tone="amber" title="Authorised capital exceeded: review Form SH-7">
              Post-round fully diluted shares ({fmtNum(result.postFd)}) exceed authorised capital ({fmtNum(startup.authorisedShares)}). A shareholders&rsquo; resolution and MCA Form SH-7 filing are typically required prior to allotment — verify with a qualified CS.
            </NoticeBanner>
          )}

          {/* Kinetic Financial Odometers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <Card className="p-6">
              <p className="text-xs font-medium text-fg-muted">Issue Price / Share</p>
              <p className="mt-2 font-num text-2xl font-semibold text-fg">
                <KineticPrice value={result.pricePerShareInr} decimals={4} />
              </p>
              <p className="mt-1.5 text-xs font-num text-fg-muted">
                Pre-FD: <KineticInt value={result.preFd} />
              </p>
            </Card>
            <Card className="p-6">
              <p className="text-xs font-medium text-fg-muted">Headline / Implied Post</p>
              <p className="mt-2 font-num text-2xl font-semibold text-accent">
                <KineticInrCompact value={result.postMoneyInr} />
              </p>
              <p className="mt-1.5 text-xs font-num text-fg-muted">
                Implied: <KineticInrCompact value={result.impliedPostMoneyInr} />
              </p>
            </Card>
            <Card className="p-6">
              <p className="text-xs font-medium text-fg-muted">New Investor Stake</p>
              <p className="mt-2 font-num text-2xl font-semibold text-fg">
                <KineticPct value={result.investorPct} />
              </p>
              <p className="mt-1.5 text-xs font-num text-fg-muted">
                <KineticInt value={result.newInvestorShares} /> whole shares
              </p>
            </Card>
            <Card className="p-6">
              <p className="text-xs font-medium text-fg-muted">
                {founderComparison ? "Founder Dilution / Pool" : "Post-Round ESOP Pool"}
              </p>
              <p className="mt-2 font-num text-2xl font-semibold text-late dark:text-late">
                {founderComparison ? (
                  <KineticPct value={founderComparison.founderPtsChange} sign />
                ) : (
                  <KineticPct value={result.poolPctPost} />
                )}
              </p>
              <p className="mt-1.5 text-xs font-num text-fg-muted">
                ESOP <KineticPct value={result.poolPctPost} decimals={1} /> (+<KineticInt value={result.poolTopUpShares} /> {poolTiming === "pre_money" ? "pre" : "post"})
              </p>
            </Card>
          </div>

          {/* Interactive Recharts Before/After Dilution BarChart */}
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold tracking-[-0.015em] text-fg">
                  Ownership before and after the round
                </h3>
                <p className="text-xs text-fg-muted mt-0.5">
                  Hover a bar to see each holder&rsquo;s ownership before and after the round, including the ESOP top-up.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 text-fg-secondary">
                  <span className="h-2.5 w-2.5 rounded-xs bg-fg-muted" />
                  Pre-Round %
                </span>
                <span className="inline-flex items-center gap-1.5 text-fg-secondary">
                  <span className="h-2.5 w-2.5 rounded-xs bg-brand" />
                  Post-Round %
                </span>
              </div>
            </div>
            <DilutionBarChart rows={result.holdings} />
          </Card>

          {result.warnings.length > 0 && (
            <div className="rounded-xl border border-line bg-surface-subtle/80 dark:bg-surface-subtle p-4 space-y-1">
              <p className="text-xs font-semibold flex items-center gap-1.5 text-fg">
                <AlertCircle className="h-3.5 w-3.5 text-accent" /> Model Notes &amp; Edge Cases
              </p>
              <ul className="list-disc pl-5 text-xs text-fg-secondary space-y-0.5">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {result.convertedNotes.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-6 py-4 border-b border-line flex items-center justify-between">
                <h4 className="text-sm font-semibold tracking-tight">Converting CCDs &amp; iSAFE Notes</h4>
                <Badge tone="blue">{result.convertedNotes.length} converted</Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-subtle font-medium text-xs text-fg-muted">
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
                        <td className="px-3 py-3 text-right">{CUR}{c.conversionPriceInr.toFixed(4)}</td>
                        <td className="px-6 py-3 text-right font-semibold">{fmtNum(c.sharesIssued)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Card className="overflow-hidden">
            <div className="px-6 py-4 border-b border-line flex items-center justify-between">
              <h4 className="text-sm font-semibold tracking-tight">Dilution schedule</h4>
              <span className="text-xs font-num text-fg-muted">Post-FD: {fmtNum(result.postFd)} shares</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-subtle font-medium text-xs text-fg-muted">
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
                    <tr key={`${h.holder}-${h.holderType}`} className="hover:bg-surface-subtle/80 dark:hover:bg-white/[0.025]">
                      <td className="px-6 py-3.5 font-medium">{h.holder}</td>
                      <td className="px-3 py-3.5 text-xs text-fg-muted">{HOLDER_TYPE_LABEL[h.holderType] ?? h.holderType}</td>
                      <td className="px-3 py-3.5 text-right font-num text-xs text-fg-muted">{fmtNum(h.beforeShares)}</td>
                      <td className="px-3 py-3.5 text-right font-num text-xs text-fg-muted">{fmtPct(h.beforePct)}</td>
                      <td className="px-3 py-3.5 text-right font-num text-xs font-medium">{fmtNum(h.afterShares)}</td>
                      <td className="px-3 py-3.5 text-right font-num text-xs font-semibold">{fmtPct(h.afterPct)}</td>
                      <td
                        className={`px-6 py-3.5 text-right font-num text-xs font-medium ${
                          h.dilutionPts > 0.005
                            ? "text-accent"
                            : h.dilutionPts < -0.005
                              ? "text-late dark:text-late"
                              : "text-fg-muted"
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
            <h4 className="text-xs font-medium text-fg-muted flex items-center gap-1.5 mb-2.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
              Explicit Rounding Rules &amp; Model Assumptions ({result.iterations + 1} iterations)
            </h4>
            <ul className="space-y-1.5 text-xs text-fg-secondary list-disc pl-5 leading-relaxed">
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
