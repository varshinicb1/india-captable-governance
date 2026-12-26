import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFirm, makePerson, makeStartup, type Person } from "@/test/people";
import { SESSION_COOKIE_NAME } from "@/lib/security/auth";
import { acceptInvitation, createInvitation } from "./invitations";
import type { CompanyRole } from "./rbac";
import { requirePageOpsAccess, requirePageStartupAccess } from "./server";

// Pages read the session from Next's request store and leave by throwing; both need a stand-in outside Next.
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

const signInAs = (p: Person) => {
  now.cookie = decodeURIComponent(p.cookie.slice(SESSION_COOKIE_NAME.length + 1));
};
/** Where opening Today ends up: the address it sends the person to, "not found", or "opened". */
const openToday = () => requirePageOpsAccess(undefined, "/dashboard").then(() => "opened", (e: Error) => e.message);

let firm: Awaited<ReturnType<typeof makeFirm>>;
let startup: Awaited<ReturnType<typeof makeStartup>>;
let owner: Person;

async function join(person: Person, role: CompanyRole, to = startup, holderName?: string) {
  const { acceptUrl } = await createInvitation(new Request("http://localhost/"), {
    firmId: to.firmId, firmName: firm.name, startupId: to.id, startupName: to.name, email: person.email, role, holderName,
    invitedBy: { id: owner.id, name: owner.name },
  });
  const joined = await acceptInvitation(new URL(acceptUrl).searchParams.get("token")!, person);
  expect(joined.ok).toBe(true);
}

beforeEach(async () => {
  firm = await makeFirm("Landing Labs");
  startup = await makeStartup(firm.id, "Landing Labs");
  owner = await makePerson({ name: "Owner", org: { firmId: firm.id, role: "owner" } });
});

describe("after joining one company", () => {
  it.each(["founder", "company_admin", "client_user", "auditor"] as const)("a %s lands on that company's page and can open it", async (role) => {
    const person = await makePerson({ name: "Invited Person" });
    await join(person, role);
    signInAs(person);
    expect(await openToday()).toBe(`redirect /startups/${startup.slug}`);
    const ctx = await requirePageStartupAccess(startup.slug, "captable:read", `/startups/${startup.slug}`);
    expect(ctx.companyRole).toBe(role);
  });

  it("a founder who also holds shares lands on the company, not on their own holding", async () => {
    const person = await makePerson({ name: "Kavya Rao" });
    await join(person, "founder", startup, "Kavya Rao");
    signInAs(person);
    expect(await openToday()).toBe(`redirect /startups/${startup.slug}`);
  });

  it("an auditor who runs their own firm lands on the company they just joined", async () => {
    const own = await makeFirm("Rao & Co", "practice");
    const person = await makePerson({ name: "CA Rao", org: { firmId: own.id, role: "owner" } });
    await join(person, "auditor");
    signInAs(person);
    expect(await openToday()).toBe(`redirect /startups/${startup.slug}`);
  });

  it("someone in two companies lands on the one they joined last", async () => {
    const other = await makeStartup((await makeFirm("Aaa First")).id, "Aaa First");
    const person = await makePerson({ name: "Two Seats" });
    await join(person, "founder", other);
    await join(person, "auditor");
    signInAs(person);
    expect(await openToday()).toBe(`redirect /startups/${startup.slug}`);
  });

  it("investors and option holders keep their own views", async () => {
    const investor = await makePerson({ name: "Investor" });
    await join(investor, "investor");
    signInAs(investor);
    expect(await openToday()).toBe("redirect /investor");
    const holder = await makePerson({ name: "Holder" });
    await join(holder, "employee", startup, "Holder");
    signInAs(holder);
    expect(await openToday()).toBe("redirect /me");
  });
});
