import type { Instrument } from "@/lib/domain/types";
import { buildCapTable } from "@/lib/domain/captable";

/**
 * Shareholding pattern in the category layout banks, investors and the MGT-7 annual return use:
 * promoters first, then public holders by type and residence. Built from the cap table plus the
 * stakeholder profile (individual or body corporate, resident or not). Pure, unit tested.
 */

export interface PatternProfile {
  name: string;
  category: string;
  residentStatus: string;
}

export type PatternCategory =
  | "promoter_resident"
  | "promoter_nonresident"
  | "individual_resident"
  | "individual_nonresident"
  | "corporate_resident"
  | "corporate_foreign"
  | "employees"
  | "esop_pool";

export const PATTERN_LABELS: Record<PatternCategory, { group: "Promoters and founders" | "Public and investors" | "Employee schemes"; label: string }> = {
  promoter_resident: { group: "Promoters and founders", label: "Promoters: resident Indian" },
  promoter_nonresident: { group: "Promoters and founders", label: "Promoters: non-resident or foreign" },
  individual_resident: { group: "Public and investors", label: "Resident individuals (angels)" },
  individual_nonresident: { group: "Public and investors", label: "Non-resident individuals" },
  corporate_resident: { group: "Public and investors", label: "Indian bodies corporate, funds and AIFs" },
  corporate_foreign: { group: "Public and investors", label: "Foreign investors (FDI, FVCI)" },
  employees: { group: "Employee schemes", label: "Employees and advisors (shares held)" },
  esop_pool: { group: "Employee schemes", label: "ESOP options and pool (fully diluted only)" },
};

export const PATTERN_ORDER: PatternCategory[] = [
  "promoter_resident",
  "promoter_nonresident",
  "individual_resident",
  "individual_nonresident",
  "corporate_resident",
  "corporate_foreign",
  "employees",
  "esop_pool",
];

export interface PatternRow {
  category: PatternCategory;
  group: string;
  label: string;
  holders: number;
  issuedShares: number;
  issuedPct: number;
  fdShares: number;
  fdPct: number;
}

export interface ShareholdingPattern {
  rows: PatternRow[];
  totalIssued: number;
  totalFd: number;
  /** Holders whose profile has no residence on record, counted as resident. */
  unknownResidence: string[];
}

const nameKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export function categorise(holderType: string, profile: PatternProfile | undefined): PatternCategory {
  const nonResident = profile?.residentStatus === "non_resident";
  const corporate = profile ? profile.category !== "individual" : false;
  if (holderType === "pool") return "esop_pool";
  if (holderType === "founder") return nonResident ? "promoter_nonresident" : "promoter_resident";
  if (holderType === "employee" || holderType === "advisor") return "employees";
  if (corporate) return nonResident ? "corporate_foreign" : "corporate_resident";
  return nonResident ? "individual_nonresident" : "individual_resident";
}

export function buildShareholdingPattern(instruments: Instrument[], profiles: PatternProfile[]): ShareholdingPattern {
  const cap = buildCapTable(instruments);
  const byName = new Map(profiles.map((p) => [nameKey(p.name), p]));
  const acc = new Map<PatternCategory, { holders: Set<string>; issued: number; fd: number }>();
  const unknown = new Set<string>();

  for (const h of cap.holdings) {
    const profile = byName.get(nameKey(h.holder));
    if (h.holderType !== "pool" && (!profile || !profile.residentStatus || profile.residentStatus === "unknown")) unknown.add(h.holder);
    // ESOP grants held by employees are options, not shares: they belong in the pool line, not the share count.
    const optionShares = h.fdShares - h.issuedShares;
    const cat = categorise(h.holderType, profile);
    if (cat !== "esop_pool" && h.issuedShares === 0) {
      // Option holders with no shares only appear in the pool line.
      if (optionShares > 0) {
        const pool = acc.get("esop_pool") ?? { holders: new Set<string>(), issued: 0, fd: 0 };
        pool.fd += optionShares;
        acc.set("esop_pool", pool);
      }
      continue;
    }
    const a = acc.get(cat) ?? { holders: new Set<string>(), issued: 0, fd: 0 };
    if (h.issuedShares > 0 || cat === "esop_pool") a.holders.add(h.holder);
    a.issued += cat === "esop_pool" ? 0 : h.issuedShares;
    a.fd += cat === "esop_pool" ? h.fdShares : h.issuedShares;
    acc.set(cat, a);
    if (cat !== "esop_pool" && optionShares > 0) {
      const pool = acc.get("esop_pool") ?? { holders: new Set<string>(), issued: 0, fd: 0 };
      pool.fd += optionShares;
      acc.set("esop_pool", pool);
    }
  }

  const totalIssued = cap.totalIssued;
  const totalFd = cap.totalFd;
  const rows: PatternRow[] = PATTERN_ORDER.filter((c) => acc.has(c)).map((c) => {
    const a = acc.get(c)!;
    return {
      category: c,
      group: PATTERN_LABELS[c].group,
      label: PATTERN_LABELS[c].label,
      holders: a.holders.size,
      issuedShares: a.issued,
      issuedPct: totalIssued > 0 ? a.issued / totalIssued : 0,
      fdShares: a.fd,
      fdPct: totalFd > 0 ? a.fd / totalFd : 0,
    };
  });
  return { rows, totalIssued, totalFd, unknownResidence: [...unknown].sort() };
}
