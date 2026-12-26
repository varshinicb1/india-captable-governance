import type { Metadata } from "next";
import { GUIDE_PATHS, type GuideId } from "./paths";

/** The day the statutes, rules and circulars behind the guides were last opened and read. */
export const SOURCES_READ_ON = "2026-12-26";

export interface GuideMeta {
  /** Browser and search title, without the site name. */
  title: string;
  /** Short name for links. */
  name: string;
  /** What the reader gets, for links on the home page and other guides. */
  blurb: string;
  description: string;
  related: GuideId[];
  /**
   * The CA or company secretary who checked the facts on the page, and when. Null prints a blank line to sign.
   * Fill this in only with a real person's own confirmation.
   */
  checkedBy: { name: string; membership: string; date: string } | null;
}

export const GUIDES: Record<GuideId, GuideMeta> = {
  resolutions: {
    title: "Board resolution format for companies",
    name: "Board resolution formats",
    blurb: "Seven formats to copy: allotment, ESOP, directors and bank accounts.",
    description:
      "Board resolution formats for an Indian private company: allotment of shares, ESOP grant, director appointment and bank account. Copy the text and fill the blanks.",
    related: ["pas3", "mgt14", "shareCertificate"],
    checkedBy: null,
  },
  resolutionAllotment: {
    title: "Board resolution for allotment of shares",
    name: "Allotment of shares resolution",
    blurb: "The board's resolution that allots the shares and starts the PAS-3 clock.",
    description:
      "Copy a board resolution format for allotment of shares under the Companies Act, 2013, with what to check before the meeting and the PAS-3 date after it.",
    related: ["pas3", "shareCertificate", "mgt14"],
    checkedBy: null,
  },
  resolutionEsop: {
    title: "Board resolution for ESOP grant and plan",
    name: "ESOP resolution",
    blurb: "One format to approve the plan, one to grant options to named employees.",
    description:
      "Copy board resolution formats to approve an ESOP plan and grant options, with the one-year minimum vesting rule and the members' approval you need first.",
    related: ["mgt14", "pas3", "resolutionAllotment"],
    checkedBy: null,
  },
  resolutionDirector: {
    title: "Board resolution to appoint a director",
    name: "Director appointment resolution",
    blurb: "Appoint an additional director, or note a resignation, and file DIR-12.",
    description:
      "Copy a board resolution format to appoint an additional director or note a resignation, with DIR-2 consent, DIR-12 in 30 days and how long the term lasts.",
    related: ["resolutionBank", "lateFees", "annualFilings"],
    checkedBy: null,
  },
  resolutionBank: {
    title: "Board resolution to open a bank account",
    name: "Bank account resolution",
    blurb: "Open a current account, or change who can operate it.",
    description:
      "Copy a board resolution format for opening a company bank account or changing its signatories, with who can sign, how they operate it and what the bank asks for.",
    related: ["resolutionDirector", "resolutionAllotment", "annualFilings"],
    checkedBy: null,
  },
  shareCertificate: {
    title: "Share certificate format in Form SH-1",
    name: "Share certificate format (SH-1)",
    blurb: "The official layout to copy, who signs it and how soon it is due.",
    description:
      "Share certificate format in Form SH-1 to copy, with who signs it, the two-month time limit after allotment, and when shares must be in demat form instead.",
    related: ["resolutionAllotment", "pas3", "lateFees"],
    checkedBy: null,
  },
  annualFilings: {
    title: "AOC-4 and MGT-7 due dates, FY 2025-26",
    name: "AOC-4 and MGT-7 due dates",
    blurb: "Usual and extended dates, and your own dates from your AGM.",
    description:
      "AOC-4 and MGT-7 due dates for FY 2025-26, including the MCA extension to 31 December 2026 and 31 January 2027. Work out your own dates from your AGM.",
    related: ["lateFees", "mgt14", "resolutionDirector"],
    checkedBy: null,
  },
  lateFees: {
    title: "MCA late fee calculator for ROC forms",
    name: "MCA late fee calculator",
    blurb: "Estimate the extra fee on AOC-4, MGT-7, PAS-3, MGT-14 and more.",
    description:
      "Estimate the MCA additional fee for a late AOC-4, MGT-7, PAS-3, MGT-14, DIR-12, ADT-1 or DPT-3, and the RBI late submission fee for FC-GPR.",
    related: ["annualFilings", "pas3", "fcGpr"],
    checkedBy: null,
  },
  pas3: {
    title: "Form PAS-3 due date and documents",
    name: "Issuing shares: Form PAS-3",
    blurb: "15 days for a private placement, 30 days for other issues.",
    description:
      "Form PAS-3 is due 15 days after a private placement and 30 days after other share issues. Find your date, the documents to attach and the cost of filing late.",
    related: ["resolutionAllotment", "mgt14", "fcGpr"],
    checkedBy: null,
  },
  fcGpr: {
    title: "Form FC-GPR due date and documents",
    name: "Foreign investment: Form FC-GPR",
    blurb: "Report shares issued to a foreign investor within 30 days.",
    description:
      "Form FC-GPR is due within 30 days of issuing shares to a foreign investor. Find your date, the documents banks ask for, and the RBI late submission fee.",
    related: ["pas3", "resolutionAllotment", "lateFees"],
    checkedBy: null,
  },
  mgt14: {
    title: "Form MGT-14 due date and resolutions",
    name: "Special resolutions: Form MGT-14",
    blurb: "What to file within 30 days, and what private companies can skip.",
    description:
      "Form MGT-14 is due within 30 days of a special resolution. See which resolutions need it, what private companies can skip, and what to file before an offer.",
    related: ["pas3", "resolutionEsop", "lateFees"],
    checkedBy: null,
  },
};

/** The order guides appear in on the home page. The four resolution pages sit under their hub. */
export const HOME_GUIDES: GuideId[] = ["resolutions", "shareCertificate", "annualFilings", "lateFees", "pas3", "fcGpr", "mgt14"];

export const RESOLUTION_GUIDES: GuideId[] = ["resolutionAllotment", "resolutionEsop", "resolutionDirector", "resolutionBank"];

export function guideMetadata(id: GuideId): Metadata {
  const { title, description } = GUIDES[id];
  const url = GUIDE_PATHS[id];
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, type: "article" } };
}
