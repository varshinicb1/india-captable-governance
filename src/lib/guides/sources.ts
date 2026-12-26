/** Where each rule on the guides can be read. Every link says whose copy it is. */
export interface Source {
  rule: string;
  says: string;
  href: string;
  /** Link text: whose page it is. */
  site: string;
}

const ITD = "Income Tax Department's copy of the Act";
const CAIRR = "ca2013.com, a free text of the Act and rules";

export const ACT = {
  s42: { href: "https://www.incometaxindia.gov.in/w/section-42-118", site: ITD },
  s92: { href: "https://www.incometaxindia.gov.in/w/section-92-92", site: ITD },
  s117: { href: "https://www.incometaxindia.gov.in/w/section-117-88", site: ITD },
  s137: { href: "https://www.incometaxindia.gov.in/w/section-137-79", site: ITD },
  s161: { href: "https://www.incometaxindia.gov.in/w/section-161-77", site: ITD },
  s39: { href: "https://ca2013.com/allotment-of-securities-by-company/", site: CAIRR },
  s46: { href: "https://ca2013.com/certificate-of-shares/", site: CAIRR },
  s56: { href: "https://ca2013.com/transfer-and-transmission-of-securities/", site: CAIRR },
  s62: { href: "https://ca2013.com/further-issue-of-share-capital/", site: CAIRR },
  s168: { href: "https://ca2013.com/168-resignation-of-director/", site: CAIRR },
  s173: { href: "https://ca2013.com/173-meetings-of-board/", site: CAIRR },
  s175: { href: "https://ca2013.com/175-passing-of-resolution-by-circulation/", site: CAIRR },
  s179: { href: "https://ca2013.com/179-powers-of-board/", site: CAIRR },
  small: { href: "https://ca2013.com/section-285-small-company/", site: CAIRR },
} as const;

export const RULE = {
  allotment12: { href: "https://ca2013.com/rule-12-companies-prospectus-and-allotment-of-securities-rules2014/", site: CAIRR },
  allotment14: { href: "https://ca2013.com/rule-14-companies-prospectus-and-allotment-of-securities-rules2014/", site: CAIRR },
  capital5: { href: "https://ca2013.com/rule-5-companies-share-capital-and-debentures-rules-2014/", site: CAIRR },
  capital12: { href: "https://ca2013.com/rule-12-companies-share-capital-and-debentures-rules-2014/", site: CAIRR },
  management11: { href: "https://ca2013.com/rule-11-companies-management-and-administration-rules-2014/", site: CAIRR },
  directors8: { href: "https://ca2013.com/rule-8-companies-appointment-and-qualification-of-directors-rules2014/", site: CAIRR },
  directors18: { href: "https://ca2013.com/rule-18-companies-appointment-and-qualification-of-directors-rules2014/", site: CAIRR },
  fees12: { href: "https://ca2013.com/rule-12-companies-registration-offices-and-fees-rules-2014/", site: CAIRR },
  privateExemption: { href: "https://ca2013.com/wp-content/uploads/2015/09/GSR-464-E.pdf", site: "Gazette notification G.S.R. 464(E), copy on ca2013.com" },
} as const;

export const OFFICIAL = {
  mca: { href: "https://www.mca.gov.in", site: "Ministry of Corporate Affairs" },
  indiaCode: { href: "https://indiacode.gov.in/act/d4bd5677-4fad-4795-8197-fd05bf0a00f8", site: "India Code" },
  pas3Kit: { href: "https://www.mca.gov.in/content/dam/mca-af-forms/instruction-kits/Instruction_Kit_PAS-3.pdf", site: "MCA instruction kit for PAS-3 (PDF)" },
  femaReporting: { href: "https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=11723", site: "Reserve Bank of India" },
  rbiReporting: { href: "https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=10202", site: "RBI Master Direction on Reporting" },
  lsf: { href: "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12393&Mode=0", site: "RBI circular, 30 September 2022" },
  extension: {
    href: "https://taxguru.in/company-law/mca-extends-aoc-4-filing-31-december-2026-mgt-7-31-january-2027-without-additional-fees.html",
    site: "Text of the circular on taxguru.in",
  },
  sh1: { href: "https://ca2013.com/wp-content/uploads/2015/07/sh-1.pdf", site: "Form SH-1 as notified (PDF), copy on ca2013.com" },
} as const;
