"use client";

import { Check } from "lucide-react";
import {
  FIRM_TIER_THRESHOLD,
  PLAN_ORDER,
  PLANS,
  periodPricePaise,
  type PlanCode,
} from "@/lib/billing/catalog";
import { formatInr } from "@/lib/billing/gst";
import { Badge, cn } from "@/components/ui/primitives";

export function priceLabel(code: PlanCode, companies: number) {
  const plan = PLANS[code];
  if (code === "free") return { amount: "₹0", unit: "forever" };
  if (plan.perCompany) return { amount: formatInr(periodPricePaise(code, companies)), unit: "a month + GST" };
  return { amount: formatInr(plan.basePricePaise), unit: "a year + GST" };
}

export function FirmCompaniesInput({ value, onChange, id = "firm-companies" }: { value: number; onChange: (n: number) => void; id?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex items-center justify-between text-xs text-fg-secondary">
        <span>Client companies</span>
        <span className="font-num tabular-nums text-fg">{value}</span>
      </label>
      <input
        id={id}
        type="range"
        min={1}
        max={200}
        value={Math.min(value, 200)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--brand)] cursor-pointer"
      />
      <p className="text-xs text-fg-muted">
        {value <= FIRM_TIER_THRESHOLD
          ? `₹500 each. Every company above ${FIRM_TIER_THRESHOLD} is ₹250.`
          : `₹500 each for the first ${FIRM_TIER_THRESHOLD}, then ₹250 for the other ${value - FIRM_TIER_THRESHOLD}.`}
      </p>
    </div>
  );
}

export function PlanCards({
  companies,
  onCompaniesChange,
  currentPlan,
  renderAction,
}: {
  companies: number;
  onCompaniesChange: (n: number) => void;
  currentPlan?: PlanCode | null;
  renderAction: (code: PlanCode) => React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
      {PLAN_ORDER.map((code) => {
        const plan = PLANS[code];
        const price = priceLabel(code, companies);
        const featured = code === "firm";
        return (
          <div
            key={code}
            className={cn(
              "surface-card rounded-2xl p-5 flex flex-col gap-5",
              featured && "ring-1 ring-accent/40",
            )}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold tracking-tight text-fg">{plan.name}</h3>
                {currentPlan === code ? (
                  <Badge tone="emerald">Current</Badge>
                ) : featured ? (
                  <Badge tone="blue">For CA/CS firms</Badge>
                ) : null}
              </div>
              <p className="text-xs text-fg-muted">{plan.buyer}</p>
              <div className="pt-2 flex items-baseline gap-1.5">
                <span className="font-num text-3xl font-semibold tracking-tight text-fg">{price.amount}</span>
                <span className="text-xs text-fg-muted">{price.unit}</span>
              </div>
              <p className="text-[13px] text-fg-secondary leading-relaxed">{plan.tagline}</p>
            </div>
            {plan.perCompany && <FirmCompaniesInput value={companies} onChange={onCompaniesChange} />}
            <ul className="space-y-2 text-[13px] border-t border-line pt-4 flex-1">
              {plan.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2">
                  <Check className="h-4 w-4 shrink-0 mt-0.5 text-accent" aria-hidden />
                  <span className="text-fg-secondary">{h}</span>
                </li>
              ))}
            </ul>
            <div>{renderAction(code)}</div>
          </div>
        );
      })}
    </div>
  );
}
