import { beforeAll, describe, expect, it, vi } from "vitest";
import { makeFirm, makePerson, makeStartup, type Person } from "@/test/people";
import { SESSION_COOKIE_NAME } from "@/lib/security/auth";
import { accountLinks, buildMenu, createLinks, mayOpen, menuCompany, phoneTabs, type MenuSection } from "@/lib/nav";
import type { NavContext } from "@/lib/nav-extra";
import { listCompaniesForUser } from "./ops-guard";
import { getUserMemberships } from "./accounts";
import { navContextFor } from "./nav-context";
import { requirePageOpsAccess, requirePageStartupAccess } from "./server";
import type { CompanyRole, OpsArea, OrgRole } from "./rbac";

const now = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (now.cookie ? { name, value: now.cookie } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  notFound: () => {
    throw new Error("not found");
  },
}));

let firm: Awaited<ReturnType<typeof makeFirm>>;
let startup: Awaited<ReturnType<typeof makeStartup>>;
let opsId: string;

const signInAs = (p: Person) => {
  now.cookie = decodeURIComponent(p.cookie.slice(SESSION_COOKIE_NAME.length + 1));
};
const outcome = (p: Promise<unknown>) => p.then(() => "opened", (e: Error) => e.message);

beforeAll(async () => {
  firm = await makeFirm("Menu Labs");
  startup = await makeStartup(firm.id, "Menu Labs");
  const owner = await makePerson({ name: "Owner", org: { firmId: firm.id, role: "owner" } });
  signInAs(owner);
  await requirePageOpsAccess(undefined, "/dashboard");
  opsId = (await listCompaniesForUser({ memberships: await getUserMemberships(owner.id), userId: owner.id }))[0]!.id;
});

/** The same check each page makes before it opens. Pages with no check of their own open for anyone signed in. */
const OPS: Record<string, OpsArea | undefined> = {
  "/dashboard": undefined, "/approve": undefined, "/templates": undefined, "/studio": undefined, "/org": undefined, "/letterhead": undefined,
  "/calendar": undefined, "/automations": undefined, "/onboarding": undefined, "/hr": "hr", "/contractors": "finance", "/boardroom": "secretarial",
};
async function open(href: string): Promise<string> {
  const path = href.split("?")[0]!;
  if (path in OPS) return outcome(requirePageOpsAccess(undefined, path, OPS[path]));
  const slug = /^\/(startups|founder|capital|portal)\/([^/]+)/.exec(path);
  if (slug) return outcome(requirePageStartupAccess(slug[2]!, slug[1] === "portal" ? "captable:write" : "captable:read", path));
  return "opened";
}
const seat = async (role: CompanyRole) => makePerson({ name: role, company: { startupId: startup.id, role } });
const member = async (role: OrgRole) => makePerson({ name: role, org: { firmId: firm.id, role } });
const ctxOf = async (p: Person) => navContextFor(p, await getUserMemberships(p.id));
const hrefs = (s: MenuSection[]) => s.flatMap((x) => x.pages.map((p) => p.href));
const labels = (s: MenuSection[]) => s.flatMap((x) => x.pages.map((p) => p.label));

describe("every link in the menu opens", () => {
  it.each(["owner", "admin", "professional", "company_secretary", "finance", "hr", "legal", "viewer", "billing_admin"] as const)("for a %s", async (role) => {
    const p = await member(role);
    signInAs(p);
    const ctx = await ctxOf(p);
    const menu = buildMenu(startup.slug, ctx);
    expect(menu.length).toBeGreaterThan(0);
    for (const href of [...hrefs(menu), ...createLinks(startup.slug, ctx).map((c) => c.href), ...accountLinks(ctx).map((a) => a.href)]) {
      expect([href, await open(href)]).toEqual([href, "opened"]);
    }
  });
  it.each(["founder", "company_admin", "client_user", "auditor", "investor", "employee"] as const)("for an invited %s", async (role) => {
    const p = await seat(role);
    signInAs(p);
    const menu = buildMenu(startup.slug, await ctxOf(p));
    for (const href of [...hrefs(menu), ...createLinks(startup.slug, await ctxOf(p)).map((c) => c.href)]) expect([href, await open(href)]).toEqual([href, "opened"]);
  });
});

describe("a billing admin", () => {
  it("starts on billing, and sees only what they can open", async () => {
    const p = await member("billing_admin");
    signInAs(p);
    for (const path of ["/dashboard", "/onboarding", "/studio", "/calendar", "/automations", "/approve"]) {
      expect([path, await outcome(requirePageOpsAccess(undefined, path))]).toEqual([path, "redirect /billing"]);
    }
    const ctx = await ctxOf(p);
    expect(hrefs(buildMenu(startup.slug, ctx))).toEqual(["/billing", "/settings/team"]);
    expect(createLinks(startup.slug, ctx)).toEqual([]);
  });
});

describe("the team page", () => {
  it.each(["legal", "viewer", "company_secretary"] as const)("answers a %s the same with and without the company in the address", async (role) => {
    const p = await member(role);
    signInAs(p);
    expect(await outcome(requirePageOpsAccess(undefined, "/hr", "hr"))).toBe("redirect /no-access?area=hr");
    expect(await outcome(requirePageOpsAccess(opsId, "/hr", "hr"))).toBe("redirect /no-access?area=hr");
    expect(mayOpen("/hr", await ctxOf(p), startup.slug)).toBe(false);
  });
  it("opens for HR both ways", async () => {
    const p = await member("hr");
    signInAs(p);
    expect(await outcome(requirePageOpsAccess(undefined, "/hr", "hr"))).toBe("opened");
    expect(await outcome(requirePageOpsAccess(opsId, "/hr", "hr"))).toBe("opened");
    expect(mayOpen("/hr", await ctxOf(p), startup.slug)).toBe(true);
  });
  it("still says 'not found' about another organisation's company", async () => {
    const other = await makeFirm("Other Labs");
    const p = await makePerson({ name: "Outsider", org: { firmId: other.id, role: "viewer" } });
    signInAs(p);
    expect(await outcome(requirePageOpsAccess(opsId, "/hr", "hr"))).toBe("not found");
  });
});

describe("the phone bar", () => {
  const tabs = (ctx: NavContext) => phoneTabs(buildMenu("acme", ctx)).map((s) => s.label);
  it("has four items: three pages, then More", async () => {
    const owner = { ...(await ctxOf(await member("owner"))), books: ["acme"] };
    expect(tabs(owner)).toEqual(["Today", "Books", "Company"]);
    expect(tabs({ ...owner, orgKind: "practice" })).toEqual(["Clients", "Today", "Books"]);
    expect(tabs({ ...owner, books: [] })).toHaveLength(3);
  });
  it("lights one item for the page a person is on", async () => {
    const owner = { ...(await ctxOf(await member("owner"))), books: ["acme"], orgKind: "practice" };
    const lit = (path: string) => buildMenu("acme", owner).filter((s) => s.pages.some((p) => p.match(path))).map((s) => s.label);
    expect(lit("/practice")).toEqual(["Clients"]);
    expect(lit("/practice/today")).toEqual(["Today"]);
    expect(lit("/books/acme/gst")).toEqual(["Books"]);
    expect(lit("/capital/acme")).toEqual(["Company"]);
  });
});

describe("invited people", () => {
  it.each(["founder", "company_admin", "client_user", "auditor"] as const)("a %s sees every page they may open", async (role) => {
    const seen = labels(buildMenu(startup.slug, await ctxOf(await seat(role))));
    expect(seen).toEqual(expect.arrayContaining(["Cap table", "Rounds and capital", "Filings", "Checks"]));
    expect(seen.includes("Audit log")).toBe(role !== "client_user");
    expect(seen.includes("Document requests")).toBe(role !== "auditor");
  });
  it("an investor sees no Import, Filings, Roles, Checks or Team", async () => {
    const ctx = await ctxOf(await seat("investor"));
    expect(labels(buildMenu(startup.slug, ctx))).toEqual(["Investments"]);
    for (const href of ["/import", "/filings", "/settings/roles", "/compliance", "/settings/team", "/hr", "/audit", "/calendar"]) expect([href, mayOpen(href, ctx, startup.slug)]).toEqual([href, false]);
    expect(accountLinks(ctx).map((l) => l.href)).toEqual(["/account", "/help"]);
  });
  it("someone with their own firm doesn't get owner pages for another firm's company", async () => {
    const own = await makeFirm("Rao & Co", "practice");
    const p = await makePerson({ name: "CA Rao", org: { firmId: own.id, role: "owner" }, company: { startupId: startup.id, role: "auditor" } });
    expect(hrefs(buildMenu(startup.slug, await ctxOf(p))).filter((h) => h.startsWith("/portal"))).toEqual([]);
  });
});

describe("the company the menu is about", () => {
  const slugs = ["asha", "bela", "chitra"];
  it("is the one in the address", () => expect(menuCompany(slugs, "/books/bela/gst", ["asha"], "chitra")).toBe("bela"));
  it("stays the last one opened on a page that names none", () => expect(menuCompany(slugs, "/hr", ["asha"], "chitra")).toBe("chitra"));
  it("otherwise is one with books, so Books keeps its place in the bar", () => {
    expect(menuCompany(slugs, "/practice/today", ["chitra"], null)).toBe("chitra");
    expect(menuCompany(slugs, "/dashboard", [], null)).toBe("asha");
    expect(menuCompany([], "/dashboard", [], null)).toBeNull();
  });
});

describe("the page that lights up", () => {
  it("is Today for a firm looking at one company's day", () => {
    const today = buildMenu("asha", { orgKind: "practice", hasCompany: true }).find((s) => s.id === "today")!;
    expect(["/practice/today", "/dashboard"].map((p) => today.pages.some((x) => x.match(p)))).toEqual([true, true]);
  });
});
