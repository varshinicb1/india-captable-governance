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
  { section: "equity", label: "My equity", href: "/me", hint: "Your grants, vesting and what they are worth", when: "client" },
  { section: "equity", label: "Investor portal", href: "/investor", hint: "Holdings, documents and founder updates", when: "client" },
  { section: "equity", label: "Employee portal", href: "/portal/{slug}", match: "/portal", hint: "Grant acceptance, requests and investor updates" },
];

export const EXTRA_COMMANDS: ExtraCommand[] = [
  // G1 to G7: add one line per palette action below this comment.
  { label: "Accept my option grant", hint: "My equity", href: "/me", keywords: ["esop", "vesting", "grant", "options"], when: "client" },
  { label: "Write an investor update", hint: "Employee and investor portal", href: "/portal/{slug}", group: "Do it now", keywords: ["investor", "update", "monthly"] },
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
