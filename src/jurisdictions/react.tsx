"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { formatterFor, type Formatter } from "./format";
import { packSummary, resolvePackCode } from "./registry";
import type { PackFeatures, PackTier } from "./types";

/**
 * The company's jurisdiction on the client: money/date formatting and which features to show.
 * Without a provider every hook returns India, so screens outside a company page look exactly as before.
 */
export interface JurisdictionView {
  code: string;
  country: string;
  name: string;
  tier: PackTier;
  features: PackFeatures;
  fmt: Formatter;
}

export function jurisdictionView(company: { jurisdiction?: string | null; country?: string | null; currency?: string | null } | null): JurisdictionView {
  const s = packSummary(resolvePackCode(company ?? {}));
  const cur = company?.currency?.trim().toUpperCase();
  const locale = cur && /^[A-Z]{3}$/.test(cur) && cur !== s.locale.currency ? { ...s.locale, currency: cur, compact: "western" as const } : s.locale;
  return { code: s.code, country: s.country, name: s.name, tier: s.tier, features: s.features, fmt: formatterFor(locale) };
}

const INDIA = jurisdictionView(null);
const Ctx = createContext<JurisdictionView>(INDIA);

export function JurisdictionProvider({
  company,
  children,
}: {
  company: { jurisdiction?: string | null; country?: string | null; currency?: string | null } | null;
  children: ReactNode;
}) {
  const value = useMemo(() => jurisdictionView(company), [company?.jurisdiction, company?.country, company?.currency]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useJurisdiction = () => useContext(Ctx);

/** Money, number and date formatters for the current company (India by default). */
export const useMoney = () => useContext(Ctx).fmt;
