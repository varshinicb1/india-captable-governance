import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { saveMemberAccess } from "@/lib/access/member-access";
import type { CompanyRole, OrgRole } from "@/lib/access/rbac";
import { setAssignments } from "@/lib/firm/store";
import { DELETE as leaveOrg, PATCH as changeRole, PUT as changeAccess } from "@/app/api/org/members/[userId]/route";
import { DELETE as leaveCompany } from "@/app/api/startups/[slug]/members/[userId]/route";
import { DELETE as unlinkRoute, POST as linkRoute } from "@/app/api/startups/[slug]/books/link/route";
import { POST as consentRoute } from "@/app/api/startups/[slug]/books/consent/route";
import { POST as firmRoute } from "@/app/api/firm/route";
import { FakeMyca, newLinkKeyPem } from "@/test/fake-myca";
import { makeFirm, makePerson, makeStartup, type Person } from "@/test/people";
import { publicJwks } from "./pass";
import { getBooksAccess, listBooksAccess } from "./access";
import { loadBooks } from "./load";
import { getBooksLink, setBooksSwitch } from "./store";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-books-"));
const fake = new FakeMyca(publicJwks);
const json = { "content-type": "application/json" };
/** A fresh address per request, so the shared per-address limit on changes doesn't trip across tests. */
let ip = 0;
const from = () => ({ ...json, "x-forwarded-for": `10.9.${Math.floor(++ip / 200)}.${ip % 200}` });
const answers = { state: "36", entityType: "company", gstScheme: "regular", gstin: "36AAACD0000D1ZQ", deductsTds: true, tan: "HYDA12345B", pf: true, esi: false, agree: true };

let firmA: Awaited<ReturnType<typeof makeFirm>>;
let firmB: Awaited<ReturnType<typeof makeFirm>>;
let acme: Awaited<ReturnType<typeof makeStartup>>;
let beta: Awaited<ReturnType<typeof makeStartup>>;
let other: Awaited<ReturnType<typeof makeStartup>>;
let owner: Person;

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  process.env.WEBHOOKS_DISABLED = "1";
  delete (globalThis as unknown as { __db?: unknown }).__db;
  await getDb();
  await fake.start();
  firmA = await makeFirm("Books firm A");
  firmB = await makeFirm("Books firm B");
  acme = await makeStartup(firmA.id, "Acme Books");
  beta = await makeStartup(firmA.id, "Beta Books");
  other = await makeStartup(firmB.id, "Other Books");
  owner = await makePerson({ name: "Kavya Rao", org: { firmId: firmA.id, role: "owner" }, mfa: true });
}, 90_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.stop();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(async () => {
  fake.reset();
  vi.stubEnv("MYCA_API_URL", fake.url);
  if (!process.env.MYCA_LINK_PRIVATE_KEY) vi.stubEnv("MYCA_LINK_PRIVATE_KEY", newLinkKeyPem());
  vi.stubEnv("MYCA_PRIVACY_NOTICE_URL", "https://example.test/privacy");
  vi.stubEnv("MYCA_PRIVACY_NOTICE_VERSION", "2026-12-01");
  const db = await getDb();
  await setBooksSwitch(acme.id, false, "test");
  await db.execute(sql`DELETE FROM "books_links"`);
  await setBooksSwitch(acme.id, true, "test");
});

const at = (slug: string) => ({ params: Promise.resolve({ slug }) });
const link = (who: Person, slug: string, body: Record<string, unknown> = answers) =>
  linkRoute(who.req(`http://localhost/api/startups/${slug}/books/link`, { method: "POST", headers: from(), body: JSON.stringify(body) }), at(slug));
const consent = (who: Person, slug: string, body: Record<string, unknown> = { agree: true }) =>
  consentRoute(who.req(`http://localhost/api/startups/${slug}/books/consent`, { method: "POST", headers: from(), body: JSON.stringify(body) }), at(slug));
/** Connects Acme and makes sure it worked, so later checks can't pass by accident. */
const connect = async () => expect((await link(owner, acme.slug)).status).toBe(200);
const load = async (who: Person, startupId: string) => {
  const access = await getBooksAccess(who.id, startupId);
  return access ? loadBooks(access, { userId: who.id, name: who.name, email: who.email, mfa: false }) : null;
};

describe("the switch", () => {
  it("starts off for every company, and off means no access and no call to MyCA", async () => {
    expect(await getBooksLink(beta.id)).toEqual({ status: "off", businessId: null, linkedOn: null });
    expect(await getBooksAccess(owner.id, beta.id)).toBeNull();
    expect((await link(owner, beta.slug)).status).toBe(404);
    expect(fake.calls).toEqual([]);
  });
  it("does nothing anywhere until MyCA's address and the signing key are set", async () => {
    vi.stubEnv("MYCA_API_URL", "");
    expect(await listBooksAccess(owner.id)).toEqual([]);
  });
  it("turning it off hides books but keeps the link for when it is turned on again", async () => {
    await connect();
    const before = await getBooksLink(acme.id);
    await setBooksSwitch(acme.id, false, "test");
    expect(await getBooksAccess(owner.id, acme.id)).toBeNull();
    await setBooksSwitch(acme.id, true, "test");
    expect(await getBooksLink(acme.id)).toEqual(before);
  });
});

describe("who gets a pass", () => {
  it.each<[OrgRole, string | null]>([
    ["owner", "owner"], ["admin", "owner"], ["finance", "staff"], ["professional", null], ["company_secretary", null],
    ["legal", null], ["hr", null], ["billing_admin", null], ["viewer", null],
  ])("organisation role %s -> %s", async (role, expected) => {
    const p = await makePerson({ name: role, org: { firmId: firmA.id, role } });
    expect((await getBooksAccess(p.id, acme.id))?.role ?? null).toBe(expected);
  });
  it.each<[CompanyRole, string | null]>([
    ["company_admin", "owner"], ["founder", "owner"], ["client_user", null], ["investor", null], ["employee", null], ["auditor", null],
  ])("company role %s -> %s", async (role, expected) => {
    const p = await makePerson({ name: role, company: { startupId: acme.id, role } });
    expect((await getBooksAccess(p.id, acme.id))?.role ?? null).toBe(expected);
  });
  it("gives a professional only the companies assigned to them, by lead, reviewer or name", async () => {
    await setBooksSwitch(beta.id, true, "test");
    const lead = await makePerson({ name: "Lead", org: { firmId: firmA.id, role: "professional" } });
    const named = await makePerson({ name: "Named", org: { firmId: firmA.id, role: "professional" } });
    await setAssignments(firmA.id, [acme.id], { leadUserId: lead.id }, "test");
    await saveMemberAccess({ firmId: firmA.id, userId: named.id, granted: [], revoked: [], companyIds: [beta.id], updatedBy: "test" });
    expect((await listBooksAccess(lead.id)).map((a) => [a.startupId, a.role])).toEqual([[acme.id, "accountant"]]);
    expect((await listBooksAccess(named.id)).map((a) => [a.startupId, a.role])).toEqual([[beta.id, "accountant"]]);
  });
  it("stops when a member rule hides finance or leaves the company out", async () => {
    const p = await makePerson({ name: "Limited", org: { firmId: firmA.id, role: "admin" } });
    expect((await getBooksAccess(p.id, acme.id))?.role).toBe("owner");
    await saveMemberAccess({ firmId: firmA.id, userId: p.id, granted: [], revoked: ["finance:read"], companyIds: null, updatedBy: "test" });
    expect(await getBooksAccess(p.id, acme.id)).toBeNull();
    await saveMemberAccess({ firmId: firmA.id, userId: p.id, granted: [], revoked: [], companyIds: [beta.id], updatedBy: "test" });
    expect(await getBooksAccess(p.id, acme.id)).toBeNull();
  });
  it("never crosses into another firm's company", async () => {
    await setBooksSwitch(other.id, true, "test");
    expect(await getBooksAccess(owner.id, other.id)).toBeNull();
    expect((await link(owner, other.slug)).status).toBe(404);
    expect((await consent(owner, other.slug)).status).toBe(404);
    expect(fake.calls).toEqual([]);
  });
});

describe("linking", () => {
  it("creates the books, saves only the business id and records the person's agreement", async () => {
    const res = await link(owner, acme.slug);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ linked: true, consent: true, setupProblem: null });
    expect(fake.linkBodies[0]).toEqual({
      mode: "create", name: "Acme Books", state: "36", entityType: "company", gstScheme: "regular", gstin: "36AAACD0000D1ZQ",
      deductsTds: true, tan: "HYDA12345B", pf: true, esi: false,
    });
    expect(fake.consentBodies).toEqual([{ document: "privacy", version: "2026-12-01", adult: true }]);
    expect(fake.passes[0]).toMatchObject({ sub: owner.id, company: acme.id, role: "owner", amr: ["mfa"] });
    expect(await getBooksLink(acme.id)).toEqual({ status: "linked", businessId: fake.links.get(acme.id), linkedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });
  it("needs the owner role, a tick, valid answers and MyCA's notice", async () => {
    const staff = await makePerson({ name: "Finance", org: { firmId: firmA.id, role: "finance" } });
    expect((await link(staff, acme.slug)).status).toBe(403);
    expect((await link(owner, acme.slug, { ...answers, agree: false })).status).toBe(400);
    expect((await link(owner, acme.slug, { ...answers, gstin: "nope" })).status).toBe(400);
    expect((await link(owner, acme.slug, { ...answers, tan: "nope" })).status).toBe(400);
    expect((await link(owner, acme.slug, { ...answers, entityType: "castle" })).status).toBe(400);
    vi.stubEnv("MYCA_PRIVACY_NOTICE_URL", "");
    expect((await link(owner, acme.slug)).status).toBe(503);
    expect(fake.calls).toEqual([]);
  });
  it("says which answer to fix, before or after asking MyCA", async () => {
    const said = async (body: Record<string, unknown>) => {
      const res = await link(owner, acme.slug, body);
      return [res.status, ((await res.json()) as { error: string }).error];
    };
    expect(await said({ ...answers, state: "Telangana" })).toEqual([400, expect.stringMatching(/state/)]);
    expect(await said({ ...answers, gstin: "36AAACD0000D1ZA" })).toEqual([400, expect.stringMatching(/GSTIN/)]);
    expect(fake.calls).toEqual([]);
    fake.refuse = { code: "INVALID_GSTIN", message: "ours is clearer" };
    expect(await said(answers)).toEqual([400, expect.stringMatching(/last character/)]);
    expect(((await (await link(owner, acme.slug)).json()) as { details: unknown }).details).toEqual({ gstin: [expect.stringMatching(/last character/)] });
    fake.refuse = { code: "SOMETHING_NEW" };
    expect(await said(answers)).toEqual([400, expect.stringMatching(/wasn't accepted/)]);
    fake.refuse = { code: "SOMETHING_NEW", message: "The TAN belongs to\n another business." };
    expect(await said(answers)).toEqual([400, "One of these answers wasn't accepted: The TAN belongs to another business."]);
    expect((await getBooksLink(acme.id)).status).toBe("on");
  });
  it("says why setup isn't finished instead of saying it saved", async () => {
    fake.unfinished = "GST_SCHEME_CONFLICT";
    const res = await link(owner, acme.slug);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ linked: true, consent: true, setupProblem: expect.stringMatching(/Not registered for GST/), details: { gstScheme: [expect.stringMatching(/Not registered for GST/)] } });
    expect((await getBooksLink(acme.id)).status).toBe("linked");
  });
  it("tells MyCA the GSTIN is gone when a company gives up its registration", async () => {
    await connect();
    const res = await link(owner, acme.slug, { ...answers, gstScheme: "none" });
    expect(((await res.json()) as { setupProblem: unknown }).setupProblem).toBeNull();
    expect(fake.linkBodies[1]).toMatchObject({ gstScheme: "none", gstin: "" });
  });
  it("sends the trade only when one is chosen", async () => {
    expect((await link(owner, acme.slug, { ...answers, businessType: "" })).status).toBe(200);
    expect((await link(owner, acme.slug, { ...answers, businessType: "fashion" })).status).toBe(200);
    expect((await link(owner, acme.slug, { ...answers, businessType: "castles" })).status).toBe(400);
    expect(fake.linkBodies.map((b) => b.businessType)).toEqual([undefined, "fashion"]);
  });
  it("needs a TAN only from a company that deducts TDS, and never sends a leftover one", async () => {
    expect((await link(owner, acme.slug, { ...answers, tan: "" })).status).toBe(400);
    expect((await link(owner, acme.slug, { ...answers, deductsTds: undefined })).status).toBe(400);
    expect(fake.calls).toEqual([]);
    expect((await link(owner, acme.slug, { ...answers, deductsTds: false })).status).toBe(200);
    expect(fake.linkBodies[0]).toMatchObject({ deductsTds: false });
    expect(fake.linkBodies[0]).not.toHaveProperty("tan");
  });
  it("explains a company that is already linked, without naming the other one", async () => {
    const res = await link(owner, acme.slug, { ...answers, gstin: "36TAKEN0000D1ZJ" });
    expect(res.status).toBe(409);
    expect((await getBooksLink(acme.id)).status).toBe("on");
  });
  it("can finish setup again and disconnect, which leaves the switch on", async () => {
    await connect();
    const first = await getBooksLink(acme.id);
    expect((await link(owner, acme.slug)).status).toBe(200);
    expect(await getBooksLink(acme.id)).toEqual(first);
    const res = await unlinkRoute(owner.req(`http://localhost/api/startups/${acme.slug}/books/link`, { method: "DELETE", headers: from() }), at(acme.slug));
    expect(res.status).toBe(200);
    expect(await getBooksLink(acme.id)).toEqual({ status: "on", businessId: null, linkedOn: null });
  });
  it("refuses a request from another site", async () => {
    const res = await linkRoute(
      owner.req(`http://localhost/api/startups/${acme.slug}/books/link`, { method: "POST", headers: { ...json, "sec-fetch-site": "cross-site" }, body: JSON.stringify(answers) }),
      at(acme.slug),
    );
    expect(res.status).toBe(403);
  });
});

describe("reading the overview", () => {
  it("shows what MyCA returns, asks each person to agree first, and tells apart unlinked from down", async () => {
    expect(await load(owner, acme.id)).toEqual({ state: "not_linked" });
    await connect();
    const r = await load(owner, acme.id);
    expect(r?.state === "ready" && r.overview.gst?.toPay).toBe(151380);
    const staff = await makePerson({ name: "Finance", org: { firmId: firmA.id, role: "finance" } });
    expect(await load(staff, acme.id)).toEqual({ state: "consent" });
    expect((await consent(staff, acme.slug, {})).status).toBe(400);
    expect((await consent(staff, acme.slug)).status).toBe(200);
    expect((await load(staff, acme.id))?.state).toBe("ready");
    fake.mode = "down";
    expect(await load(owner, acme.id)).toEqual({ state: "down" });
    fake.mode = "busy";
    expect(await load(owner, acme.id)).toEqual({ state: "busy" });
  });
});

describe("when MyCA asks for two-step sign-in, or refuses", () => {
  it("says which, on the page and when adding books", async () => {
    await connect();
    fake.mode = "two-step";
    expect(await load(owner, acme.id)).toEqual({ state: "two_step" });
    const noCode = await makePerson({ name: "No Code", org: { firmId: firmA.id, role: "owner" } });
    const asked = await link(noCode, acme.slug);
    expect([asked.status, await asked.json()]).toEqual([403, { error: "Set up two-step sign-in to open Books.", code: "NEEDS_TWO_STEP" }]);
    fake.mode = "forbidden";
    expect(await load(owner, acme.id)).toEqual({ state: "refused" });
    const no = await link(noCode, acme.slug);
    expect(no.status).toBe(403);
    expect((await no.json()).error).toMatch(/refused/);
  });
});

describe("losing access", () => {
  const url = (id: string) => `http://localhost/api/org/members/${id}`;
  const user = (userId: string) => ({ params: Promise.resolve({ userId }) });

  it("ends MyCA sessions and stops passes when a member is removed", async () => {
    await connect();
    const p = await makePerson({ name: "Leaver", org: { firmId: firmA.id, role: "admin" } });
    expect((await leaveOrg(owner.req(url(p.id), { method: "DELETE" }), user(p.id))).status).toBe(200);
    expect(fake.revoked).toEqual([{ sub: p.id, company: acme.id, role: "none" }]);
    expect(await getBooksAccess(p.id, acme.id)).toBeNull();
    expect((await consent(p, acme.slug)).status).toBe(404);
  });
  it("does the same for a role change, a member rule and a company member", async () => {
    await connect();
    const a = await makePerson({ name: "Demoted", org: { firmId: firmA.id, role: "admin" } });
    await changeRole(owner.req(url(a.id), { method: "PATCH", headers: json, body: JSON.stringify({ role: "viewer" }) }), user(a.id));
    const b = await makePerson({ name: "Hidden", org: { firmId: firmA.id, role: "finance" } });
    await changeAccess(owner.req(url(b.id), { method: "PUT", headers: json, body: JSON.stringify({ revoked: ["finance:read"] }) }), user(b.id));
    const c = await makePerson({ name: "Founder", company: { startupId: acme.id, role: "founder" } });
    await leaveCompany(owner.req(`http://localhost/api/startups/${acme.slug}/members/${c.id}`, { method: "DELETE" }), { params: Promise.resolve({ slug: acme.slug, userId: c.id }) });
    expect(fake.revoked.map((r) => r.sub)).toEqual([a.id, b.id, c.id]);
  });
  it("does the same when a professional is taken off a company", async () => {
    await connect();
    const pro = await makePerson({ name: "Assigned", org: { firmId: firmA.id, role: "professional" } });
    await setAssignments(firmA.id, [acme.id], { leadUserId: pro.id }, "test");
    expect((await getBooksAccess(pro.id, acme.id))?.role).toBe("accountant");
    const res = await firmRoute(owner.req("http://localhost/api/firm", { method: "POST", headers: from(), body: JSON.stringify({ action: "assign", startupIds: [acme.id], leadUserId: null }) }));
    expect(res.status).toBe(200);
    expect(fake.revoked).toEqual([{ sub: pro.id, company: acme.id, role: "none" }]);
  });
  it("leaves people alone when nothing about their books access changed", async () => {
    await connect();
    const p = await makePerson({ name: "Viewer", org: { firmId: firmA.id, role: "viewer" } });
    await leaveOrg(owner.req(url(p.id), { method: "DELETE" }), user(p.id));
    expect(fake.revoked).toEqual([]);
  });
  it("still removes the member when MyCA is down", async () => {
    await connect();
    fake.mode = "down";
    const p = await makePerson({ name: "Leaver 2", org: { firmId: firmA.id, role: "admin" } });
    expect((await leaveOrg(owner.req(url(p.id), { method: "DELETE" }), user(p.id))).status).toBe(200);
    expect(await getBooksAccess(p.id, acme.id)).toBeNull();
  });
});

describe("nothing leaks", () => {
  it("keeps MyCA tokens, passes and amounts out of responses and the database", async () => {
    const answered = [await (await link(owner, acme.slug)).text(), await (await consent(owner, acme.slug)).text()].join("\n");
    await load(owner, acme.id);
    const tokens = [...fake.tokens.keys()];
    expect(tokens.length).toBeGreaterThan(0);
    const db = await getDb();
    const tables = ((await db.execute(sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`)) as unknown as { rows: { table_name: string }[] }).rows;
    let dump = "";
    for (const t of tables) dump += JSON.stringify(((await db.execute(sql`SELECT * FROM ${sql.identifier(t.table_name)}`)) as unknown as { rows: unknown[] }).rows);
    expect(dump).toContain(acme.id);
    for (const place of [answered, dump]) {
      for (const t of tokens) expect(place).not.toContain(t);
      expect(place).not.toMatch(/eyJhbGciOiJSUzI1NiIs|755200|151380|HYDA12345B/);
    }
    const cols = ((await db.execute(sql`SELECT column_name FROM information_schema.columns WHERE table_name = 'books_links' ORDER BY 1`)) as unknown as { rows: { column_name: string }[] }).rows;
    expect(cols.map((c) => c.column_name)).toEqual(["business_id", "linked_at", "startup_id", "status", "updated_at", "updated_by"]);
  });
});
