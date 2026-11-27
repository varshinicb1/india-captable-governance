"use client";

import { fmtPct } from "@/lib/format";

export interface EquitySegment {
  label: string;
  pct: number;
  color: string;
  detail?: string;
}

/** Crisp, accessible SVG stacked horizontal ownership bar with optional legend. */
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
        className="w-full rounded-full overflow-hidden bg-black/[0.05] dark:bg-white/[0.06]"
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
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#52514c] dark:text-[#a8b0ba]">
          {segments.map((seg) => (
            <span key={seg.label} className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
              <span className="font-medium text-[#141413] dark:text-[#f5f4f0]">{seg.label}</span>
              <span className="font-num text-[11px] text-[#787670] dark:text-[#8c96a2]">{fmtPct(seg.pct, 1)}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Crisp SVG horizontal comparison chart showing Before vs. After round ownership % per stakeholder. */
export function DilutionComparisonSvg({
  rows,
}: {
  rows: Array<{ holder: string; beforePct: number; afterPct: number; dilutionPts: number }>;
}) {
  const top = rows.slice(0, 7);
  const maxPct = Math.max(10, ...top.flatMap((r) => [r.beforePct, r.afterPct]));

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between text-[11px] text-[#787670] dark:text-[#8c96a2]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-sm bg-black/15 dark:bg-white/20" /> Pre-Round %
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-sm bg-[#0f766e] dark:bg-[#14b8a6]" /> Post-Round %
          </span>
        </div>
        <span className="font-num">Top {top.length} stakeholders</span>
      </div>

      <div className="space-y-3">
        {top.map((r) => {
          const beforeW = Math.max(0.5, (r.beforePct / maxPct) * 100);
          const afterW = Math.max(0.5, (r.afterPct / maxPct) * 100);
          return (
            <div key={r.holder} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#141413] dark:text-[#f5f4f0] truncate">{r.holder}</span>
                <div className="flex items-center gap-2 font-num text-[11px] shrink-0">
                  <span className="text-[#787670] dark:text-[#8c96a2]">{fmtPct(r.beforePct, 1)} →</span>
                  <span className="font-semibold text-[#141413] dark:text-[#f5f4f0]">{fmtPct(r.afterPct, 1)}</span>
                  <span
                    className={
                      r.dilutionPts > 0.01
                        ? "text-[#0f766e] dark:text-[#2dd4bf]"
                        : r.dilutionPts < -0.01
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-[#787670]"
                    }
                  >
                    ({r.dilutionPts > 0 ? "+" : ""}
                    {r.dilutionPts.toFixed(1)})
                  </span>
                </div>
              </div>
              <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="w-full h-2.5 overflow-visible">
                <rect x={0} y={0} width={100} height={4} rx={2} className="fill-black/[0.04] dark:fill-white/[0.05]" />
                <rect x={0} y={0} width={beforeW} height={4} rx={2} className="fill-black/20 dark:fill-white/25" />
                <rect x={0} y={5.5} width={100} height={4.5} rx={2} className="fill-black/[0.04] dark:fill-white/[0.05]" />
                <rect
                  x={0}
                  y={5.5}
                  width={afterW}
                  height={4.5}
                  rx={2}
                  className={r.beforePct === 0 ? "fill-[#1e293b] dark:fill-[#818cf8]" : "fill-[#0f766e] dark:fill-[#14b8a6]"}
                />
              </svg>
            </div>
          );
        })}
      </div>
    </div>
  );
}
