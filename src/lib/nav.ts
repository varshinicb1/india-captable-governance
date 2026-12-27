import { ANY_OPS_READ, opsAreaPermissions, type Permission } from "@/lib/access/rbac";
import { extraPagesFor, type NavContext, type NavSectionId } from "@/lib/nav-extra";

/**
 * The menus: which sections and pages a person sees, on the desktop rail, the phone bar and in search. Plain data and
 * rules, no icons, so they can be tested against the same checks the pages make. A link a person can't open is never
 * offered: `mayOpen` is the one place that says so. It only hides links; each page still checks access itself.
 */

export interface MenuPage {
  label: string;
  href: string;
  match: (path: string) => boolean;
}
export type MenuSectionId = NavSectionId | "clients" | "plan";
export interface MenuSection {
  id: MenuSectionId;
  label: string;
  href: string;
  tour?: string;
  pages: MenuPage[];
}

/**
 * Whose permission a page asks for: the person's organisation, the company in the address, a seat in a company itself,
 * or any company they can see (lists across companies).
 */
type Scope = "org" | "company" | "seat" | "any";
interface Rule {
  path: string;
  scope: Scope;
  needs: Permission[];
}
const RULES: Rule[] = [
  ...["/dashboard", "/approve", "/templates", "/studio", "/org", "/letterhead", "/calendar", "/automations", "/onboarding"].map((path): Rule => ({ path, scope: "org", needs: ANY_OPS_READ })),
  { path: "/hr", scope: "org", needs: opsAreaPermissions("read", "hr") },
  { path: "/contractors", scope: "org", needs: opsAreaPermissions("read", "finance") },
  { path: "/invoices", scope: "org", needs: opsAreaPermissions("read", "finance") },
  { path: "/finance", scope: "org", needs: opsAreaPermissions("read", "finance") },
  { path: "/boardroom", scope: "org", needs: opsAreaPermissions("read", "secretarial") },
  { path: "/startups", scope: "company", needs: ["captable:read"] },
  { path: "/founder", scope: "company", needs: ["captable:read"] },
  { path: "/capital", scope: "company", needs: ["captable:read"] },
  { path: "/portal", scope: "company", needs: ["captable:write"] },
  { path: "/import", scope: "any", needs: ["captable:write"] },
  { path: "/filings", scope: "any", needs: ["filings:read"] },
  { path: "/compliance", scope: "any", needs: ["compliance:read"] },
  { path: "/audit", scope: "any", needs: ["audit:read"] },
  { path: "/requests", scope: "seat", needs: ["documents:write"] },
  { path: "/settings/team", scope: "any", needs: ["members:read"] },
  { path: "/settings/roles", scope: "any", needs: ["members:read"] },
  { path: "/settings/security", scope: "org", needs: ["org:update"] },
  { path: "/billing", scope: "org", needs: ["billing:read"] },
];

export function mayOpen(href: string, ctx: NavContext | null, slug = ""): boolean {
  if (!ctx?.perms) return true;
  const path = href.split(/[?#]/)[0]!;
  const rule = RULES.find((r) => path === r.path || path.startsWith(`${r.path}/`));
  if (!rule) return true;
  const seats = ctx.seats ?? [];
  const seat = seats.find((s) => s.slug === slug);
  // Another organisation's company: only the seat there counts, not what the person may do in their own.
  const org = rule.scope === "seat" || (rule.scope === "company" && seat && !seat.own) ? [] : ctx.perms;
  const held = new Set<string>([...org, ...(rule.scope === "company" ? (seat?.perms ?? []) : rule.scope === "org" ? [] : seats.flatMap((s) => s.perms))]);
  return rule.needs.some((p) => held.has(p));
}

const exact = (path: string) => (p: string) => p === path;
const under = (path: string) => (p: string) => p === path || p.startsWith(`${path}/`);

function baseSections(slug: string): MenuSection[] {
  return [
    { id: "today", label: "Today", href: "/dashboard", tour: "nav:/dashboard", pages: [{ label: "Today", href: "/dashboard", match: exact("/dashboard") }] },
    // Books has pages only when it is switched on for the company; they come from nav-extra.
    { id: "books", label: "Books", href: `/books/${slug}`, pages: [] },
    {
      id: "equity",
      label: "Company",
      href: `/startups/${slug}`,
      tour: "nav:equity",
      pages: [
        { label: "Cap table", href: `/startups/${slug}`, match: under("/startups") },
        { label: "Founder view", href: `/founder/${slug}`, match: under("/founder") },
        { label: "Rounds and capital", href: `/capital/${slug}`, match: under("/capital") },
        { label: "Import", href: "/import", match: exact("/import") },
      ],
    },
    {
      id: "people",
      label: "People",
      href: "/hr",
      tour: "nav:/hr",
      pages: [
        { label: "Team", href: "/hr", match: exact("/hr") },
        { label: "Contractors", href: "/contractors", match: exact("/contractors") },
      ],
    },
    {
      id: "docs",
      label: "Docs",
      href: "/studio",
      tour: "nav:/studio",
      pages: [
        { label: "Templates", href: "/templates", match: exact("/templates") },
        { label: "Documents", href: "/studio", match: exact("/studio") },
        { label: "Org chart", href: "/org", match: exact("/org") },
        { label: "Board meetings", href: "/boardroom", match: exact("/boardroom") },
        { label: "Letterhead", href: "/letterhead", match: exact("/letterhead") },
      ],
    },
    {
      id: "comply",
      label: "Comply",
      href: "/calendar",
      tour: "nav:/compliance",
      pages: [
        { label: "Deadlines", href: "/calendar", match: exact("/calendar") },
        { label: "Filings", href: "/filings", match: under("/filings") },
        { label: "Checks", href: "/compliance", match: exact("/compliance") },
        { label: "Audit log", href: "/audit", match: exact("/audit") },
      ],
    },
    { id: "autopilot", label: "Autopilot", href: "/automations", pages: [{ label: "Autopilot", href: "/automations", match: exact("/automations") }] },
  ];
}

/** Every section this person can open something in, in order. */
export function buildMenu(slug: string, ctx: NavContext | null): MenuSection[] {
  const practice = ctx?.orgKind === "practice";
  const sections = baseSections(slug).flatMap((sec): MenuSection[] => {
    // A firm's day covers all its clients, so its Today is its own page, not one company's.
    const own = practice && sec.id === "today" ? [{ label: "Today", href: "/practice/today", match: (p: string) => p === "/practice/today" || p === "/dashboard" }] : sec.pages;
    const pages = [...own, ...extraPagesFor(sec.id as NavSectionId, slug, ctx)].filter((p) => mayOpen(p.href, ctx, slug));
    if (pages.length === 0) return [];
    // Someone with one page of a section (an investor's Investments) sees that page's name.
    const label = pages.length === 1 && ctx?.companyOnly ? pages[0]!.label : sec.label;
    return [{ ...sec, label, href: pages.some((p) => p.href === sec.href) ? sec.href : pages[0]!.href, pages }];
  });
  if (practice) {
    sections.unshift({
      id: "clients",
      label: "Clients",
      href: "/practice",
      tour: "nav:/practice",
      pages: [
        { label: "Clients", href: "/practice", match: exact("/practice") },
        { label: "Partner programme", href: "/partners/dashboard", match: exact("/partners/dashboard") },
      ],
    });
  }
  if (sections.length > 0) return sections;
  // Whoever only pays the bill has no company pages: billing is their whole workspace.
  const plan: MenuPage[] = [
    { label: "Plan and billing", href: "/billing", match: under("/billing") },
    { label: "Team and roles", href: "/settings/team", match: under("/settings/team") },
  ].filter((p) => mayOpen(p.href, ctx, slug));
  return plan.length > 0 ? [{ id: "plan", label: "Billing", href: plan[0]!.href, pages: plan }] : [];
}

/** Screens whose address is /<area>/<company slug>. */
const COMPANY_PATHS = new Set(["startups", "founder", "books", "capital", "portal"]);

/** The company the menu's links open: the one in the address, then the last one opened, then one with books. */
export function menuCompany(slugs: string[], pathname: string, books: string[], last: string | null): string | null {
  const [, area = "", named = ""] = pathname.split("/");
  const known = (slug: string | null) => (slug && slugs.includes(slug) ? slug : null);
  return known(COMPANY_PATHS.has(area) ? named : null) ?? known(last) ?? slugs.find((s) => books.includes(s)) ?? slugs[0] ?? null;
}

const BAR: MenuSectionId[] = ["clients", "today", "books", "equity"];

/** The phone bar: three sections, then More (added by the bar itself). */
export function phoneTabs(sections: MenuSection[]): MenuSection[] {
  const first = BAR.flatMap((id) => sections.filter((s) => s.id === id));
  return [...first, ...sections.filter((s) => !first.includes(s))].slice(0, 3);
}

export interface CreateLink {
  id: "money" | "hire" | "round" | "document" | "clients" | "requests" | "resolution" | "certificate";
  label: string;
  hint: string;
  href: string;
}

/** What "Create" offers this person. */
export function createLinks(slug: string, ctx: NavContext | null): CreateLink[] {
  const links: CreateLink[] =
    ctx?.orgKind === "practice"
      ? [
          { id: "clients", label: "Add clients", hint: "From CINs or a CSV", href: "/practice?tab=onboard" },
          { id: "requests", label: "Request documents", hint: "Ask many clients at once", href: "/practice?tab=clients" },
          { id: "resolution", label: "Draft a resolution", hint: "For a client or any CIN", href: "/practice?tab=draft" },
          { id: "certificate", label: "Issue a certificate", hint: "On your letterhead", href: "/practice?tab=certs" },
        ]
      : [
          { id: "money", label: "Record money in", hint: "Against a share issue", href: `/capital/${slug}` },
          { id: "hire", label: "Add a hire", hint: "Offer letter and ESOP together", href: "/hr" },
          { id: "round", label: "Model a round", hint: "See dilution live", href: `/startups/${slug}?tab=round` },
          { id: "document", label: "Draft a document", hint: "Ready-to-sign templates", href: "/templates" },
        ];
  // Recording money and people changes things, so those need more than reading.
  const holds = (p: Permission) => !ctx?.perms || ctx.perms.includes(p);
  const allowed = { money: holds("captable:write"), hire: holds("ops:write") || holds("hr:write") } as Partial<Record<CreateLink["id"], boolean>>;
  if (ctx?.companyOnly) return [];
  return links.filter((l) => mayOpen(l.href, ctx, slug) && allowed[l.id] !== false);
}

/** The account menu's pages. */
export function accountLinks(ctx: NavContext | null): { id: "account" | "team" | "billing" | "deadlines" | "audit" | "help"; label: string; href: string }[] {
  return (
    [
      { id: "account", label: "Account & security", href: "/account" },
      { id: "team", label: "Team & roles", href: "/settings/team" },
      { id: "billing", label: "Plan & billing", href: "/billing" },
      { id: "deadlines", label: "All deadlines", href: "/calendar" },
      { id: "audit", label: "Audit log", href: "/audit" },
      { id: "help", label: "Help & glossary", href: "/help" },
    ] as const
  ).filter((l) => mayOpen(l.href, ctx));
}
