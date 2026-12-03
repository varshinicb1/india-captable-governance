import type { JurisdictionPack } from "./types";
import { isCountryCode } from "./countries";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Structural checks every pack must pass. Returns a list of problems (empty = fine). Run for every registered pack
 * by jurisdictions.test.ts, so a pack with a missing piece fails CI, not a customer.
 */
export function packProblems(p: JurisdictionPack): string[] {
  const out: string[] = [];
  const need = (ok: unknown, msg: string) => {
    if (!ok) out.push(msg);
  };
  need(/^[a-z]{2}(-[a-z0-9]{1,8})?$/.test(p.code) || p.code.startsWith("basic-"), `code "${p.code}" must be iso2 or iso2-sub, lower case`);
  need(isCountryCode(p.country), `country "${p.country}" is not an ISO 3166-1 alpha-2 code we know`);
  need(/^\d+\.\d+\.\d+$/.test(p.version), "version must be semver");
  need(ISO.test(p.reviewedOn) && ISO.test(p.reviewDueBy) && p.reviewDueBy > p.reviewedOn, "reviewedOn / reviewDueBy must be ISO dates, due after reviewed");
  need(/^[A-Z]{3}$/.test(p.locale.currency), "locale.currency must be ISO 4217");
  need(p.locale.languages.length > 0, "locale.languages needs at least one language");
  need(p.locale.fiscalYearStart.month >= 1 && p.locale.fiscalYearStart.month <= 12, "fiscalYearStart.month 1-12");
  try {
    new Intl.NumberFormat(p.locale.numberLocale, { style: "currency", currency: p.locale.currency }).format(1);
    new Intl.DateTimeFormat(p.locale.numberLocale, { timeZone: p.locale.timeZone }).format(0);
  } catch (e) {
    out.push(`locale does not format: ${(e as Error).message}`);
  }

  need(p.entityTypes.length > 0, "at least one entity type");
  need(p.entityTypes.filter((e) => e.default).length === 1, "exactly one default entity type");
  need(new Set(p.entityTypes.map((e) => e.id)).size === p.entityTypes.length, "entity type ids unique");

  need(new Set(p.identifiers.map((i) => i.id)).size === p.identifiers.length, "identifier ids unique");
  for (const id of p.identifiers) {
    need(id.validate("").status === "empty", `identifier ${id.id}: empty value must validate as "empty"`);
    if (id.example) need(id.validate(id.example).status !== "error", `identifier ${id.id}: its own example fails validation`);
  }

  need(p.shareClasses.some((s) => s.kind === "equity"), "share classes must include equity");
  need(p.registers.some((r) => r.view === "members"), "registers must include a members register");

  const full = p.tier !== "basic";
  if (full) {
    need(p.sources.length > 0 && p.sources.every((s) => s.url.startsWith("https://")), "full/beta packs list https sources");
    need(p.filings.eventForms.every((f) => f.source?.url.startsWith("https://")), "every event form has an https source");
    need(p.esign.laws.length > 0, "esign.laws must cite the e-signature law");
    need(p.privacy.url.startsWith("https://"), "privacy.url must be https");
  } else {
    need(p.filings.recurring("2026-01-01", "2026-12-31", { entityType: "company", indirectTax: true, payroll: true }).length === 0, "basic packs must not list statutory deadlines");
    need(p.filings.lateFee === undefined && p.equityPlan.exerciseTax === undefined, "basic packs must not estimate fees or tax");
    need(p.templates.set === null, "basic packs have no legal templates");
  }

  const profile = { entityType: p.entityTypes.find((e) => e.default)!.id, indirectTax: true, payroll: true };
  const dl = p.filings.recurring("2026-01-01", "2027-12-31", profile);
  need(new Set(dl.map((d) => d.key)).size === dl.length, "recurring deadline keys must be unique");
  for (const d of dl) {
    if (!ISO.test(d.dueDate)) out.push(`deadline ${d.key}: dueDate ${d.dueDate} is not ISO`);
    if (d.dueDate < "2026-01-01" || d.dueDate > "2027-12-31") out.push(`deadline ${d.key}: ${d.dueDate} is outside the window asked for`);
  }

  const lh = { name: "Example Co", registeredAddress: "1 Example Street, Example City", ids: {} };
  need(Array.isArray(p.letterhead.footerLines(lh)), "letterhead.footerLines returns lines");
  need(p.letterhead.requiredItems(lh).length > 0, "letterhead.requiredItems lists at least one item");
  return out;
}
