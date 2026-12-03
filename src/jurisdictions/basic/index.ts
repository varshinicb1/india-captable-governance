import type { JurisdictionPack } from "../types";
import { countryName, currencyFor, dateOrderFor, localeFor } from "../countries";

/**
 * Basic pack: what every country gets until it has a pack of its own.
 *
 * Safe by design: the company's own currency and date format, generic entity types, a cap table, equity plan and
 * stock ledger, e-sign with the generic notes, and no statutory filings, deadlines, late fees, tax estimates or
 * legal templates. Nothing here claims to be the law of the country.
 */
export function basicPack(country: string): JurisdictionPack {
  const cc = country.toUpperCase();
  const currency = currencyFor(cc);
  const name = countryName(cc);
  return {
    code: `basic-${cc.toLowerCase()}`,
    country: cc,
    name,
    tier: "basic",
    version: "1.0.0",
    reviewedOn: "2026-12-03",
    reviewDueBy: "2027-12-31",
    reviewer: null,

    locale: {
      currency,
      numberLocale: localeFor(cc),
      compact: "western",
      dateOrder: dateOrderFor(cc),
      timeZone: "UTC",
      languages: ["en"],
      fiscalYearStart: { month: 1, day: 1 },
    },

    address: { regionLabel: "State / province / region", regions: {}, postalCodeLabel: "Postal code", postalCodePattern: null },

    entityTypes: [
      { id: "company", label: "Company limited by shares", hasShareCapital: true, default: true },
      { id: "llc", label: "LLC / partnership (no share capital)", hasShareCapital: false },
    ],

    identifiers: [
      {
        id: "company-number",
        label: "Company registration number",
        appliesTo: "company",
        required: false,
        onLetterhead: true,
        validate: (v) => (v.trim() ? { status: "ok" } : { status: "empty" }),
      },
      {
        id: "tax-id",
        label: "Tax registration number",
        appliesTo: "company",
        required: false,
        sensitive: false,
        validate: (v) => (v.trim() ? { status: "ok" } : { status: "empty" }),
      },
    ],

    shareClasses: [
      { kind: "equity", label: "Ordinary / common shares" },
      { kind: "ccps", label: "Preference / preferred shares" },
      { kind: "ccd", label: "Convertible note" },
      { kind: "isafe", label: "SAFE / convertible instrument" },
      { kind: "esop_pool", label: "Option pool (unallocated)" },
      { kind: "esop_grant", label: "Option grant" },
      { kind: "phantom", label: "Phantom units" },
      { kind: "warrant", label: "Warrant" },
      { kind: "sar", label: "SARs (cash-settled)" },
    ],

    registers: [
      { id: "members", label: "Register of shareholders", view: "members" },
      { id: "allotments", label: "Share issues", view: "allotments" },
      { id: "transfers", label: "Share transfers", view: "transfers" },
      { id: "esop", label: "Option ledger", view: "esop" },
    ],

    filings: {
      registry: `${name} companies registry`,
      recurring: () => [],
      eventForms: [],
    },

    equityPlan: {
      planName: "Equity plan",
      optionTypes: [{ id: "option", label: "Stock option" }, { id: "phantom", label: "Phantom units / SARs" }],
      notes: ["Tax on options depends on local law; ask a local adviser before granting."],
      sources: [],
    },

    valuation: { methods: [{ id: "board", label: "Board-approved fair value" }], notes: ["Check whether local law requires an independent valuation."] },

    esign: {
      laws: [],
      acceptedMethods: ["typed", "drawn", "otp"],
      exceptions: ["Some documents (share transfers, deeds, notarised documents) may need wet ink or a qualified signature locally."],
      notes: ["Electronic signatures are recognised in most countries for ordinary corporate approvals; check local law for deeds."],
    },

    privacy: { law: "Local data protection law", regulator: "Local data protection authority", url: "", notes: [] },

    templates: { set: null, governingLaw: "local company law" },

    letterhead: {
      footerLines: (c) => {
        const lines: string[] = [];
        const num = c.ids["company-number"]?.trim();
        if (num) lines.push(`Company number: ${num}`);
        if (c.registeredAddress.trim()) lines.push(`Registered office: ${c.registeredAddress.trim()}`);
        const contact = [c.phone, c.email, c.website].map((x) => x?.trim()).filter(Boolean).join(" · ");
        if (contact) lines.push(contact);
        return lines;
      },
      requiredItems: (c) => [
        { label: "Company name", done: c.name.trim().length > 1 },
        { label: "Registered office address", done: c.registeredAddress.trim().length > 8 },
      ],
    },

    payments: { provider: "none", taxLabel: "Tax", billingCurrency: "USD" },

    features: {
      filings: false,
      foreignInvestment: false,
      secretarialDesk: false,
      registers: true,
      certificates: true,
      stampDuty: false,
      payroll: false,
    },

    copy: {
      companyIdLabel: "Company registration number",
      financialYear: "financial year",
      registrar: "companies registry",
      equityPlanShort: "options",
      disclaimer: `Stakethread does not yet track ${name}'s statutory filings. Records here are for your own tracking; check local requirements with an adviser.`,
    },

    sources: [],
  };
}
