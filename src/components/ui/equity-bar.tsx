"use client";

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
            {/* One string child: a <title> split into several text nodes broke hydration (React #418). */}
            <title>{`${r.label}: ${fmtPct(r.pct)}${r.detail ? ` (${r.detail})` : ""}`}</title>
          </rect>
        ))}
      </svg>

      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-fg-secondary">
          {segments.map((seg) => (
            <span key={seg.label} className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
              <span className="font-medium text-fg">{seg.label}</span>
              <span className="font-num text-xs text-fg-muted">{fmtPct(seg.pct, 1)}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
