"use client";

import { useSyncExternalStore, type ComponentProps } from "react";
import NumberFlowBase from "@number-flow/react";
import { useMoney } from "@/jurisdictions/react";

const noop = () => () => {};
/** true in the browser after hydration, false on the server and during hydration. */
function useHydrated() {
  return useSyncExternalStore(noop, () => true, () => false);
}

/**
 * NumberFlow's custom element and its shadow-root template don't hydrate cleanly (React error #418 on the
 * founder view and the exit waterfall), and the default locale differs between server and browser. So the
 * server and the hydration pass render the same plain formatted text; the odometer takes over after that.
 */
function NumberFlow(props: ComponentProps<typeof NumberFlowBase>) {
  const hydrated = useHydrated();
  if (hydrated) return <NumberFlowBase {...props} />;
  const { value, prefix = "", suffix = "", locales = "en-IN", format, className } = props;
  const text = new Intl.NumberFormat(locales, format).format(Number(value) || 0);
  return (
    <span className={className}>
      {prefix}
      {text}
      {suffix}
    </span>
  );
}

/** Kinetic money odometer: crore/lakh for India (the company's currency and million/thousand elsewhere). */
export function KineticInrCompact({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const m = useMoney();
  const abs = Math.abs(value);
  if (m.currency !== "INR" || m.unit.factor !== 1e7) {
    const [div, suffix] = abs >= 1e9 ? [1e9, "B"] : abs >= 1e6 ? [1e6, "M"] : abs >= 1e3 ? [1e3, "K"] : [1, ""];
    return (
      <NumberFlow
        value={Math.round((value / div) * 100) / 100}
        prefix={m.symbol}
        suffix={suffix}
        locales={m.locale}
        format={{ minimumFractionDigits: 0, maximumFractionDigits: div === 1 ? 0 : 2 }}
        className={className}
      />
    );
  }
  if (abs >= 1e7) {
    return (
      <NumberFlow
        value={Math.round((value / 1e7) * 100) / 100}
        prefix="₹"
        suffix=" Cr"
        locales="en-IN"
        format={{ minimumFractionDigits: 0, maximumFractionDigits: 2 }}
        className={className}
      />
    );
  }
  if (abs >= 1e5) {
    return (
      <NumberFlow
        value={Math.round((value / 1e5) * 100) / 100}
        prefix="₹"
        suffix=" L"
        locales="en-IN"
        format={{ minimumFractionDigits: 0, maximumFractionDigits: 2 }}
        className={className}
      />
    );
  }
  return (
    <NumberFlow
      value={Math.round(value)}
      prefix="₹"
      locales="en-IN"
      format={{ maximumFractionDigits: 0 }}
      className={className}
    />
  );
}

/** Kinetic percentage odometer. */
export function KineticPct({
  value,
  decimals = 2,
  sign = false,
  className,
}: {
  value: number;
  decimals?: number;
  sign?: boolean;
  className?: string;
}) {
  return (
    <NumberFlow
      value={Number.isFinite(value) ? value : 0}
      suffix="%"
      locales="en-IN"
      format={{
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
        signDisplay: sign ? "always" : "auto",
      }}
      className={className}
    />
  );
}

/** Kinetic share price / INR precision odometer. */
export function KineticPrice({
  value,
  decimals = 2,
  className,
}: {
  value: number;
  decimals?: number;
  className?: string;
}) {
  const m = useMoney();
  return (
    <NumberFlow
      value={Number.isFinite(value) ? value : 0}
      prefix={m.symbol}
      locales={m.locale}
      format={{ minimumFractionDigits: decimals, maximumFractionDigits: decimals }}
      className={className}
    />
  );
}

/** Kinetic integer odometer (shares, counts). */
export function KineticInt({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const m = useMoney();
  return (
    <NumberFlow
      value={Math.round(Number.isFinite(value) ? value : 0)}
      locales={m.locale}
      format={{ maximumFractionDigits: 0 }}
      className={className}
    />
  );
}

/** Kinetic multiple odometer (e.g., 3.42x MOIC). */
export function KineticMultiple({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  return (
    <NumberFlow
      value={Number.isFinite(value) ? value : 0}
      suffix="x"
      locales="en-IN"
      format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
      className={className}
    />
  );
}
