import type { Source } from "../types";

/**
 * Primary sources for the Canada pack. Every URL was opened on `checkedOn`. Statute sections link to the
 * Justice Laws consolidation; regulator pages link to the regulator. Secondary sources (law-firm notes, news)
 * are not used for rules: see docs in the project folder jurisdictions/canada/ for the research trail.
 */
const C = "2026-12-03";
const law = (path: string) => `https://laws-lois.justice.gc.ca/eng/${path}`;

export const S = {
  cbca: { label: "Canada Business Corporations Act, R.S.C. 1985, c. C-44", url: law("acts/c-44/"), checkedOn: C },
  cbcaS10: { label: "CBCA s.10(5): corporate name on contracts and invoices", url: law("acts/c-44/section-10.html"), checkedOn: C },
  cbcaS19: { label: "CBCA s.19(4): change of registered office within 15 days", url: law("acts/c-44/section-19.html"), checkedOn: C },
  cbcaS21_1: { label: "CBCA s.21.1: register of individuals with significant control", url: law("acts/c-44/section-21.1.html"), checkedOn: C },
  cbcaS24: { label: "CBCA s.24: shares without nominal or par value", url: law("acts/c-44/section-24.html"), checkedOn: C },
  cbcaS50: { label: "CBCA s.50: securities register", url: law("acts/c-44/section-50.html"), checkedOn: C },
  cbcaS105: { label: "CBCA s.105: director qualifications and resident Canadians", url: law("acts/c-44/section-105.html"), checkedOn: C },
  cbcaS113: { label: "CBCA s.113: notice of change of directors within 15 days", url: law("acts/c-44/section-113.html"), checkedOn: C },
  cbcaS133: { label: "CBCA s.133: annual meetings", url: law("acts/c-44/section-133.html"), checkedOn: C },
  cbcaS142: { label: "CBCA s.142: written resolutions of shareholders", url: law("acts/c-44/section-142.html"), checkedOn: C },
  cbcaS263: { label: "CBCA s.263: annual return", url: law("acts/c-44/section-263.html"), checkedOn: C },
  ccAnnualReturn: { label: "Corporations Canada: annual return, within 60 days after the anniversary date", url: "https://ised-isde.canada.ca/site/corporations-canada/en/node/337", checkedOn: C },
  ccIsc: { label: "Corporations Canada: file individuals with significant control information", url: "https://ised-isde.canada.ca/site/corporations-canada/en/node/426", checkedOn: C },
  cbcr: { label: "Canada Business Corporations Regulations, 2001 (fees, ISC, electronic documents)", url: law("regulations/SOR-2001-512/FullText.html"), checkedOn: C },

  ita: { label: "Income Tax Act, R.S.C. 1985, c. 1 (5th Supp.)", url: law("acts/i-3.3/"), checkedOn: C },
  itaS7: { label: "Income Tax Act s.7: employee stock option benefits", url: law("acts/i-3.3/section-7.html"), checkedOn: C },
  itaS38: { label: "Income Tax Act s.38: taxable capital gain (one-half)", url: law("acts/i-3.3/section-38.html"), checkedOn: C },
  itaS110: { label: "Income Tax Act s.110(1)(d), (d.1) and (0.1)-(1.9): stock option deduction and $200,000 vesting limit", url: law("acts/i-3.3/section-110.html"), checkedOn: C },
  itaS110_6: { label: "Income Tax Act s.110.6: capital gains exemption (QSBC shares)", url: law("acts/i-3.3/section-110.6.html"), checkedOn: C },
  itaS150: { label: "Income Tax Act s.150(1)(a): corporate return within six months after year end", url: law("acts/i-3.3/section-150.html"), checkedOn: C },
  itaS157: { label: "Income Tax Act s.157 and s.248(1) 'balance-due day'", url: law("acts/i-3.3/section-157.html"), checkedOn: C },
  itaS248: { label: "Income Tax Act s.248(1): balance-due day (two or three months)", url: law("acts/i-3.3/section-248.html"), checkedOn: C },
  itr205: { label: "Income Tax Regulations s.205: information returns by the last day of February", url: law("regulations/C.R.C.,_c._945/section-205.html"), checkedOn: C },
  itr108: { label: "Income Tax Regulations s.108: remitting source deductions", url: law("regulations/C.R.C.,_c._945/section-108.html"), checkedOn: C },
  eiRegs19: { label: "Employment Insurance Regulations s.19: Record of Employment within five days", url: law("regulations/SOR-96-332/section-19.html"), checkedOn: C },
  craLcge: { label: "CRA: line 25400, capital gains deduction ($1,250,000 LCGE)", url: "https://www.canada.ca/line-25400", checkedOn: C },
  pmCapitalGains: { label: "Prime Minister of Canada, 2025-03-21: capital gains inclusion rate increase cancelled", url: "https://www.pm.gc.ca/en/news/news-releases/2025/03/21/prime-minister-mark-carney-cancels-proposed-capital-gains-tax-increase", checkedOn: C },

  craIndexation: { label: "CRA: indexation of personal income tax amounts (LCGE $1,275,000 for 2026)", url: "https://www.canada.ca/en/revenue-agency/services/tax/individuals/frequently-asked-questions-individuals/adjustment-personal-income-tax-benefit-amounts.html", checkedOn: C },
  craSecurityOptions: { label: "CRA: employee security options (T2 Schedule 59, T4 codes 38/39/41, withholding)", url: "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/payroll/benefits-allowances/security-options.html", checkedOn: C },
  craDigitalEconomy: { label: "CRA: GST/HST for non-resident digital-economy vendors", url: "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/digital-economy-gsthst/find-out-need-register.html", checkedOn: C },
  itaS125: { label: "Income Tax Act s.125(7): Canadian-controlled private corporation", url: law("acts/i-3.3/section-125.html"), checkedOn: C },
  cbcaS49: { label: "CBCA s.49(4): certificate signed by one director or officer, or a printed or mechanically reproduced signature", url: law("acts/c-44/section-49.html"), checkedOn: C },
  osc13502: { label: "OSC Rule 13-502 Fees (unofficial consolidation current to 2025-03-03): Form 45-106F1 $350; late fee $100 a day, max $5,000 a year", url: "https://www.osc.ca/sites/default/files/2025-03/rule_20250303_13-502_unofficial-consolidation.pdf", checkedOn: C },
  bcSecReg: { label: "BC Securities Regulation, B.C. Reg. 196/97, fee item 16: Form 45-106F1 fee, greater of $200 or 0.03% of BC proceeds", url: "https://free.bcpublications.ca/civix/document/id/complete/statreg/196_97", checkedOn: C },
  onCiaReg: { label: "O. Reg. 400/21 under the Corporations Information Act (Ontario): annual return with the T2 return; CBCA corporations exempt", url: "https://www.ontario.ca/laws/regulation/210400", checkedOn: C },
  bcFees: { label: "BC Registries fee schedule: annual report $43.39", url: "https://www.corporateonline.gov.bc.ca/WebHelp/fee_schedule.htm", checkedOn: C },
  qcCharter: { label: "Charter of the French language, CQLR c. C-11 (ss.41, 52.1, 55), updated to 2026-10-15", url: "https://www.legisquebec.gouv.qc.ca/en/pdf/cs/C-11.pdf", checkedOn: C },
  qcPrivacy: { label: "Act respecting the protection of personal information in the private sector, CQLR c. P-39.1 (Law 25), updated to 2026-10-15", url: "https://www.legisquebec.gouv.qc.ca/en/pdf/cs/P-39.1.pdf", checkedOn: C },
  ni45106Osc: { label: "NI 45-106 Prospectus Exemptions (OSC)", url: "https://www.osc.ca/en/securities-law/instruments-rules-policies/4/45-106", checkedOn: C },
  ni45106Bcsc: { label: "NI 45-106 Prospectus Exemptions (BCSC)", url: "https://www.bcsc.bc.ca/securities-law/law-and-policy/instruments-and-policies/4-distribution-requirements/current/45-106", checkedOn: C },
  f45106F1Tips: { label: "OSC: tips for completing and filing Form 45-106F1 (due 10 days after the distribution)", url: "https://www.osc.ca/sites/default/files/2021-01/45106F1-tips-for-completing-filing.pdf", checkedOn: C },
  ni45110: { label: "NI 45-110 Start-up Crowdfunding Registration and Prospectus Exemptions (BCSC)", url: "https://www.bcsc.bc.ca/securities-law/law-and-policy/instruments-and-policies/4-distribution-requirements/current/45-110", checkedOn: C },

  pipeda: { label: "Personal Information Protection and Electronic Documents Act, S.C. 2000, c. 5", url: law("acts/p-8.6/"), checkedOn: C },
  opcPipeda: { label: "Office of the Privacy Commissioner of Canada: PIPEDA", url: "https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/", checkedOn: C },
  cai: { label: "Commission d'accès à l'information du Québec (Law 25)", url: "https://www.cai.gouv.qc.ca/", checkedOn: C },
  onEca: { label: "Electronic Commerce Act, 2000, S.O. 2000, c. 17 (Ontario)", url: "https://www.ontario.ca/laws/statute/00e17", checkedOn: C },
  bcEta: { label: "Electronic Transactions Act, S.B.C. 2001, c. 10 (British Columbia)", url: "https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/01010_01", checkedOn: C },

  obca: { label: "Business Corporations Act, R.S.O. 1990, c. B.16 (Ontario)", url: "https://www.ontario.ca/laws/statute/90b16", checkedOn: C },
  onEsa: { label: "Employment Standards Act, 2000, S.O. 2000, c. 41 (Ontario)", url: "https://www.ontario.ca/laws/statute/00e41", checkedOn: C },
  bcbca: { label: "Business Corporations Act, S.B.C. 2002, c. 57 (British Columbia)", url: "https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/02057_00", checkedOn: C },
  bcAnnualReport: { label: "BC Registries: annual report within two months of the anniversary date", url: "https://www.corporateonline.gov.bc.ca/WebHelp/overview_annbc.htm", checkedOn: C },
  bcTransparency: { label: "Government of BC: corporate ownership transparency", url: "https://www2.gov.bc.ca/gov/content/justice/anti-money-laundering/quick-glance-government-actions/corporate-ownership-transparency", checkedOn: C },
  abca: { label: "Business Corporations Act, R.S.A. 2000, c. B-9 (Alberta)", url: "https://kings-printer.alberta.ca/1266.cfm?page=B09.cfm&leg_type=Acts&isbncln=9780779855384", checkedOn: C },
  abAnnualReturn: { label: "Government of Alberta: annual returns for corporations", url: "https://www.alberta.ca/corporations-cooperatives-organizations-annual-returns.aspx", checkedOn: C },
  qcReq: { label: "Registraire des entreprises du Québec: annual updating declaration", url: "https://www.quebec.ca/en/businesses-and-self-employed-workers/updating-information/update-information-enterprise-register/annual-updating-declaration", checkedOn: C },
} satisfies Record<string, Source>;
