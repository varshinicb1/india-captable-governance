import { Check, FileCheck2 } from "lucide-react";
import { OrbitMascot } from "@/components/brand/OrbitMascot";

const SPLIT = [
  { label: "Founders", pct: 59.46, shares: "1,10,00,000", swatch: "bg-[var(--brand)]" },
  { label: "Investors · CCPS", pct: 24.32, shares: "45,00,000", swatch: "bg-[var(--marigold)]" },
  { label: "Employees · ESOP", pct: 10.27, shares: "19,00,000", swatch: "bg-fg" },
  { label: "Unallocated pool", pct: 5.95, shares: "11,00,000", swatch: "bg-fg-faint" },
];

const MEMBERS = [
  ["01", "Meera Raghavan", "55,00,000", "Equity"],
  ["02", "Arjun Pillai", "55,00,000", "Equity"],
  ["03", "Kestrel Seed Fund I", "30,00,000", "CCPS-A"],
  ["04", "Northwind Angels LLP", "15,00,000", "CCPS-A"],
  ["05", "ESOP Trust", "19,00,000", "Equity"],
];

/** Hero composition: a register sheet under a live cap table card, with a filing pack chip. Pure HTML so it is crisp at any size. */
export function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-[560px] pt-6 pb-10 sm:pb-14" aria-hidden>
      {/* Register of members, the paper underneath */}
      <div className="absolute top-0 right-0 left-6 rotate-[2.2deg] rounded-xl border border-line glass-solid p-5 shadow-[0_30px_60px_-30px_rgba(46,38,24,0.35)] sm:left-14">
        <div className="flex items-baseline justify-between border-b border-line-strong pb-2">
          <p className="font-editorial text-[15px] text-fg">Register of members</p>
          <p className="font-mono text-[10.5px] text-fg-muted">FORM MGT-1 · SEC 88</p>
        </div>
        <div className="mt-1 divide-y divide-line font-mono text-[10.5px] text-fg-secondary">
          {MEMBERS.map(([folio, name, shares, cls]) => (
            <div key={folio} className="grid grid-cols-[28px_1fr_auto_52px] gap-2 py-1.5">
              <span className="text-fg-faint">{folio}</span>
              <span className="truncate font-sans text-[11px]">{name}</span>
              <span className="tabular-nums">{shares}</span>
              <span className="text-right text-fg-muted">{cls}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Cap table card */}
      <div className="relative mt-28 mr-6 rounded-2xl border border-line glass-solid p-5 shadow-[0_40px_80px_-32px_rgba(46,38,24,0.45)] sm:mt-32 sm:mr-14 sm:p-6 dark:shadow-[0_40px_80px_-32px_rgba(0,0,0,0.8)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium text-fg-muted">Cap table · fully diluted</p>
            <p className="mt-0.5 text-[15px] font-semibold text-fg">Dhanu Climate Solutions Pvt Ltd</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10.5px] font-medium text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Reconciled
          </span>
        </div>
        <p className="font-num mt-4 text-[30px] leading-none font-semibold text-fg">1,85,00,000</p>
        <p className="mt-1 text-[11px] text-fg-muted">shares, after Series A and the ESOP top-up</p>

        <div className="mt-4 flex h-2.5 w-full gap-[3px] overflow-hidden rounded-full">
          {SPLIT.map((s) => (
            <span key={s.label} className={`${s.swatch} h-full first:rounded-l-full last:rounded-r-full`} style={{ width: `${s.pct}%` }} />
          ))}
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5">
          {SPLIT.map((s) => (
            <li key={s.label} className="flex items-start gap-2">
              <span className={`mt-1 h-2 w-2 shrink-0 rounded-sm ${s.swatch}`} />
              <span className="min-w-0">
                <span className="block truncate text-[11.5px] text-fg-secondary">{s.label}</span>
                <span className="font-num block text-[13px] font-semibold text-fg">{s.pct.toFixed(2)}%</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Filing pack chip */}
      <div className="absolute right-0 bottom-0 flex items-center gap-3 rounded-xl border border-line glass-solid py-2.5 pr-4 pl-3 shadow-[0_18px_40px_-20px_rgba(46,38,24,0.5)] sm:right-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--marigold)_16%,transparent)] text-[var(--marigold)]">
          <FileCheck2 className="h-[18px] w-[18px]" />
        </span>
        <span>
          <span className="block text-[12.5px] font-semibold text-fg">PAS-3 pack ready</span>
          <span className="flex items-center gap-1 text-[11px] text-fg-muted">
            <Check className="h-3 w-3 text-accent" /> 7 documents · for CS review
          </span>
        </span>
      </div>

      <div className="absolute top-[58px] -left-4 hidden sm:block">
        <OrbitMascot pose="point" size={96} ariaLabel="Orbit pointing at the cap table" />
      </div>
    </div>
  );
}
