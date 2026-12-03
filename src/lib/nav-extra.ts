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

export type NavSectionId = "today" | "equity" | "people" | "capital" | "docs" | "comply" | "autopilot";

export interface ExtraNavPage {
  section: NavSectionId;
  label: string;
  href: string;
  match?: string;
  /** Shown in the command palette under the label. */
  hint?: string;
  /**
   * Who sees it in the sidebar (pages must still check access themselves):
   * "practice" = active organisation is a CA/CS practice; "client" = user belongs to any company.
   * Leave out to show it to everyone.
   */
  when?: NavAudience;
}

export type NavAudience = "practice" | "client";

/** What the nav knows about the signed-in user, from /api/auth/me. */
export interface NavContext {
  orgKind: string | null;
  hasCompany: boolean;
}

export function visibleTo(when: NavAudience | undefined, ctx: NavContext | null): boolean {
  if (!when) return true;
  if (!ctx) return false;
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
  // G1 to G7: add one line per screen below this comment.
  { section: "today", label: "Practice", href: "/practice", hint: "All clients, staff, document requests, UDIN log, bulk actions", when: "practice" },
  { section: "comply", label: "Document requests", href: "/requests", hint: "What your CA/CS has asked your company for", when: "client" },
];

export const EXTRA_COMMANDS: ExtraCommand[] = [
  // G1 to G7: add one line per palette action below this comment.
  { label: "Request documents from clients", hint: "Ask many clients at once, with reminders", href: "/practice?tab=clients", group: "Do it now", keywords: ["chase", "papers", "kyc"], when: "practice" },
  { label: "Add clients from CINs", hint: "Paste CINs or upload a CSV", href: "/practice?tab=onboard", group: "Do it now", keywords: ["onboard", "import", "cin"], when: "practice" },
  { label: "Log a UDIN", hint: "Certificate register for the firm", href: "/practice?tab=udin", group: "Do it now", keywords: ["udin", "certificate"], when: "practice" },
];

export function resolveHref(href: string, slug: string): string {
  return href.replaceAll("{slug}", slug);
}

export function extraPagesFor(
  section: NavSectionId,
  slug: string,
  ctx: NavContext | null,
): { label: string; href: string; match: (p: string) => boolean }[] {
  return EXTRA_NAV_PAGES.filter((p) => p.section === section && visibleTo(p.when, ctx)).map((p) => {
    const href = resolveHref(p.href, slug);
    const prefix = resolveHref(p.match ?? p.href.split("?")[0]!, slug);
    return { label: p.label, href, match: (path: string) => path === prefix || path.startsWith(`${prefix}/`) };
  });
}
