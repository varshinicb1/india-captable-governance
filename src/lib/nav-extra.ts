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
}

export interface ExtraCommand {
  label: string;
  hint: string;
  href: string;
  /** "Do it now" for actions, "Go to" (default) for screens. */
  group?: "Do it now" | "Go to";
  /** Extra words people might type, e.g. ["esop", "vesting"]. */
  keywords?: string[];
}

export const EXTRA_NAV_PAGES: ExtraNavPage[] = [
  // G1 to G7: add one line per screen below this comment.
];

export const EXTRA_COMMANDS: ExtraCommand[] = [
  // G1 to G7: add one line per palette action below this comment.
];

export function resolveHref(href: string, slug: string): string {
  return href.replaceAll("{slug}", slug);
}

export function extraPagesFor(section: NavSectionId, slug: string): { label: string; href: string; match: (p: string) => boolean }[] {
  return EXTRA_NAV_PAGES.filter((p) => p.section === section).map((p) => {
    const href = resolveHref(p.href, slug);
    const prefix = resolveHref(p.match ?? p.href.split("?")[0]!, slug);
    return { label: p.label, href, match: (path: string) => path === prefix || path.startsWith(`${prefix}/`) };
  });
}
