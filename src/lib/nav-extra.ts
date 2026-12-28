// Navigation registry for feature groups.
//
// Only the UX group edits top-nav.tsx and command-palette.tsx. Every other group adds its
// screens here with ONE line each, so parallel branches never conflict on the nav files.
//
// - `section` is the sidebar section the page sits under.
// - `href` may contain `{slug}`; it is replaced with the active company's slug.
// - `match` is a path prefix that marks the page active (defaults to the href without query).
// - Put a page in EXTRA_COMMANDS too only if it needs a different palette label or hint.
//
// Keep this file plain data: no icon or component imports, so it costs nothing in the bundle.

export type NavSectionId = "today" | "equity" | "books" | "people" | "docs" | "comply" | "autopilot";

export interface ExtraNavPage {
  section: NavSectionId;
  label: string;
  href: string;
  match?: string;
  /** Active only on the exact path, for a section's home page that has other pages below it. */
  exact?: boolean;
  /** Shown in the command palette under the label. */
  hint?: string;
  /**
   * Who sees it in the sidebar (pages must still check access themselves):
   * "practice" = active organisation is a CA/CS practice; "client" = user belongs to any company;
   * "member" = company-only user (employee or investor invited to one company, no organisation).
   * "investor" = anyone who holds an investor seat (investor account or investor role in a company).
   * "holder" = anyone with an employee/option-holder seat in a company.
   * "books" = books are switched on for the active company and this person's role may open them.
   * What a role may open is checked separately, by mayOpen in src/lib/nav.ts.
   * Leave out to show it to every organisation user.
   */
  when?: NavAudience;
}

export type NavAudience = "practice" | "client" | "member" | "investor" | "holder" | "books";

/** What the nav knows about the signed-in user, from /api/auth/me. */
export interface NavContext {
  orgKind: string | null;
  hasCompany: boolean;
  /** Belongs to companies only (employee/investor), with no organisation membership. */
  companyOnly?: boolean;
  /** Investor account, or an investor seat in any company. */
  investor?: boolean;
  /** Employee / option-holder seat in any company. */
  holder?: boolean;
  /** Slugs of the companies whose books this person may open (switched on, and their role allows it). */
  books?: string[];
  /** What this person may do in the organisation they are working in now. Left out: not known, so nothing is hidden for it. */
  perms?: string[];
  /** Their seats in single companies. `own` = the company belongs to an organisation they are also in. */
  seats?: { slug: string; own: boolean; perms: string[] }[];
}

export function visibleTo(when: NavAudience | undefined, ctx: NavContext | null, slug?: string): boolean {
  // Personal portals: shown to whoever actually holds that seat, organisation user or not.
  if (when === "investor") return Boolean(ctx?.investor);
  if (when === "holder") return Boolean(ctx?.holder);
  if (when === "books") return Boolean(slug && ctx?.books?.includes(slug));
  if (!when) return true;
  if (!ctx) return false;
  if (when === "member") return Boolean(ctx.companyOnly);
  return when === "practice" ? ctx.orgKind === "practice" : ctx.hasCompany;
}

export interface ExtraCommand {
  label: string;
  hint: string;
  href: string;
  /** "Do it now" for actions, "Go to" (default) for screens. */
  group?: "Do it now" | "Go to";
  /** Extra words people might type, e.g. ["esop", "vesting"]. */
  keywords?: string[];
  when?: NavAudience;
}

export const EXTRA_NAV_PAGES: ExtraNavPage[] = [
  // G8: UX, mobile and performance
  { section: "today", label: "Approvals", href: "/approve", hint: "Read and sign documents and minutes, from your phone too" },
  // G1 to G7: add one line per screen below this comment.
  { section: "comply", label: "Document requests", href: "/requests", hint: "What your CA/CS has asked your company for", when: "client" },
  // Personal portals appear only for people who hold that seat, so founders and firms don't see an empty investor view.
  { section: "equity", label: "Investments", href: "/investor", hint: "Holdings, certificates, documents and founder updates", when: "investor" },
  { section: "equity", label: "My equity", href: "/me", hint: "Your grants, vesting and what they are worth", when: "holder" },
  { section: "equity", label: "Employee portal", href: "/portal/{slug}", match: "/portal", hint: "Grant acceptance, requests and investor updates" },
  { section: "books", label: "Overview", href: "/books/{slug}", exact: true, hint: "Bank, what customers owe, bills and tax to pay", when: "books" },
  { section: "books", label: "Sales", href: "/books/{slug}/sales", hint: "Invoices, quotes, credit notes and money received", when: "books" },
  { section: "books", label: "Purchases", href: "/books/{slug}/purchases", hint: "Bills, expenses and payments you made", when: "books" },
  { section: "books", label: "Bank", href: "/books/{slug}/bank", hint: "Match the bank statement to your books", when: "books" },
  { section: "books", label: "GST", href: "/books/{slug}/gst", hint: "What you owe for the month and the two return dates", when: "books" },
  { section: "books", label: "Reports", href: "/books/{slug}/reports", hint: "Profit and loss, balance sheet, trial balance and change history", when: "books" },
  { section: "equity", label: "Investor access", href: "/portal/{slug}/investors", hint: "Who sees the cap table, share links, MIS reports, view log" },
];

export const EXTRA_COMMANDS: ExtraCommand[] = [
  // G8: UX, mobile and performance
  { label: "Help & glossary", hint: "What CCPS, FC-GPR, ROFR and other terms mean", href: "/help", keywords: ["help", "meaning", "explain", "faq"] },
  { label: "System status", hint: "Is Stakethread up right now?", href: "/status", keywords: ["uptime", "down", "outage", "slow"] },
  // G1 to G7: add one line per palette action below this comment.
  { label: "Security & API", hint: "Require 2FA, allowed networks, API keys, webhooks", href: "/settings/security", keywords: ["2fa", "mfa", "ip", "allowlist", "api", "webhook", "keys"] },
  { label: "Add deadlines to my calendar", hint: "Google, Outlook or Apple Calendar link", href: "/account", group: "Do it now", keywords: ["ics", "calendar", "subscribe", "google calendar", "outlook"] },
  { label: "Clients", hint: "All clients, staff, document requests, UDIN log, bulk actions", href: "/practice", keywords: ["practice", "firm", "clients"], when: "practice" },
  { label: "Request documents from clients", hint: "Ask many clients at once, with reminders", href: "/practice?tab=clients", group: "Do it now", keywords: ["chase", "papers", "kyc"], when: "practice" },
  { label: "Add clients from CINs", hint: "Paste CINs or upload a CSV", href: "/practice?tab=onboard", group: "Do it now", keywords: ["onboard", "import", "cin"], when: "practice" },
  { label: "Share documents with a client", hint: "Private client portals with document storage", href: "/practice?tab=portals", group: "Do it now", keywords: ["portal", "documents", "storage", "share", "individual"], when: "practice" },
  { label: "Draft a resolution", hint: "From a template or with AI, for a client or any CIN", href: "/practice?tab=draft", group: "Do it now", keywords: ["resolution", "draft", "cin", "board", "sign"], when: "practice" },
  { label: "Issue a certificate", hint: "Shareholding, directors, loans, turnover, net worth on your letterhead", href: "/practice?tab=certs", group: "Do it now", keywords: ["certificate", "net worth", "turnover", "shareholding", "udin"], when: "practice" },
  { label: "Assign a filing to my CA/CS", hint: "From the compliance calendar", href: "/calendar", group: "Do it now", keywords: ["ca", "cs", "assign", "hire", "accountant", "secretary"] },
  { label: "Desktop app for firms", hint: "Windows, Mac and Linux, with deadline alerts", href: "/desktop", keywords: ["desktop", "windows", "mac", "download", "install", "app"], when: "practice" },
  { label: "Log a UDIN", hint: "Certificate register for the firm", href: "/practice?tab=udin", group: "Do it now", keywords: ["udin", "certificate"], when: "practice" },
  { label: "Accept my option grant", hint: "My equity", href: "/me", keywords: ["esop", "vesting", "grant", "options"], when: "holder" },
  { label: "Write an investor update", hint: "Employee and investor portal", href: "/portal/{slug}", group: "Do it now", keywords: ["investor", "update", "monthly"] },
  { label: "Share the cap table with investors", hint: "Investor access", href: "/portal/{slug}/investors", group: "Do it now", keywords: ["investor", "shareholder", "debenture", "link", "mis"] },
];

export function resolveHref(href: string, slug: string): string {
  return href.replaceAll("{slug}", slug);
}

export function extraPagesFor(
  section: NavSectionId,
  slug: string,
  ctx: NavContext | null,
): { label: string; href: string; match: (p: string) => boolean }[] {
  return EXTRA_NAV_PAGES.filter((p) => p.section === section && visibleTo(p.when, ctx, slug)).map((p) => {
    const href = resolveHref(p.href, slug);
    const prefix = resolveHref(p.match ?? p.href.split("?")[0]!, slug);
    return { label: p.label, href, match: (path: string) => path === prefix || (!p.exact && path.startsWith(`${prefix}/`)) };
  });
}
