import type { OrbitPose } from "@/components/brand/OrbitMascot";

/**
 * Guided tours, one per kind of user.
 *
 * The founder tour teaches how an Indian private limited company actually runs (shares, money in,
 * ESOPs, board meetings, the AGM and ROC filings, monthly taxes) and shows where each job lives in the
 * app, using the user's own sample company. The CA/CS tour shows how a practice runs many clients.
 *
 * Placeholders, filled in at run time:
 *   {app}      product name            {company}  sample company name
 *   {slug}     sample company slug     {ops}      its operations id
 *   {clients}  number of sample companies
 *
 * Facts are written for private companies under the Companies Act, 2013 as of Dec 2026. They are
 * a plain-language guide, not legal advice; the done step says so.
 */

export type TourKind = "founder" | "practice";

export interface TourStep {
  id: string;
  /** Short chapter name shown above the title, e.g. "How a company works". */
  chapter: string;
  title: string;
  /** One or two sentences. */
  description: string;
  /** Up to three short facts. */
  points?: string[];
  /** One line: what the app does for you here. */
  app?: string;
  pose: OrbitPose;
  /** Navigate here before showing the step (may include a query string). */
  route?: string;
  /** CSS selector of the element to spotlight. Omit for a centred card. */
  target?: string;
}

export const FOUNDER_TOUR: TourStep[] = [
  {
    id: "welcome",
    chapter: "Welcome",
    title: "Meet {company}",
    description:
      "This is your own sample company, filled with made-up data so you can click anything safely. Only you can see it. In 3 minutes you'll learn how a company runs in India, and where each job lives in {app}.",
    pose: "wave",
    route: "/dashboard?company={ops}",
  },
  {
    id: "today",
    chapter: "Your day",
    title: "Start every day on Today",
    description: "Everything that needs you, sorted by what waiting costs. Red means you are already paying a fine.",
    app: "Each item has one button: file, pay, collect or sign.",
    pose: "point",
    route: "/dashboard?company={ops}",
    target: '[data-tour="nav:/dashboard"]',
  },
  {
    id: "company",
    chapter: "How a company works",
    title: "Your company is a legal person",
    description:
      "A private limited company is registered with the Registrar of Companies (ROC) under the Companies Act, 2013. It owns things, signs contracts and pays tax on its own.",
    points: [
      "It needs at least 2 directors and 2 shareholders.",
      "The ROC gives it a 21-character CIN, shown under the name.",
      "Its rulebook is the MoA (what it may do) and AoA (how it's run).",
    ],
    app: "Your CIN, documents and next step sit at the top of the company page.",
    pose: "think",
    route: "/startups/{slug}?tab=captable",
    target: '[data-tour="company-header"]',
  },
  {
    id: "shares",
    chapter: "How a company works",
    title: "Shareholders own it",
    description:
      "Ownership is split into shares, usually ₹10 each (the face value). Founders take shares at incorporation; the cap table lists who holds what.",
    points: [
      "Investors usually get CCPS: preference shares that convert to equity later.",
      "Every new share issued dilutes everyone's percentage.",
      "Fully diluted counts ESOPs and notes that will become shares.",
    ],
    app: "The cap table updates itself from every allotment and transfer.",
    pose: "point",
    route: "/startups/{slug}?tab=captable",
    target: '[data-tour="tab:captable"]',
  },
  {
    id: "raise",
    chapter: "How a company works",
    title: "Raising money, step by step",
    description: "Investors don't buy existing shares; the company issues new ones. The law sets the order.",
    points: [
      "Board approves, then shareholders pass a special resolution (MGT-14 within 30 days).",
      "Offer by private placement letter (PAS-4); money must come from the investor's own bank account.",
      "Allot within 60 days, then file PAS-3 within 15 days (30 for a rights or bonus issue). Foreign money also needs FC-GPR within 30 days.",
    ],
    app: "The round modeler shows dilution before you sign a term sheet.",
    pose: "think",
    route: "/startups/{slug}?tab=round",
    target: '[data-tour="tab:round"]',
  },
  {
    id: "esop",
    chapter: "How a company works",
    title: "ESOPs: shares for your team",
    description: "An ESOP pool sets aside shares to grant to employees, who buy them later at a fixed price.",
    points: [
      "The scheme needs a special resolution of shareholders.",
      "Vesting must be at least 1 year; most use 4 years with a 1-year cliff.",
      "Tax is due on exercise; eligible startups can defer it.",
    ],
    app: "Grants and vesting sit in the cap table; the ESOP register writes itself.",
    pose: "point",
    route: "/startups/{slug}?tab=registers",
    target: '[data-tour="tab:registers"]',
  },
  {
    id: "board",
    chapter: "How a company works",
    title: "Directors run it: board meetings",
    description: "Shareholders own the company; the board of directors makes the big decisions, in meetings.",
    points: [
      "4 meetings a year, no more than 120 days apart (startups: one each half-year).",
      "Send notice at least 7 days ahead, with the agenda.",
      "Write and sign minutes within 30 days, and keep them at the office.",
    ],
    app: "Board meetings drafts the notice, agenda and minutes for you.",
    pose: "think",
    route: "/boardroom?company={ops}",
    target: '[data-tour="nav:/studio"]',
  },
  {
    id: "annual",
    chapter: "How a company works",
    title: "Once a year: AGM and ROC filings",
    description: "After the financial year ends on 31 March, accounts are audited and shareholders meet at the AGM.",
    points: [
      "Hold the AGM by 30 September.",
      "File AOC-4 (accounts) within 30 days and MGT-7/7A (annual return) within 60 days. Late fee: ₹100 a day per form.",
      "Directors file KYC (DIR-3 KYC) once every 3 years.",
    ],
    app: "Filings prepares each form from your registers, ready for your CS to check.",
    pose: "point",
    route: "/filings",
    target: '[data-tour="nav:/compliance"]',
  },
  {
    id: "monthly",
    chapter: "How a company works",
    title: "Every month: tax and payroll",
    description: "Most fines come from small monthly dates, not the big annual ones.",
    points: [
      "TDS by the 7th, PF and ESIC by the 15th.",
      "GST: GSTR-1 by the 11th, GSTR-3B (pay) by the 20th.",
      "Advance tax on 15 Jun, Sep, Dec and Mar.",
    ],
    app: "Deadlines lists every date with the fine for missing it.",
    pose: "think",
    route: "/calendar?company={ops}",
    target: '[data-tour="nav:/compliance"]',
  },
  {
    id: "people",
    chapter: "Run it yourself",
    title: "Your team",
    description: "Add a hire, issue the offer letter and grant ESOPs in one step.",
    pose: "wave",
    route: "/hr?company={ops}",
    target: '[data-tour="nav:/hr"]',
  },
  {
    id: "capital",
    chapter: "Run it yourself",
    title: "Rounds and share capital",
    description: "See what each round raised and what has arrived, the stamp duty and PAS-3 / FC-GPR each issue triggers, and your latest valuation.",
    pose: "point",
    route: "/capital/{slug}",
    target: '[data-tour="nav:capital"]',
  },
  {
    id: "docs",
    chapter: "Run it yourself",
    title: "Documents on your letterhead",
    description: "Offer letters, NDAs, board resolutions and more. Fill a few fields, sign, and it's filed.",
    pose: "think",
    route: "/studio?company={ops}",
    target: '[data-tour="nav:/studio"]',
  },
  {
    id: "share",
    chapter: "Run it yourself",
    title: "Bring in your CA, CS and investors",
    description: "Invite your CA or CS to review filings, and share a data room with investors using expiring, watermarked links.",
    app: "Every change is in a tamper-proof audit log.",
    pose: "point",
    route: "/startups/{slug}?tab=dataroom",
    target: '[data-tour="tab:dataroom"]',
  },
  {
    id: "search",
    chapter: "Run it yourself",
    title: "Type what you want",
    description: 'Press ⌘K (Ctrl K on Windows) and type "pay TDS" or "add hire". It jumps straight there.',
    pose: "point",
    target: '[data-tour="search"]',
  },
  {
    id: "done",
    chapter: "Done",
    title: "You're ready",
    description:
      "Play with {company} as long as you like, then add your real company. This tour is a plain guide, not legal advice: check filings with a CA or CS.",
    pose: "cheer",
    route: "/dashboard?company={ops}",
  },
];

export const PRACTICE_TOUR: TourStep[] = [
  {
    id: "welcome",
    chapter: "Welcome",
    title: "Your practice, with {clients} sample clients",
    description:
      "We made {clients} sample client companies at different stages, with made-up data only you can see. This tour shows how to run all of them from one place.",
    pose: "wave",
    route: "/dashboard?company={ops}",
  },
  {
    id: "today",
    chapter: "Across clients",
    title: "Today, for every client",
    description: "What's due, late or waiting for sign-off, sorted by what waiting costs your client.",
    app: "Switch client from the company menu; the list follows.",
    pose: "point",
    route: "/dashboard?company={ops}",
    target: '[data-tour="nav:/dashboard"]',
  },
  {
    id: "deadlines",
    chapter: "Across clients",
    title: "One calendar, every due date",
    description: "TDS, GST, PF, ROC and one-time forms like INC-20A for new companies, each with its late fee.",
    points: [
      "New company: first board meeting within 30 days, INC-20A within 180 days.",
      "Annual: AOC-4 30 days and MGT-7/7A 60 days after the AGM.",
      "Monthly: TDS 7th, GSTR-1 11th, PF 15th, GSTR-3B 20th.",
    ],
    pose: "think",
    route: "/calendar?company={ops}",
    target: '[data-tour="nav:/compliance"]',
  },
  {
    id: "filings",
    chapter: "Filings",
    title: "Filing queue across all clients",
    description:
      "PAS-3, MGT-14, SH-7, FC-GPR and more, prepared from each client's share ledger. Check, file on MCA, then record the SRN.",
    app: "Nothing to re-key: forms read straight from the registers.",
    pose: "point",
    route: "/filings",
    target: '[data-tour="nav:/compliance"]',
  },
  {
    id: "registers",
    chapter: "Registers",
    title: "Statutory registers that keep themselves",
    description: "Register of members (MGT-1), share allotments, transfers and the ESOP register (SH-6), always current.",
    points: ["Built from every allotment, transfer and grant.", "Missing PAN or address is flagged per holder."],
    pose: "think",
    route: "/startups/{slug}?tab=registers",
    target: '[data-tour="tab:registers"]',
  },
  {
    id: "drafts",
    chapter: "Review",
    title: "Drafts wait for your sign-off",
    description: "Board notices, resolutions and minutes are drafted from templates; you review, correct and mark them checked.",
    pose: "point",
    route: "/startups/{slug}?tab=drafts",
    target: '[data-tour="tab:drafts"]',
  },
  {
    id: "board",
    chapter: "Review",
    title: "Board meetings for every client",
    description: "Schedule meetings, track quorum and get minutes signed within 30 days.",
    pose: "wave",
    route: "/boardroom?company={ops}",
    target: '[data-tour="nav:/studio"]',
  },
  {
    id: "clientview",
    chapter: "Clients",
    title: "Give each client their own view",
    description:
      "Invite founders to just their company. Share registers or the data room with auditors and investors using expiring, watermarked links.",
    pose: "point",
    route: "/startups/{slug}?tab=dataroom",
    target: '[data-tour="tab:dataroom"]',
  },
  {
    id: "import",
    chapter: "Clients",
    title: "Bring in existing clients",
    description: "Upload a cap table from Excel or CSV and the ledger, registers and filings build from it.",
    pose: "think",
    route: "/import",
    target: '[data-tour="nav:equity"]',
  },
  {
    id: "audit",
    chapter: "Your team",
    title: "Team, roles and an audit trail",
    description:
      "Invite colleagues and articled assistants with the right role. Every change is in a tamper-proof log you can show a client or regulator.",
    pose: "point",
    route: "/audit",
    target: '[data-tour="nav:/compliance"]',
  },
  {
    id: "search",
    chapter: "Your team",
    title: "Type what you want",
    description: 'Press ⌘K (Ctrl K on Windows) and type a client name or "file PAS-3".',
    pose: "point",
    target: '[data-tour="search"]',
  },
  {
    id: "done",
    chapter: "Done",
    title: "You're ready",
    description:
      "Explore the sample clients, then add or import your real ones. Remove the samples whenever you like; your real clients are never touched.",
    pose: "cheer",
    route: "/dashboard?company={ops}",
  },
];

export const TOURS: Record<TourKind, TourStep[]> = { founder: FOUNDER_TOUR, practice: PRACTICE_TOUR };

export function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k]! : m));
}

export function resolveSteps(kind: TourKind, vars: Record<string, string>): TourStep[] {
  return TOURS[kind].map((s) => ({
    ...s,
    title: fillTemplate(s.title, vars),
    description: fillTemplate(s.description, vars),
    points: s.points?.map((p) => fillTemplate(p, vars)),
    app: s.app ? fillTemplate(s.app, vars) : undefined,
    route: s.route ? fillTemplate(s.route, vars) : undefined,
  }));
}
