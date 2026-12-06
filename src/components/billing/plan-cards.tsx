"use client";

import * as React from "react";
import { Check, Minus, Plus } from "lucide-react";
import {
  FAMILIES,
  gstPaise,
  normalizeCompanyCount,
  periodPricePaise,
  PLANS,
  PRACTICE_MAX_COMPANIES,
  rupees,
  type PaidPlanCode,
  type PlanCode,
  type PlanFamily,
} from "@/lib/billing/catalog";
import { cn } from "@/components/ui/primitives";
import { GST_REGISTERED } from "@/lib/legal/company";

export type Family = Exclude<PlanFamily, "none">;

/** Price shown on a card, before and after 18% GST (no GST while unregistered). */
export function priceFor(code: PlanCode, clients: number) {
  const ex = periodPricePaise(code, clients);
  const gst = gstPaise(ex);
  return { ex, gst, total: ex + gst };
}

/** The cheapest practice plan for a number of clients. */
export function bestPracticePlan(clients: number): PaidPlanCode {
  const plans: PaidPlanCode[] = ["practice", "practice_pro", "practice_scale"];
  return plans.reduce((best, c) => (periodPricePaise(c, clients) < periodPricePaise(best, clients) ? c : best), plans[0]!);
}

/** Pill tabs for the three plan families. Keyboard: arrow keys move between tabs. */
export function FamilyTabs({ value, onChange }: { value: Family; onChange: (f: Family) => void }) {
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const index = FAMILIES.findIndex((f) => f.family === value);
  return (
    <div
      role="tablist"
      aria-label="Who is it for"
      className="glass relative inline-grid grid-cols-3 rounded-full p-1 w-full max-w-[520px]"
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        const next = (index + (e.key === "ArrowRight" ? 1 : FAMILIES.length - 1)) % FAMILIES.length;
        onChange(FAMILIES[next]!.family);
        refs.current[next]?.focus();
      }}
    >
      {/* Sliding thumb */}
      <span
        aria-hidden
        className="pricing-thumb absolute top-1 bottom-1 left-1 rounded-full"
        style={{ width: `calc((100% - 0.5rem) / 3)`, transform: `translateX(${index * 100}%)` }}
      />
      {FAMILIES.map((f, i) => (
        <button
          key={f.family}
          ref={(el) => {
            refs.current[i] = el;
          }}
          role="tab"
          type="button"
          aria-selected={value === f.family}
          tabIndex={value === f.family ? 0 : -1}
          onClick={() => onChange(f.family)}
          className={cn(
            "relative z-10 h-10 rounded-full px-3 text-[13.5px] font-medium leading-none inline-flex items-center justify-center text-center whitespace-nowrap transition-colors",
            value === f.family ? "text-fg" : "text-fg-muted hover:text-fg",
          )}
        >
          <span className="sm:hidden">{f.mobileLabel}</span>
          <span className="hidden sm:inline">{f.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Client-company count for practice plans: stepper plus slider, kept in sync. */
export function ClientCountInput({ value, onChange, id = "client-count" }: { value: number; onChange: (n: number) => void; id?: string }) {
  const clamp = (n: number) => Math.max(1, Math.min(PRACTICE_MAX_COMPANIES, Math.round(n) || 1));
  const step = (d: number) => onChange(clamp(value + d));
  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="sm:w-56 shrink-0">
        <label htmlFor={id} className="text-[13px] font-medium text-fg">
          Client companies you manage
        </label>
        <p className="text-xs text-fg-muted mt-0.5">Prices update as you change this.</p>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="One fewer client" onClick={() => step(-1)} className="btn btn-secondary btn-sm h-9 w-9 p-0 justify-center">
          <Minus className="h-4 w-4" />
        </button>
        <input
          id={id}
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value.replace(/\D/g, ""))))}
          className="h-9 w-20 rounded-xl border border-line bg-surface text-center font-num tabular-nums text-[15px] text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        />
        <button type="button" aria-label="One more client" onClick={() => step(1)} className="btn btn-secondary btn-sm h-9 w-9 p-0 justify-center">
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <input
        type="range"
        aria-label="Client companies"
        min={1}
        max={250}
        value={Math.min(value, 250)}
        onChange={(e) => onChange(clamp(Number(e.target.value)))}
        className="pricing-range w-full sm:flex-1 sm:w-auto h-1.5 cursor-pointer"
        style={{ ["--fill" as string]: `${(Math.min(value, 250) / 250) * 100}%` }}
      />
    </div>
  );
}

export function PlanCards({
  family,
  clients,
  showGst,
  currentPlan,
  renderAction,
}: {
  family: Family;
  clients: number;
  /** Show the GST-inclusive total as the headline price. */
  showGst: boolean;
  currentPlan?: PlanCode | null;
  renderAction: (code: PaidPlanCode, companies: number) => React.ReactNode;
}) {
  const def = FAMILIES.find((f) => f.family === family)!;
  const best = family === "practice" ? bestPracticePlan(clients) : def.plans[1]!;
  return (
    <div key={family} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch pricing-cards">
      {def.plans.map((code, i) => {
        const plan = PLANS[code];
        const companies = plan.perCompany ? normalizeCompanyCount(code, clients) : (plan.limits.companies ?? 1);
        const price = priceFor(code, clients);
        const featured = code === best;
        const extra = plan.perCompany ? Math.max(0, clients - plan.includedCompanies) : 0;
        return (
          <article
            key={code}
            style={{ animationDelay: `${i * 60}ms` }}
            className={cn(
              "pricing-card relative rounded-[22px] p-6 flex flex-col",
              featured ? "pricing-card-featured" : "surface-card",
            )}
          >
            <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 min-h-[44px]">
              <div className="min-w-0">
                <h3 className="text-[17px] font-semibold tracking-tight text-fg leading-6">{plan.short}</h3>
                <p className="text-[12.5px] text-fg-muted leading-5">{plan.buyer}</p>
              </div>
              {currentPlan === code ? (
                <span className="pricing-chip">Your plan</span>
              ) : featured ? (
                <span className="pricing-chip pricing-chip-strong">{family === "practice" ? `Best for ${clients} clients` : "Recommended"}</span>
              ) : null}
            </header>

            <div className="mt-6">
              <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                <span className="font-num text-[32px] xl:text-[40px] leading-none font-semibold tracking-[-0.03em] text-fg tabular-nums">
                  {rupees(showGst ? price.total : price.ex)}
                </span>
                <span className="text-[13px] text-fg-muted">/ month</span>
              </div>
              <p className="mt-2 text-[12.5px] text-fg-muted font-num tabular-nums leading-5">
                {!GST_REGISTERED
                  ? "No GST charged"
                  : showGst
                    ? `${rupees(price.ex)} + ${rupees(price.gst)} GST`
                    : `+ ${rupees(price.gst)} GST (18%) = ${rupees(price.total)}`}
              </p>
              {plan.perCompany && (
                <p className="mt-1 text-[12.5px] text-fg-secondary leading-5">
                  {extra > 0
                    ? `${plan.includedCompanies} included + ${extra} × ${rupees(plan.extraCompanyPaise)} · ${rupees(price.ex / clients)} per client`
                    : `Covers up to ${plan.includedCompanies} clients · ${rupees(price.ex / plan.includedCompanies)} per client at ${plan.includedCompanies}`}
                </p>
              )}
              {!plan.perCompany && family === "group" && (
                <p className="mt-1 text-[12.5px] text-fg-secondary leading-5">{rupees(price.ex / companies)} per company at {companies}</p>
              )}
            </div>

            <p className="mt-4 text-[13.5px] text-fg-secondary leading-[1.55] min-h-[42px]">{plan.tagline}</p>

            <div className="mt-5">{renderAction(code, companies)}</div>

            <ul className="mt-6 pt-5 border-t border-line space-y-2.5 text-[13.5px] flex-1">
              {plan.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2.5 leading-5">
                  <span className="pricing-tick mt-0.5" aria-hidden>
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  <span className="text-fg-secondary">{h}</span>
                </li>
              ))}
            </ul>
          </article>
        );
      })}
    </div>
  );
}

/** Local styles for pricing and billing; kept here so the shared design files stay untouched. */
export function PricingStyles() {
  return (
    <style>{`
      .pricing-thumb {
        background: var(--bg-surface-solid, #fff);
        box-shadow: 0 1px 2px rgb(0 0 0 / 0.08), 0 4px 12px rgb(0 0 0 / 0.06), inset 0 0 0 0.5px var(--glass-rim, rgb(255 255 255 / 0.6));
        transition: transform 420ms cubic-bezier(0.32, 0.72, 0, 1);
      }
      .pricing-card {
        transition: transform 300ms cubic-bezier(0.32, 0.72, 0, 1), box-shadow 300ms ease;
        animation: pricing-rise 520ms cubic-bezier(0.32, 0.72, 0, 1) both;
      }
      .pricing-card:hover { transform: translateY(-2px); }
      .pricing-card-featured {
        -webkit-backdrop-filter: blur(28px) saturate(180%);
        backdrop-filter: blur(28px) saturate(180%);
        background: color-mix(in oklab, var(--bg-surface-solid, #fff) 78%, transparent);
        box-shadow: 0 0 0 1px color-mix(in oklab, var(--text-primary, #1b2733) 18%, transparent), 0 18px 48px -18px rgb(20 24 30 / 0.28), inset 0 1px 0 rgb(255 255 255 / 0.55);
      }
      .pricing-chip {
        display: inline-flex; align-items: center; justify-content: center; height: 24px; padding: 0 10px;
        border-radius: 999px; font-size: 11.5px; font-weight: 500; line-height: 1; white-space: nowrap;
        background: var(--bg-surface-subtle); color: var(--text-secondary); box-shadow: inset 0 0 0 0.5px var(--border-hairline);
      }
      .pricing-chip-strong { background: var(--text-primary); color: var(--bg-surface-solid, #fff); box-shadow: none; }
      .pricing-tick {
        display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 16px; height: 16px; border-radius: 999px;
        background: color-mix(in oklab, var(--text-primary, #1b2733) 10%, transparent); color: var(--text-primary);
      }
      .pricing-range { -webkit-appearance: none; appearance: none; height: 6px; border-radius: 999px;
        background: linear-gradient(to right, var(--text-primary) var(--fill), var(--bg-surface-subtle) var(--fill)); }
      .pricing-range::-webkit-slider-thumb { -webkit-appearance: none; width: 22px; height: 22px; border-radius: 999px; background: #fff;
        box-shadow: 0 1px 3px rgb(0 0 0 / 0.25), 0 0 0 0.5px rgb(0 0 0 / 0.08); cursor: grab; }
      .pricing-range::-moz-range-thumb { width: 22px; height: 22px; border: 0; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / 0.25); }
      .pricing-switch { position: relative; width: 38px; height: 22px; border-radius: 999px; background: var(--bg-surface-subtle);
        box-shadow: inset 0 0 0 0.5px var(--border-strong); transition: background 200ms ease; flex-shrink: 0; }
      .pricing-switch[aria-checked="true"] { background: var(--text-primary); }
      .pricing-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 999px; background: #fff;
        box-shadow: 0 1px 2px rgb(0 0 0 / 0.2); transition: transform 260ms cubic-bezier(0.32, 0.72, 0, 1); }
      .pricing-switch[aria-checked="true"]::after { transform: translateX(16px); background: var(--bg-surface-solid, #fff); }
      .pricing-matrix th, .pricing-matrix td { padding: 12px 14px; }
      .pricing-matrix tbody tr { border-top: 0.5px solid var(--border-hairline); }
      @keyframes pricing-rise { from { opacity: 0; transform: translateY(8px) scale(0.99); } to { opacity: 1; transform: none; } }
      @media (prefers-reduced-motion: reduce) {
        .pricing-card, .pricing-thumb, .pricing-switch::after { animation: none; transition: none; }
      }
    `}</style>
  );
}

export function GstSwitch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  // Nothing to switch while no GST is charged.
  if (!GST_REGISTERED) return null;
  return (
    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none text-[13px] text-fg-secondary">
      <button type="button" role="switch" aria-checked={value} onClick={() => onChange(!value)} className="pricing-switch" aria-label="Show prices with GST" />
      Show prices with 18% GST
    </label>
  );
}
