"use client";

import { useId, useState } from "react";
import { CalendarClock, Check, FileStack, Layers, ScrollText } from "lucide-react";

type TabId = "captable" | "registers" | "packs" | "calendar";

const TABS: Array<{ id: TabId; label: string; Icon: typeof Layers; path: string }> = [
  { id: "captable", label: "Cap table", Icon: Layers, path: "/startups/dhanu-climate" },
  { id: "registers", label: "Registers", Icon: ScrollText, path: "/startups/dhanu-climate/registers" },
  { id: "packs", label: "Filing packs", Icon: FileStack, path: "/filings" },
  { id: "calendar", label: "Calendar", Icon: CalendarClock, path: "/calendar" },
];

const HOLDERS = [
  { name: "Meera Raghavan", role: "Founder", cls: "Equity", shares: "55,00,000", pct: "29.73%" },
  { name: "Arjun Pillai", role: "Founder", cls: "Equity", shares: "55,00,000", pct: "29.73%" },
  { name: "Kestrel Seed Fund I", role: "Investor", cls: "CCPS-A", shares: "30,00,000", pct: "16.22%" },
  { name: "Northwind Angels LLP", role: "Investor", cls: "CCPS-A", shares: "15,00,000", pct: "8.11%" },
  { name: "ESOP 2024 (granted)", role: "Employees", cls: "Options", shares: "19,00,000", pct: "10.27%" },
  { name: "ESOP 2024 (unallocated)", role: "Pool", cls: "Options", shares: "11,00,000", pct: "5.95%" },
];

const REGISTERS = [
  { form: "MGT-1", name: "Register of members", rows: 5, updated: "Updated by allotment on 14 Nov" },
  { form: "SH-6", name: "Register of employee stock options", rows: 12, updated: "Updated by grant on 2 Dec" },
  { form: "MBP-2", name: "Register of loans, guarantees and investments", rows: 0, updated: "Nothing to record" },
  { form: "MBP-4", name: "Register of contracts with related parties", rows: 2, updated: "Updated on 30 Sep" },
  { form: "Rule 17", name: "Register of directors and KMP", rows: 3, updated: "Updated by DIR-12 on 1 Aug" },
];

const PACK = [
  "Board resolution for allotment",
  "Special resolution (MGT-14 attachment)",
  "List of allottees with PAN and amounts",
  "Valuation report reference",
  "PAS-4 offer letters",
  "Bank statement extract (FIRC for non-residents)",
  "PAS-3 form data, field by field",
];

const DEADLINES = [
  { what: "PAS-3 · Return of allotment", due: "Due in 6 days", tone: "warn" },
  { what: "FC-GPR · Foreign investment reporting", due: "Due in 19 days", tone: "warn" },
  { what: "DPT-3 · Return of deposits", due: "30 Jun", tone: "calm" },
  { what: "MGT-7 · Annual return", due: "60 days after AGM", tone: "calm" },
  { what: "AOC-4 · Financial statements", due: "30 days after AGM", tone: "calm" },
];

export function ProductPreview() {
  const [tab, setTab] = useState<TabId>("captable");
  const baseId = useId();
  const active = TABS.find((t) => t.id === tab)!;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_40px_90px_-50px_rgba(46,38,24,0.55)]">
      <div className="flex items-center gap-3 border-b border-line bg-surface-subtle px-4 py-2.5">
        <span className="flex gap-1.5" aria-hidden>
          <span className="h-2.5 w-2.5 rounded-full bg-fg-faint/50" />
          <span className="h-2.5 w-2.5 rounded-full bg-fg-faint/50" />
          <span className="h-2.5 w-2.5 rounded-full bg-fg-faint/50" />
        </span>
        <span className="min-w-0 truncate rounded-md bg-surface px-2.5 py-1 font-mono text-[11px] text-fg-muted">
          stakethread.mldynamic.com{active.path}
        </span>
      </div>

      <div
        role="tablist"
        aria-label="Product preview"
        className="flex gap-1 overflow-x-auto border-b border-line px-3 pt-2 [scrollbar-width:none]"
      >
        {TABS.map(({ id, label, Icon }) => {
          const selected = id === tab;
          return (
            <button
              key={id}
              id={`${baseId}-tab-${id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              onClick={() => setTab(id)}
              className={`relative inline-flex shrink-0 items-center gap-2 px-3 pt-2 pb-3 text-[13px] font-medium transition-colors ${
                selected ? "text-fg" : "text-fg-muted hover:text-fg-secondary"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
              <span
                className={`absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent transition-opacity ${
                  selected ? "opacity-100" : "opacity-0"
                }`}
              />
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${tab}`}
        key={tab}
        className="overlay-enter min-h-[360px] p-4 sm:p-6"
      >
        {tab === "captable" && (
          <div>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[11.5px] text-fg-muted">
                  <th className="py-2 pr-3 font-medium">Holder</th>
                  <th className="hidden py-2 pr-3 font-medium sm:table-cell">Class</th>
                  <th className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Shares</th>
                  <th className="py-2 text-right font-medium">Fully diluted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {HOLDERS.map((h) => (
                  <tr key={h.name}>
                    <td className="py-2.5 pr-3">
                      <span className="block font-medium text-fg">{h.name}</span>
                      <span className="text-[11.5px] text-fg-muted">
                        {h.role}
                        <span className="sm:hidden"> · {h.shares} {h.cls}</span>
                      </span>
                    </td>
                    <td className="hidden py-2.5 pr-3 sm:table-cell">
                      <span className="rounded-md bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-fg-secondary">{h.cls}</span>
                    </td>
                    <td className="font-num hidden py-2.5 pr-3 text-right text-fg-secondary sm:table-cell">{h.shares}</td>
                    <td className="font-num py-2.5 text-right font-semibold text-fg">{h.pct}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line-strong">
                  <td className="pt-3 font-medium text-fg">Total</td>
                  <td className="hidden pt-3 sm:table-cell" />
                  <td className="font-num hidden pt-3 text-right text-fg-secondary sm:table-cell">1,85,00,000</td>
                  <td className="font-num pt-3 text-right font-semibold text-fg">100%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {tab === "registers" && (
          <ul className="divide-y divide-line">
            {REGISTERS.map((r) => (
              <li key={r.form} className="flex items-center gap-4 py-3">
                <span className="w-16 shrink-0 font-mono text-[11.5px] text-accent">{r.form}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium text-fg">{r.name}</span>
                  <span className="block text-[12px] text-fg-muted">{r.updated}</span>
                </span>
                <span className="font-num hidden text-[12px] text-fg-muted sm:block">
                  {r.rows} {r.rows === 1 ? "entry" : "entries"}
                </span>
              </li>
            ))}
          </ul>
        )}

        {tab === "packs" && (
          <div className="grid gap-6 md:grid-cols-[1fr_1.1fr]">
            <div>
              <p className="text-[11.5px] font-medium text-fg-muted">Triggered by: Series A allotment on 14 Nov</p>
              <p className="mt-1 font-editorial text-[24px] leading-tight text-fg">PAS-3 return of allotment</p>
              <p className="mt-2 text-[13px] text-fg-secondary">
                Everything your CS needs to file, drawn from the cap table and the board minutes. Nothing is retyped.
              </p>
              <div className="mt-4 flex items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle">
                  <div className="h-full w-full rounded-full bg-accent" />
                </div>
                <span className="font-num text-[12px] text-fg-muted">7 of 7</span>
              </div>
            </div>
            <ol className="space-y-2">
              {PACK.map((doc) => (
                <li key={doc} className="flex items-center gap-2.5 rounded-lg border border-line px-3 py-2 text-[13px] text-fg-secondary">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                    <Check className="h-3 w-3" />
                  </span>
                  {doc}
                </li>
              ))}
            </ol>
          </div>
        )}

        {tab === "calendar" && (
          <ul className="space-y-2">
            {DEADLINES.map((d) => (
              <li key={d.what} className="flex items-center justify-between gap-4 rounded-lg border border-line px-4 py-3">
                <span className="text-[13.5px] font-medium text-fg">{d.what}</span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
                    d.tone === "warn"
                      ? "bg-[color-mix(in_srgb,var(--marigold)_16%,transparent)] text-[var(--marigold)]"
                      : "bg-surface-subtle text-fg-muted"
                  }`}
                >
                  {d.due}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
