import type { Source } from "../types";
import { S } from "./sources";

/**
 * Provincial company-law data, for the later `ca-on`, `ca-bc`, `ca-ab` and `ca-qc` packs and for help text in the
 * federal pack. Not used for deadlines yet: those need the provincial packs and their own review.
 * `certainty: "verify"` means a Canadian lawyer must confirm before the app states it as settled.
 */
export interface ProvinceCompanyLaw {
  code: "fed" | "ON" | "BC" | "AB" | "QC";
  statute: Source;
  registry: string;
  /** Shares may have a par value. */
  parValueAllowed: boolean;
  directorResidency: { rule: string; certainty: "rule" | "verify"; source: Source };
  annualFiling: { rule: string; certainty: "rule" | "verify"; source: Source };
  beneficialOwnership: { rule: string; publicRegistry: boolean; certainty: "rule" | "verify"; source: Source };
  constatingDocuments: string[];
  notes: string[];
}

export const PROVINCES: ProvinceCompanyLaw[] = [
  {
    code: "fed",
    statute: S.cbca,
    registry: "Corporations Canada",
    parValueAllowed: false,
    directorResidency: { rule: "At least 25% of directors must be resident Canadians; at least one if there are fewer than four.", certainty: "rule", source: S.cbcaS105 },
    annualFiling: { rule: "Annual return with ISC information within 60 days after the anniversary date ($12 online).", certainty: "rule", source: S.ccAnnualReturn },
    beneficialOwnership: { rule: "ISC register (25% of votes or value, or control in fact) filed with Corporations Canada annually and within 15 days of a change; partly public since 2024-01-22.", publicRegistry: true, certainty: "rule", source: S.ccIsc },
    constatingDocuments: ["Articles of incorporation", "By-laws"],
    notes: [],
  },
  {
    code: "ON",
    statute: S.obca,
    registry: "Ontario Business Registry",
    parValueAllowed: false,
    directorResidency: { rule: "No residency requirement (removed in 2021).", certainty: "verify", source: S.obca },
    annualFiling: { rule: "Annual return through the Ontario Business Registry, within the time for filing the T2 return for the last completed tax year (O. Reg. 400/21 s.3(3)). CBCA corporations are exempt from the Ontario annual return.", certainty: "rule", source: S.onCiaReg },
    beneficialOwnership: { rule: "Private ISC register kept at the registered office since 2023-01-01; not filed publicly.", publicRegistry: false, certainty: "verify", source: S.obca },
    constatingDocuments: ["Articles of incorporation", "By-laws"],
    notes: ["Employment contracts: non-competes banned since 2021-10-25 except executives and sale of business (ESA s.67.2)."],
  },
  {
    code: "BC",
    statute: S.bcbca,
    registry: "BC Registries",
    parValueAllowed: true,
    directorResidency: { rule: "No residency requirement.", certainty: "verify", source: S.bcbca },
    annualFiling: { rule: "Annual report within two months of the anniversary date ($43.39); two missed years can lead to dissolution.", certainty: "rule", source: S.bcAnnualReport },
    beneficialOwnership: { rule: "Private transparency register (Part 4.1). A public registry is announced but not live.", publicRegistry: false, certainty: "rule", source: S.bcTransparency },
    constatingDocuments: ["Notice of Articles (public)", "Articles (kept at the records office)"],
    notes: ["Special resolution: two-thirds by default; articles may set between two-thirds and three-quarters."],
  },
  {
    code: "AB",
    statute: S.abca,
    registry: "Alberta Corporate Registry (through registry agents)",
    parValueAllowed: false,
    directorResidency: { rule: "No residency requirement (removed in 2021).", certainty: "verify", source: S.abca },
    annualFiling: { rule: "Annual return through a registry agent each year around the anniversary month; the registry sends a reminder one month before. Exact deadline to confirm.", certainty: "verify", source: S.abAnnualReturn },
    beneficialOwnership: { rule: "Private ISC register (ABCA s.21.1).", publicRegistry: false, certainty: "verify", source: S.abca },
    constatingDocuments: ["Articles of incorporation", "By-laws"],
    notes: [],
  },
  {
    code: "QC",
    statute: S.qcReq,
    registry: "Registraire des entreprises du Québec",
    parValueAllowed: false,
    directorResidency: { rule: "No residency requirement.", certainty: "verify", source: S.qcReq },
    annualFiling: { rule: "Annual updating declaration between May 15 and November 15, or with the CO-17 return within six months of year end.", certainty: "rule", source: S.qcReq },
    beneficialOwnership: { rule: "Ultimate beneficiaries are declared to the enterprise register and published since 2023-03-31.", publicRegistry: true, certainty: "rule", source: S.qcReq },
    constatingDocuments: ["Articles", "By-laws"],
    notes: ["Charter of the French language: contracts of adhesion in French first (s.55), software available in French where a French version exists (s.52.1), employment documents in French (s.41)."],
  },
];
