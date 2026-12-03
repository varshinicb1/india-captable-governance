"use client";

import * as React from "react";
import { Check, FileCheck2, MoveHorizontal } from "lucide-react";

const ROWS = [
  { n: "Meera Raghavan", cls: "Equity", shares: "55,00,000", pct: "29.73%" },
  { n: "Arjun Pillai", cls: "Equity", shares: "55,00,000", pct: "29.73%" },
  { n: "Kestrel Seed Fund I", cls: "CCPS-A", shares: "30,00,000", pct: "16.22%" },
  { n: "Northwind Angels LLP", cls: "CCPS-A", shares: "15,00,000", pct: "8.11%" },
  { n: "ESOP pool", cls: "Options", shares: "30,00,000", pct: "16.22%" },
];

// What the same rows look like in the spreadsheet most companies keep: the errors are the point.
const SHEET = [
  { n: "Meera R.", cls: "Equity", shares: "55,00,000", pct: "29.7%" },
  { n: "Arjun", cls: "equity", shares: "55,00,000", pct: "29.7%" },
  { n: "Kestrel Seed", cls: "CCPS", shares: "30,00,000", pct: "#REF!", bad: "pct" },
  { n: "Northwind", cls: "CCPS", shares: "15,00,000", pct: "8.1%" },
  { n: "ESOP (check w/ CA)", cls: "??", shares: "19,00,000", pct: "10.3%", bad: "cls" },
];

/**
 * Before/after: drag (or use arrow keys on) the divider to wipe from the spreadsheet a company
 * keeps today to the reconciled ledger. Both sides are real HTML, so they stay sharp and follow
 * the theme. On first view it nudges once to show it can be dragged (skipped for reduced motion).
 */
export function BeforeAfter() {
  const [pos, setPos] = React.useState(52);
  const ref = React.useRef<HTMLDivElement>(null);
  const touched = React.useRef(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting || touched.current) return;
        io.disconnect();
        const t0 = performance.now();
        const keys: [number, ...number[]] = [52, 74, 30, 52];
        const step = (now: number) => {
          if (touched.current) return;
          const p = Math.min(1, (now - t0) / 2200);
          const seg = Math.min(keys.length - 2, Math.floor(p * (keys.length - 1)));
          const local = p * (keys.length - 1) - seg;
          const ease = local < 0.5 ? 2 * local * local : 1 - Math.pow(-2 * local + 2, 2) / 2;
          const a = keys[seg] ?? 52;
          const b = keys[seg + 1] ?? 52;
          setPos(a + (b - a) * ease);
          if (p < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div>
    <div className="mb-3 flex items-center justify-between text-[12.5px] font-medium text-fg-muted" aria-hidden>
      <span>← Your spreadsheet</span>
      <span>The ledger →</span>
    </div>
    <div ref={ref} className="ba relative select-none" style={{ "--ba": `${pos}%` } as React.CSSProperties}>
      {/* After: the ledger (full width, underneath) */}
      <div className="ba-pane glass-solid rounded-[24px] border border-line p-5 sm:p-7" aria-hidden>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[12px] font-medium text-fg-muted">Register of members · MGT-1</p>
            <p className="mt-0.5 text-[16px] font-semibold text-fg sm:text-[18px]">Dhanu Climate Pvt Ltd</p>
          </div>
          <span className="chip shrink-0 bg-[var(--pos-soft)] text-[var(--pos)]">
            <Check className="h-3.5 w-3.5" /> Reconciled
          </span>
        </div>
        <div className="mt-4 divide-y divide-line border-y border-line">
          {ROWS.map((r, i) => (
            <div key={r.n} className="grid grid-cols-[22px_1fr_auto_auto] items-center gap-3 py-2.5 text-[13px] sm:text-[14px]">
              <span className="font-mono text-[11px] text-fg-muted">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0 truncate font-medium text-fg">
                {r.n} <span className="hidden text-fg-muted sm:inline">· {r.cls}</span>
              </span>
              <span className="font-num tabular-nums text-fg">{r.shares}</span>
              <span className="font-num w-[52px] text-right tabular-nums text-fg-secondary">{r.pct}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="font-num text-[15px] font-semibold text-fg">
            1,85,00,000 shares <span className="font-normal text-fg-muted">· 100.00%</span>
          </p>
          <span className="inline-flex items-center gap-2 text-[12.5px] font-medium text-fg-secondary">
            <FileCheck2 className="h-4 w-4 text-[var(--marigold)]" /> PAS-3 pack ready
          </span>
        </div>
      </div>

      {/* Before: the spreadsheet, clipped from the right by the divider */}
      <div className="ba-before absolute inset-0" aria-hidden>
        <div className="ba-sheet h-full overflow-hidden rounded-[24px] border border-line-strong">
          <div className="flex items-center gap-1.5 border-b border-line-strong px-4 py-2.5">
            <i className="h-2.5 w-2.5 rounded-full bg-fg-faint/60" />
            <i className="h-2.5 w-2.5 rounded-full bg-fg-faint/60" />
            <i className="h-2.5 w-2.5 rounded-full bg-fg-faint/60" />
            <span className="ml-2 truncate font-mono text-[11.5px] text-fg-muted">cap_table_FINAL_v7 (2).xlsx</span>
          </div>
          <div className="font-mono text-[12px] sm:text-[13px]">
            <div className="ba-sheet-row ba-sheet-head">
              <span />
              <span>Holder</span>
              <span>Class</span>
              <span>Shares</span>
              <span>%</span>
            </div>
            {SHEET.map((r, i) => (
              <div key={r.n} className="ba-sheet-row">
                <span>{i + 2}</span>
                <span className="truncate">{r.n}</span>
                <span className={r.bad === "cls" ? "ba-bad" : ""}>{r.cls}</span>
                <span>{r.shares}</span>
                <span className={r.bad === "pct" ? "ba-bad" : ""}>{r.pct}</span>
              </div>
            ))}
            <div className="ba-sheet-row font-semibold">
              <span>7</span>
              <span>Total</span>
              <span />
              <span className="ba-bad">1,74,00,000</span>
              <span className="ba-bad">98.7%</span>
            </div>
          </div>
          <p className="ba-note">Which one is the final version?</p>
        </div>
      </div>

      {/* Divider + handle */}
      <div className="ba-divider pointer-events-none absolute inset-y-0" aria-hidden>
        <span className="ba-knob">
          <MoveHorizontal className="h-4 w-4" />
        </span>
      </div>

      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(pos)}
        onChange={(e) => {
          touched.current = true;
          setPos(Number(e.target.value));
        }}
        onPointerDown={() => (touched.current = true)}
        className="ba-range absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        aria-label="Compare a spreadsheet cap table with the reconciled ledger"
        aria-valuetext={`${Math.round(pos)}% spreadsheet`}
      />
    </div>
    </div>
  );
}
