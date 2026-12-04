import type { Source } from "../types";

/**
 * Primary sources for the US (Delaware) pack. Statutes and regulations link to the official codes
 * (delcode.delaware.gov, uscode.house.gov, ecfr.gov) or the regulator's own page. `checkedOn` is set only where
 * the page itself was read for this pack; the rest are long-standing code sections that US counsel must re-read
 * before the pack moves from "beta" to "full".
 */
const usc = (title: number, section: string) =>
  `https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title${title}-section${section}&num=0&edition=prelim`;

export const S = {
  dgcl: { label: "Delaware General Corporation Law, 8 Del. C. ch. 1", url: "https://delcode.delaware.gov/title8/c001/index.html" },
  dgclStock: { label: "DGCL subchapter V (stock: ss.151-174, incl. 151(f), 152, 153, 157, 158, 202)", url: "https://delcode.delaware.gov/title8/c001/sc05/index.html" },
  dgclMeetings: { label: "DGCL subchapter VII (meetings and consents: ss.211-231, incl. 219, 224, 228)", url: "https://delcode.delaware.gov/title8/c001/sc07/index.html" },
  dgclDirectors: { label: "DGCL subchapter IV (directors and officers: ss.141-146, incl. 141(f), 144)", url: "https://delcode.delaware.gov/title8/c001/sc04/index.html" },
  dgclAmend: { label: "DGCL subchapter VIII (amending the certificate: ss.241-246, incl. 242)", url: "https://delcode.delaware.gov/title8/c001/sc08/index.html" },
  deFranchiseLaw: { label: "8 Del. C. ch. 5 (corporation franchise tax, ss.501-503)", url: "https://delcode.delaware.gov/title8/c005/index.html" },
  deFranchise: { label: "Delaware Division of Corporations: Annual Report and Tax Information", url: "https://corp.delaware.gov/frtax/", checkedOn: "2026-12-03" },
  deFranchiseCalc: { label: "Delaware Division of Corporations: How to calculate franchise taxes", url: "https://corp.delaware.gov/frtaxcalc/", checkedOn: "2026-12-03" },
  irc83: { label: "26 U.S.C. 83 (property transferred for services; 83(b) election)", url: usc(26, "83") },
  reg1_83_2: { label: "26 CFR 1.83-2 (manner of making an 83(b) election)", url: "https://www.ecfr.gov/current/title-26/section-1.83-2" },
  form15620: { label: "IRS Form 15620, Section 83(b) Election (Rev. 4-2025)", url: "https://www.irs.gov/pub/irs-pdf/f15620.pdf", checkedOn: "2026-12-03" },
  irc409A: { label: "26 U.S.C. 409A (nonqualified deferred compensation)", url: usc(26, "409A") },
  reg409A: { label: "26 CFR 1.409A-1(b)(5)(iv)(B) (valuation of service recipient stock)", url: "https://www.ecfr.gov/current/title-26/section-1.409A-1" },
  irc422: { label: "26 U.S.C. 422 (incentive stock options)", url: usc(26, "422") },
  reg1_422_4: { label: "26 CFR 1.422-4 ($100,000 limitation for ISOs)", url: "https://www.ecfr.gov/current/title-26/section-1.422-4" },
  irc56: { label: "26 U.S.C. 56(b)(3) (AMT adjustment for ISOs)", url: usc(26, "56") },
  irc1202: { label: "26 U.S.C. 1202 (qualified small business stock)", url: usc(26, "1202") },
  obbba: { label: "Public Law 119-21 (H.R. 1, 119th Congress), enacted 4 July 2025", url: "https://www.congress.gov/bill/119th-congress/house-bill/1" },
  irc6038A: { label: "26 U.S.C. 6038A (Form 5472, 25% foreign-owned US corporations)", url: usc(26, "6038A") },
  irc6072: { label: "26 U.S.C. 6072 (time for filing income tax returns)", url: usc(26, "6072") },
  irc7503: { label: "26 U.S.C. 7503 (deadline on Saturday, Sunday or legal holiday)", url: usc(26, "7503") },
  holidays: { label: "5 U.S.C. 6103 (federal legal public holidays)", url: usc(5, "6103") },
  i1120: { label: "IRS Instructions for Form 1120", url: "https://www.irs.gov/instructions/i1120" },
  i5472: { label: "IRS Instructions for Form 5472", url: "https://www.irs.gov/instructions/i5472" },
  i3921: { label: "IRS Instructions for Forms 3921 and 3922", url: "https://www.irs.gov/instructions/i3921" },
  iw2: { label: "IRS General Instructions for Forms W-2 and W-3", url: "https://www.irs.gov/instructions/iw2w3" },
  i1099nec: { label: "IRS Instructions for Forms 1099-MISC and 1099-NEC", url: "https://www.irs.gov/instructions/i1099mec" },
  f941: { label: "IRS About Form 941", url: "https://www.irs.gov/forms-pubs/about-form-941" },
  f940: { label: "IRS About Form 940", url: "https://www.irs.gov/forms-pubs/about-form-940" },
  rule503: { label: "17 CFR 230.503 (Form D filing)", url: "https://www.ecfr.gov/current/title-17/section-230.503" },
  rule501: { label: "17 CFR 230.501 (accredited investor)", url: "https://www.ecfr.gov/current/title-17/section-230.501" },
  rule506: { label: "17 CFR 230.506 (Rule 506(b) and 506(c))", url: "https://www.ecfr.gov/current/title-17/section-230.506" },
  rule701: { label: "17 CFR 230.701 (compensatory benefit plans)", url: "https://www.ecfr.gov/current/title-17/section-230.701" },
  regCf: { label: "SEC Regulation Crowdfunding: Guidance for Issuers", url: "https://www.sec.gov/resources-small-businesses/regulation-crowdfunding-guidance-issuers", checkedOn: "2026-12-03" },
  nasaaEfd: { label: "NASAA Electronic Filing Depository (state Form D notice filings)", url: "https://www.efdnasaa.org/" },
  nasaaFeeMatrix: { label: "NASAA EFD Form D fee schedule (as of 1 Oct 2026)", url: "https://www.nasaa.org/wp-content/uploads/efd/Form-D-fees-matrix.pdf", checkedOn: "2026-12-03" },
  caSosSi: { label: "California Secretary of State: Corporations Statement of Information", url: "https://www.sos.ca.gov/business-programs/business-entities/forms/corporations-statement-information", checkedOn: "2026-12-03" },
  caFtb1060: { label: "California FTB Publication 1060, Guide for Corporations Starting Business in California", url: "https://www.ftb.ca.gov/forms/misc/1060.html", checkedOn: "2026-12-03" },
  nyBiennial: { label: "New York Department of State: Biennial Statements", url: "https://dos.ny.gov/biennial-statements-business-corporations-and-limited-liability-companies", checkedOn: "2026-12-03" },
  wyFees: { label: "Wyoming Secretary of State: Business fee schedule and annual report worksheet", url: "https://sos.wyo.gov/forms/business/general/arworksheet.pdf", checkedOn: "2026-12-03" },
  wyStatutes: { label: "Wyoming Statutes Title 17 (W.S. 17-16-1630, annual report)", url: "https://wyoleg.gov/statutes/compress/title17.pdf" },
  nvBusinessLicense: { label: "Nevada Revised Statutes ch. 76 (state business license)", url: "https://www.leg.state.nv.us/NRS/NRS-076.html" },
  nvAnnualList: { label: "Nevada Revised Statutes ch. 78 (NRS 78.150 annual list)", url: "https://www.leg.state.nv.us/NRS/NRS-078.html" },
  calCorp25102: { label: "California Corporations Code 25102 (incl. 25102(o))", url: "https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CORP&sectionNum=25102" },
  fincenBoi: { label: "FinCEN: Beneficial Ownership Information Reporting", url: "https://www.fincen.gov/boi", checkedOn: "2026-12-03" },
  i9: { label: "8 CFR 274a.2 (Form I-9 verification)", url: "https://www.ecfr.gov/current/title-8/section-274a.2" },
  newHire: { label: "42 U.S.C. 653a (state directory of new hires)", url: usc(42, "653a") },
  esign: { label: "ESIGN Act, 15 U.S.C. 7001-7031", url: usc(15, "7001") },
  ueta: { label: "Delaware Uniform Electronic Transactions Act, 6 Del. C. ch. 12A (UETA, adopted in 49 states and DC)", url: "https://delcode.delaware.gov/title6/c012a/index.html" },
  ccpa: { label: "California Consumer Privacy Act / CPRA (California Privacy Protection Agency)", url: "https://cppa.ca.gov/regulations/" },
  ccpaThresholds: { label: "CPPA: Updated monetary thresholds in the CCPA", url: "https://www.cppa.ca.gov/regulations/cpi_adjustment.html" },
  txFranchise: { label: "Texas Comptroller: Franchise Tax", url: "https://comptroller.texas.gov/taxes/franchise/", checkedOn: "2026-12-03" },
  mnNoncompete: { label: "Minnesota Statutes 181.988 (non-compete agreements void)", url: "https://www.revisor.mn.gov/statutes/cite/181.988" },
  waNoncompete: { label: "Washington ESHB 1155 (2026), non-competition covenants", url: "https://app.leg.wa.gov/billsummary?BillNumber=1155&Year=2025" },
  ftcNoncompete: { label: "FTC statement acceding to vacatur of the Non-Compete Clause Rule (5 Sep 2025)", url: "https://www.ftc.gov/system/files/ftc_gov/pdf/ferguson-holyoak-statement-re-noncompete-acceding-vacatur.pdf", checkedOn: "2026-12-03" },
} satisfies Record<string, Source>;
