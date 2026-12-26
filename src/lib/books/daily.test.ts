import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { saveMemberAccess } from "@/lib/access/member-access";
import { POST as previewRoute } from "@/app/api/startups/[slug]/books/preview/route";
import { POST as confirmRoute } from "@/app/api/startups/[slug]/books/confirm/route";
import { POST as draftRoute } from "@/app/api/startups/[slug]/books/drafts/route";
import { FakeMyca, newLinkKeyPem } from "@/test/fake-myca";
import { makeFirm, makePerson, makeStartup, type Person } from "@/test/people";
import { revokePerson } from "./client";
import { askBooks, forgetSessions, listOpenDrafts } from "./daily";
import { mayChange, mayRead } from "./names";
import { publicJwks } from "./pass";
import { saveBooksLink, setBooksSwitch } from "./store";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-books-daily-"));
const fake = new FakeMyca(publicJwks);
const BUSINESS = "33333333-3333-4333-8333-333333333333";
let ip = 0;
let acme: Awaited<ReturnType<typeof makeStartup>>;
let owner: Person, second: Person, noFinance: Person, stranger: Person;

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  process.env.WEBHOOKS_DISABLED = "1";
  delete (globalThis as unknown as { __db?: unknown }).__db;
  await getDb();
  await fake.start();
  vi.stubEnv("MYCA_API_URL", fake.url);
  vi.stubEnv("MYCA_LINK_PRIVATE_KEY", newLinkKeyPem());
  const firm = await makeFirm("Daily firm");
  const elsewhere = await makeFirm("Elsewhere");
  acme = await makeStartup(firm.id, "Acme Daily");
  owner = await makePerson({ name: "Kavya Rao", org: { firmId: firm.id, role: "owner" } });
  second = await makePerson({ name: "Ravi Iyer", org: { firmId: firm.id, role: "admin" } });
  noFinance = await makePerson({ name: "Meera Das", org: { firmId: firm.id, role: "admin" } });
  await saveMemberAccess({ firmId: firm.id, userId: noFinance.id, granted: [], revoked: ["finance:read"], companyIds: null, updatedBy: owner.id });
  stranger = await makePerson({ name: "Someone Else", org: { firmId: elsewhere.id, role: "owner" } });
  await setBooksSwitch(acme.id, true, "test");
  await saveBooksLink(acme.id, BUSINESS, "test");
}, 90_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.stop();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
beforeEach(() => {
  fake.reset();
  forgetSessions();
  fake.links.set(acme.id, BUSINESS);
  for (const p of [owner, second, noFinance, stranger]) fake.consented.add(p.id);
});

const whoIs = (p: Person) => ({ person: { userId: p.id, name: p.name, email: p.email, mfa: false }, company: acme.id, role: "owner" as const });
type Route = typeof previewRoute;
const post = (route: Route, path: string, p: Person, body: unknown) =>
  route(
    p.req(`http://localhost/api/startups/${acme.slug}/books/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.8.0.${++ip}` },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug: acme.slug }) },
  );
const change = { page: "sales", name: "create_invoice", args: { partyName: "Vega Traders" } };
const preview = (p: Person, body: unknown = change) => post(previewRoute, "preview", p, body);
const confirm = (p: Person, seal: string) => post(confirmRoute, "confirm", p, { seal });
const draft = (p: Person, body: unknown) => post(draftRoute, "drafts", p, body);
const sealOf = async (res: Response) => ((await res.json()) as { seal: string }).seal;

describe("the list of MyCA names", () => {
  it("lets a page call only its own names", () => {
    expect(mayRead("sales", "list_invoices")).toBe(true);
    expect(mayRead("purchases", "list_invoices")).toBe(false);
    expect(mayRead("sales", "create_invoice")).toBe(false);
    expect(mayChange("sales", "create_invoice")).toBe(true);
    expect(mayChange("reports", "create_invoice")).toBe(false);
    expect(mayChange("needs-you", "exception_decide")).toBe(true);
    for (const name of ["constructor", "__proto__", "toString", ""]) expect(mayRead("sales", name) || mayChange("sales", name)).toBe(false);
  });

  it("refuses any other name before calling MyCA", async () => {
    expect((await preview(owner, { ...change, name: "delete_business" })).status).toBe(400);
    expect((await preview(owner, { ...change, page: "reports" })).status).toBe(400);
    expect((await draft(owner, { ...change, name: "lock_period", key: crypto.randomUUID() })).status).toBe(400);
    expect(await askBooks(whoIs(owner), "sales", "trial_balance" as never)).toEqual({ ok: false, error: "UNAVAILABLE" });
    expect(fake.calls).toEqual([]);
  });
});

describe("who can use them", () => {
  it("answers 404 to a stranger and to someone who can't see finance, without calling MyCA", async () => {
    for (const p of [stranger, noFinance]) {
      expect((await preview(p)).status).toBe(404);
      expect((await confirm(p, "x")).status).toBe(404);
      expect((await draft(p, { ...change, key: crypto.randomUUID() })).status).toBe(404);
    }
    expect(fake.calls).toEqual([]);
  });
});

describe("a change in three steps", () => {
  it("previews, then posts only on confirm", async () => {
    const res = await preview(owner);
    expect(res.status).toBe(200);
    const text = await res.clone().text();
    expect(text).not.toMatch(/fake-preview|fake-token/);
    expect(fake.posted).toEqual([]);
    const done = await confirm(owner, await sealOf(res));
    expect(done.status).toBe(200);
    expect(fake.posted).toEqual([{ name: "create_invoice", args: change.args, by: owner.id }]);
  });

  it("posts once on a double tap", async () => {
    const seal = await sealOf(await preview(owner));
    const both = await Promise.all([confirm(owner, seal), confirm(owner, seal)]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(fake.posted).toHaveLength(1);
  });

  it("won't confirm someone else's preview, or one that was changed", async () => {
    const seal = await sealOf(await preview(owner));
    expect((await confirm(second, seal)).status).toBe(400);
    expect((await confirm(owner, `${seal.slice(0, -4)}AAAA`)).status).toBe(400);
    expect(fake.posted).toEqual([]);
  });

  it("says it can't tell when the answer to a confirm is lost, and a second try posts nothing more", async () => {
    const seal = await sealOf(await preview(owner));
    fake.dropConfirmAnswer = true;
    const lost = await confirm(owner, seal);
    expect(lost.status).toBe(502);
    expect((await lost.json()).error).toMatch(/can't tell/i);
    expect((await confirm(owner, seal)).status).toBe(200);
    expect(fake.posted).toHaveLength(1);
  });

  it("shows MyCA's own reason when it refuses", async () => {
    fake.refuseBusiness = { status: 403, code: "ROLE_NOT_ALLOWED", message: "Staff can't cancel an invoice." };
    const res = await preview(owner);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("Staff can't cancel an invoice.");
  });

  it("doesn't blame the person when MyCA refuses our own session", async () => {
    fake.refuseBusiness = { status: 403, code: "LINKED_SESSION_SCOPE", message: "Outside the linked session." };
    const res = await preview(owner);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("linked session");
  });
});

describe("save for later", () => {
  it("makes one draft in MyCA for one key, and posts nothing", async () => {
    const key = crypto.randomUUID();
    for (let i = 0; i < 2; i++) expect((await draft(owner, { ...change, note: "Check the rate", key })).status).toBe(200);
    expect(fake.drafts).toHaveLength(1);
    expect(fake.drafts[0]).toMatchObject({ name: "create_invoice", args: change.args, note: "Check the rate", key });
    expect(fake.posted).toEqual([]);
    const open = await listOpenDrafts(whoIs(owner));
    expect(open.ok && open.data.drafts).toHaveLength(1);
  });
});

describe("MyCA sessions", () => {
  it("opens one session for several calls, and never shares it between people", async () => {
    fake.answers.set("list_invoices", { invoices: [] });
    for (let i = 0; i < 3; i++) expect(await askBooks(whoIs(owner), "sales", "list_invoices")).toEqual({ ok: true, data: { invoices: [] } });
    expect(fake.passes).toHaveLength(1);
    await askBooks(whoIs(second), "sales", "list_invoices");
    expect(fake.passes.map((p) => p.sub)).toEqual([owner.id, second.id]);
  });

  it("opens a new one when MyCA has ended it, once", async () => {
    fake.answers.set("list_invoices", {});
    await askBooks(whoIs(owner), "sales", "list_invoices");
    fake.tokens.clear();
    expect((await askBooks(whoIs(owner), "sales", "list_invoices")).ok).toBe(true);
    expect(fake.passes).toHaveLength(2);
  });

  it("drops a held session when the person's access ends", async () => {
    fake.answers.set("list_invoices", {});
    await askBooks(whoIs(owner), "sales", "list_invoices");
    await revokePerson({ person: whoIs(owner).person, company: acme.id });
    await askBooks(whoIs(owner), "sales", "list_invoices");
    expect(fake.calls.filter((c) => c.endsWith("/link/session"))).toHaveLength(2);
  });

  it("keeps tokens and figures out of the database and the logs", async () => {
    const lines: string[] = [];
    const spies = (["log", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation((...a) => void lines.push(a.join(" "))));
    await confirm(owner, await sealOf(await preview(owner)));
    // Warnings are written only outside tests, so the refused call runs as in production.
    fake.refuseBusiness = { status: 409, code: "PERIOD_CLOSED", message: "Vega Traders is in a closed month." };
    vi.stubEnv("NODE_ENV", "production");
    await askBooks(whoIs(owner), "sales", "customer_statement", { partyName: "Vega Traders" });
    vi.stubEnv("NODE_ENV", "test");
    spies.forEach((s) => s.mockRestore());
    expect(lines.join("\n")).toContain("PERIOD_CLOSED");
    const db = await getDb();
    const tables = (await db.execute(sql`SELECT "table_name" FROM information_schema.tables WHERE "table_schema" = 'public'`)) as unknown as { rows: { table_name: string }[] };
    let saved = "";
    for (const t of tables.rows) saved += JSON.stringify(await db.execute(sql`SELECT * FROM ${sql.identifier(t.table_name)}`));
    expect(saved).toContain("books.change_confirmed");
    for (const text of [lines.join("\n"), saved]) expect(text).not.toMatch(/fake-token|fake-preview|Vega Traders/);
  });
});
