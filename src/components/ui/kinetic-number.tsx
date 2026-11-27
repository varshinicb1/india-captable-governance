"use client";

import NumberFlow from "@number-flow/react";

/** Kinetic INR Crore/Lakh odometer using @number-flow/react. */
export function KineticInrCompact({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const abs = Math.abs(value);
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
  return (
    <NumberFlow
      value={Number.isFinite(value) ? value : 0}
      prefix="₹"
      locales="en-IN"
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
  return (
    <NumberFlow
      value={Math.round(Number.isFinite(value) ? value : 0)}
      locales="en-IN"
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
      format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
      className={className}
    />
  );
}
