"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtInrCompact, fmtNum, fmtPct } from "@/lib/format";

export interface EquitySegment {
  label: string;
  pct: number;
  shares?: number;
  color: string;
  detail?: string;
}

/** Crisp compact SVG stacked horizontal bar (ideal for portfolio cards & scenario rows). */
export function OwnershipSvgBar({
  segments,
  height = 14,
  showLegend = true,
  ariaLabel = "Ownership breakdown chart",
}: {
  segments: EquitySegment[];
  height?: number;
  showLegend?: boolean;
  ariaLabel?: string;
}) {
  const positive = segments.filter((s) => s.pct > 0.01);
  const total = positive.reduce((a, s) => a + s.pct, 0) || 100;

  const rects = positive.reduce<Array<EquitySegment & { x: number; width: number }>>((acc, seg) => {
    const width = (seg.pct / total) * 100;
    const prev = acc[acc.length - 1];
    const x = prev ? prev.x + prev.width : 0;
    acc.push({ ...seg, x, width });
    return acc;
  }, []);

  return (
    <div className="space-y-3">
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 100 ${height}`}
        preserveAspectRatio="none"
        className="w-full rounded-full overflow-hidden bg-black/[0.05] dark:bg-white/[0.07]"
        style={{ height }}
      >
        {rects.map((r) => (
          <rect key={r.label} x={r.x} y={0} width={r.width} height={height} fill={r.color}>
            <title>
              {r.label}: {fmtPct(r.pct)}
              {r.detail ? ` (${r.detail})` : ""}
            </title>
          </rect>
        ))}
      </svg>

      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#52525b] dark:text-[#a1a1aa]">
          {segments.map((seg) => (
            <span key={seg.label} className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
              <span className="font-medium text-[#111113] dark:text-[#fafafa]">{seg.label}</span>
              <span className="font-num text-[11px] text-[#71717a]">{fmtPct(seg.pct, 1)}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Interactive Recharts Donut Chart with hover center readout for Cap Table & Founder View. */
export function EquityDonutChart({
  segments,
  totalShares,
}: {
  segments: EquitySegment[];
  totalShares: number;
}) {
  const data = segments.filter((s) => s.pct > 0.01);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const focused = activeIndex !== null ? data[activeIndex] ?? null : null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
      <div className="md:col-span-5 relative h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="pct"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={64}
              outerRadius={92}
              paddingAngle={2}
              strokeWidth={0}
              isAnimationActive={false}
              onMouseEnter={(_, idx) => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
            >
              {data.map((entry, idx) => (
                <Cell
                  key={entry.label}
                  fill={entry.color}
                  opacity={activeIndex === null || activeIndex === idx ? 1 : 0.35}
                  style={{ cursor: "pointer", transition: "opacity 160ms ease" }}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>

        {/* Crisp Live Center Readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#71717a] truncate max-w-[110px]">
            {focused ? focused.label : "Fully Diluted"}
          </span>
          <span className="font-num text-xl font-semibold text-[#111113] dark:text-[#fafafa] mt-0.5">
            {focused ? fmtPct(focused.pct, 1) : "100%"}
          </span>
          <span className="font-num text-[10px] text-[#71717a]">
            {focused && focused.shares !== undefined ? `${fmtNum(focused.shares)} sh` : `${fmtNum(totalShares)} sh`}
          </span>
        </div>
      </div>

      {/* Interactive Legend Cards */}
      <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {data.map((seg, idx) => {
          const isHot = activeIndex === idx;
          return (
            <button
              key={seg.label}
              type="button"
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              onFocus={() => setActiveIndex(idx)}
              onBlur={() => setActiveIndex(null)}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                isHot
                  ? "border-[#059669] dark:border-[#10b981] bg-[#059669]/6 dark:bg-[#10b981]/10"
                  : "border-black/[0.06] dark:border-white/[0.07] bg-[#f5f5f7]/70 dark:bg-[#18181b]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#111113] dark:text-[#fafafa]">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                  {seg.label}
                </span>
                <span className="font-num text-sm font-semibold text-[#111113] dark:text-[#fafafa]">
                  {fmtPct(seg.pct, 2)}
                </span>
              </div>
              {seg.shares !== undefined && (
                <p className="mt-1 font-num text-[11px] text-[#71717a] pl-4.5">
                  {fmtNum(seg.shares)} shares
                </p>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Interactive Recharts Grouped BarChart comparing Pre-Round vs. Post-Round Ownership %. */
export function DilutionBarChart({
  rows,
}: {
  rows: Array<{ holder: string; beforePct: number; afterPct: number; dilutionPts: number }>;
}) {
  const data = rows.slice(0, 7).map((r) => ({
    name: r.holder.length > 18 ? `${r.holder.slice(0, 17)}…` : r.holder,
    fullName: r.holder,
    before: Number(r.beforePct.toFixed(2)),
    after: Number(r.afterPct.toFixed(2)),
    delta: Number(r.dilutionPts.toFixed(2)),
  }));

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: -12, bottom: 20 }} barGap={4}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#d4d4d8" strokeOpacity={0.35} />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: "#71717a" }}
            tickLine={false}
            axisLine={false}
            interval={0}
            angle={-14}
            textAnchor="end"
            height={48}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#71717a" }}
            tickLine={false}
            axisLine={false}
            unit="%"
          />
          <Tooltip
            cursor={{ fill: "rgba(5, 150, 105, 0.06)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0]?.payload as (typeof data)[number];
              return (
                <div className="rounded-xl surface-card px-3.5 py-2.5 shadow-xl text-xs space-y-1">
                  <p className="font-semibold text-[#111113] dark:text-[#fafafa]">{d.fullName}</p>
                  <div className="flex items-center justify-between gap-4 font-num">
                    <span className="text-[#71717a]">Pre-Round:</span>
                    <span>{d.before.toFixed(2)}%</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 font-num">
                    <span className="text-[#059669] dark:text-[#34d399]">Post-Round:</span>
                    <span className="font-semibold">{d.after.toFixed(2)}%</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 font-num pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                    <span className="text-[#71717a]">Delta:</span>
                    <span className={d.delta >= 0 ? "text-[#059669] dark:text-[#34d399]" : "text-rose-600 dark:text-rose-400"}>
                      {d.delta > 0 ? "+" : ""}
                      {d.delta.toFixed(2)} pts
                    </span>
                  </div>
                </div>
              );
            }}
          />
          <Bar dataKey="before" name="Pre-Round %" fill="#a1a1aa" radius={[5, 5, 0, 0]} maxBarSize={26} isAnimationActive={false} />
          <Bar dataKey="after" name="Post-Round %" fill="#059669" radius={[5, 5, 0, 0]} maxBarSize={26} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface WaterfallCurvePoint {
  exitCr: number;
  foundersCr: number;
  investorsCr: number;
  esopCr: number;
  obligationsCr: number;
  investorMoic: number;
}

/** Interactive Continuous Exit Waterfall AreaChart with live ReferenceLine and glass MOIC tooltip. */
export function ExitWaterfallAreaChart({
  points,
  selectedExitCr,
  totalInvestedInr,
  onSelectExitCr,
}: {
  points: WaterfallCurvePoint[];
  selectedExitCr: number;
  totalInvestedInr: number;
  onSelectExitCr?: (cr: number) => void;
}) {
  return (
    <div className="h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={points}
          margin={{ top: 14, right: 18, left: 4, bottom: 6 }}
          onClick={(state) => {
            const label = state?.activeLabel;
            if (onSelectExitCr && typeof label === "number") {
              onSelectExitCr(label);
            }
          }}
        >
          <defs>
            <linearGradient id="wfFounders" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#059669" stopOpacity={0.48} />
              <stop offset="95%" stopColor="#059669" stopOpacity={0.04} />
            </linearGradient>
            <linearGradient id="wfInvestors" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#27272a" stopOpacity={0.45} />
              <stop offset="95%" stopColor="#27272a" stopOpacity={0.05} />
            </linearGradient>
            <linearGradient id="wfEsop" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#d97706" stopOpacity={0.45} />
              <stop offset="95%" stopColor="#d97706" stopOpacity={0.05} />
            </linearGradient>
            <linearGradient id="wfOblig" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#e11d48" stopOpacity={0.45} />
              <stop offset="95%" stopColor="#e11d48" stopOpacity={0.05} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#d4d4d8" strokeOpacity={0.35} />
          <XAxis
            dataKey="exitCr"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(v: number) => `₹${v}Cr`}
            tick={{ fontSize: 11, fill: "#71717a" }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tickFormatter={(v: number) => `₹${v}Cr`}
            tick={{ fontSize: 11, fill: "#71717a" }}
            tickLine={false}
            axisLine={false}
            width={62}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0]?.payload as WaterfallCurvePoint;
              return (
                <div className="rounded-xl surface-card px-4 py-3 shadow-2xl text-xs space-y-1.5 min-w-52 backdrop-blur-md">
                  <div className="flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] pb-1.5">
                    <span className="font-semibold text-[#111113] dark:text-[#fafafa]">
                      Exit {fmtInrCompact(p.exitCr * 1e7)}
                    </span>
                    {totalInvestedInr > 0 && (
                      <span className="font-num text-[11px] font-semibold text-[#059669] dark:text-[#34d399]">
                        {p.investorMoic.toFixed(2)}x Inv. MOIC
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 font-num">
                    <div className="flex justify-between gap-4">
                      <span className="text-[#059669] dark:text-[#34d399]">Founders / Common</span>
                      <span className="font-semibold">₹{p.foundersCr.toFixed(2)} Cr</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-zinc-600 dark:text-zinc-300">CCPS Investors</span>
                      <span className="font-semibold">₹{p.investorsCr.toFixed(2)} Cr</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-amber-600 dark:text-amber-400">ESOP / Phantom</span>
                      <span className="font-semibold">₹{p.esopCr.toFixed(2)} Cr</span>
                    </div>
                    {p.obligationsCr > 0 && (
                      <div className="flex justify-between gap-4">
                        <span className="text-rose-600 dark:text-rose-400">RBF Obligations</span>
                        <span className="font-semibold">₹{p.obligationsCr.toFixed(2)} Cr</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            }}
          />
          <Area type="monotone" dataKey="obligationsCr" stackId="1" stroke="#e11d48" strokeWidth={1.5} fill="url(#wfOblig)" name="RBF Obligations" isAnimationActive={false} />
          <Area type="monotone" dataKey="investorsCr" stackId="1" stroke="#27272a" strokeWidth={2} fill="url(#wfInvestors)" name="CCPS Investors" isAnimationActive={false} />
          <Area type="monotone" dataKey="foundersCr" stackId="1" stroke="#059669" strokeWidth={2} fill="url(#wfFounders)" name="Founders / Common" isAnimationActive={false} />
          <Area type="monotone" dataKey="esopCr" stackId="1" stroke="#d97706" strokeWidth={1.5} fill="url(#wfEsop)" name="ESOP / Phantom" isAnimationActive={false} />
          <ReferenceLine
            x={selectedExitCr}
            stroke="#059669"
            strokeDasharray="4 4"
            strokeWidth={2}
            label={{
              value: `Selected ₹${selectedExitCr} Cr`,
              position: "insideTopRight",
              fill: "#059669",
              fontSize: 11,
              fontWeight: 600,
            }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
