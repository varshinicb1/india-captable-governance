import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, schema } from "@/db";
import { saveMemberAccess } from "@/lib/access/member-access";
import { POST as previewRoute } from "@/app/api/startups/[slug]/books/preview/route";
import { POST as confirmRoute } from "@/app/api/startups/[slug]/books/confirm/route";
import { POST as draftRoute } from "@/app/api/startups/[slug]/books/drafts/route";
import { DELETE as dropRoute } from "@/app/api/startups/[slug]/books/drafts/[id]/route";
import { POST as checkDraftRoute } from "@/app/api/startups/[slug]/books/drafts/[id]/preview/route";
import { GET as downloadRoute } from "@/app/api/startups/[slug]/books/download/route";
import { GET as needsRoute } from "@/app/api/startups/[slug]/books/needs-you/route";
import { POST as uploadRoute } from "@/app/api/startups/[slug]/books/upload/route";
import { GET as countsRoute } from "@/app/api/firm/books/route";
import { saveOrgPolicy } from "@/lib/security/org-policy";
import { resetRateLimits } from "@/lib/security/rate-limit";
import { FakeMyca, newLinkKeyPem } from "@/test/fake-myca";
import { makeFirm, makePerson, makeStartup, type Person } from "@/test/people";
import { revokePerson } from "./client";
import { askBooks, checkDraft as openDraft, forgetSessions, listOpenDrafts, previewChange } from "./daily";
import { mayChange, mayRead } from "./names";
import { publicJwks } from "./pass";
import { loadNeedsYou } from "./needs-you";
import { saveBooksLink, setBooksSwitch } from "./store";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-books-daily-"));
const fake = new FakeMyca(publicJwks);
const BUSINESS = "33333333-3333-4333-8333-333333333333";
let ip = 0;
let acme: Awaited<ReturnType<typeof makeStartup>>;
let owner: Person, second: Person, clerk: Person, noFinance: Person, stranger: Person;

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
  clerk = await makePerson({ name: "Farah Ali", org: { firmId: firm.id, role: "finance" } });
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
beforeEach(async () => {
  resetRateLimits();
  fake.reset();
  await forgetSessions();
  fake.links.set(acme.id, BUSINESS);
  for (const p of [owner, second, clerk, noFinance, stranger]) fake.consented.add(p.id);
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
const get = (route: (req: Request, ctx: { params: Promise<{ slug: string }> }) => Promise<Response>, path: string, p: Person) =>
  route(p.req(`http://localhost/api/startups/${acme.slug}/books/${path}`), { params: Promise.resolve({ slug: acme.slug }) });
const onDraft = (route: typeof dropRoute, method: string, p: Person, id: string, body: unknown = {}) =>
  route(
    p.req(`http://localhost/api/startups/${acme.slug}/books/drafts/${id}`, { method, headers: { "content-type": "application/json", "x-forwarded-for": `10.9.0.${++ip}` }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ slug: acme.slug, id }) },
  );
const checkDraft = (p: Person, id: string) => onDraft(checkDraftRoute, "POST", p, id);
const dropDraft = (p: Person, id: string, reason: string) => onDraft(dropRoute, "DELETE", p, id, { reason });
const aBill = () =>
  fake.addDraft({
    businessId: BUSINESS,
    name: "create_purchase",
    args: { partyName: "Kaveri Papers" },
    summary: "Purchase bill from Kaveri Papers: total ₹2,360.00.",
    preparedBy: { kind: "person", name: "Farah Ali", sub: clerk.id },
    sources: [{ kind: "upload", sha256: "a".repeat(64), label: "Bill 119" }],
    note: "From the email folder",
  });
const sealOf = async (res: Response) => ((await res.json()) as { seal: string }).seal;

describe("the list of MyCA names", () => {
  it("lets a page call only its own names", () => {
    expect(mayRead("sales", "list_invoices")).toBe(true);
    expect(mayRead("purchases", "list_invoices")).toBe(false);
    expect(mayRead("sales", "create_invoice")).toBe(false);
    expect(mayChange("sales", "create_invoice")).toBe(true);
    expect(mayChange("reports", "create_invoice")).toBe(false);
    expect(mayChange("needs-you", "exception_decide")).toBe(true);
    expect(mayChange("bank", "import_bank")).toBe(true);
    expect(mayChange("needs-you", "complete_reminder")).toBe(true);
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
      expect((await checkDraft(p, "drf_1")).status).toBe(404);
      expect((await dropDraft(p, "drf_1", "Not ours")).status).toBe(404);
      expect((await post(uploadRoute, "upload", p, { name: "a.csv", content: "a" })).status).toBe(404);
      expect((await get(needsRoute, "needs-you", p)).status).toBe(404);
      expect((await get(downloadRoute, "download?file=trial-balance", p)).status).toBe(404);
    }
    expect(fake.calls).toEqual([]);
  });
});

describe("a change in three steps", () => {
  it("previews, then posts only on confirm", async () => {
    const res = await preview(owner);
    expect(res.status).toBe(200);
    const text = await res.clone().text();
    // MyCA's reply also carries the code ("confirm 3e8d…"), so neither may travel.
    expect(text).not.toMatch(/fake-token|confirm [0-9a-f]{12}|"token"|"reply"/);
    expect(JSON.parse(text)).toMatchObject({ state: "ready", summary: expect.stringContaining("total ₹531.00"), effects: ["Kiran Stores owes you ₹531.00 more.", "It goes into your GSTR-1 for December 2026."], figures: { taxable: 450, tax: 81, total: 531 } });
    expect(fake.posted).toEqual([]);
    const done = await confirm(owner, await sealOf(res));
    expect(done.status).toBe(200);
    expect(await done.json()).toEqual({ state: "posted", text: "Posted INV-0005 to Kiran Stores on 27 December 2026 for ₹531.00 (₹450.00 plus ₹81.00 GST)." });
    expect(fake.posted).toEqual([{ name: "create_invoice", args: change.args, by: owner.id }]);
  });

  it("posts once on a double tap", async () => {
    const seal = await sealOf(await preview(owner));
    const both = await Promise.all([confirm(owner, seal), confirm(owner, seal)]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(fake.posted).toHaveLength(1);
  });

  it("shows MyCA's reasons when a 200 says it is blocked, with nothing to confirm", async () => {
    fake.blockers = ["That bill is not in these books."];
    const res = await preview(owner);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: "blocked", reasons: ["That bill is not in these books."] });
    fake.blockers = [];
    expect(await (await preview(owner)).json()).toEqual({ state: "blocked", reasons: ["Some of the details were missing or not in the right form, so nothing was changed."] });
  });

  it("never says posted when a 200 says it wasn't", async () => {
    const seal = await sealOf(await preview(owner));
    await preview(owner); // MyCA keeps one waiting preview for each person, so the first is gone.
    const res = await confirm(owner, seal);
    expect(await res.json()).toEqual({ state: "expired", newer: true });
    expect(fake.posted).toEqual([]);
  });

  it("won't confirm someone else's preview, or one that was changed", async () => {
    const seal = await sealOf(await preview(owner));
    expect((await confirm(second, seal)).status).toBe(400);
    expect((await confirm(owner, `${seal.slice(0, -4)}AAAA`)).status).toBe(400);
    expect(fake.posted).toEqual([]);
  });

  it("tells a preview nobody replaced from one that is simply unknown to MyCA", async () => {
    const seal = await sealOf(await preview(owner));
    fake.reset();
    fake.links.set(acme.id, BUSINESS);
    fake.consented.add(owner.id);
    expect(await (await confirm(owner, seal)).json()).toEqual({ state: "expired", newer: false });
  });

  it("says a statement came in without telling the person to type anything", async () => {
    fake.confirmSays = 'Bank statement brought in: 6 rows read, 0 posted to your books. 2 lines were already in the books and are linked, 4 wait for you to match. Say "match bank" to go through them.';
    const args = { documentSha256: "a".repeat(64), type: "csv", fileName: "december-statement.csv", post: "hold" };
    const done = await (await confirm(owner, await sealOf(await preview(owner, { page: "bank", name: "import_bank", args })))).json();
    expect(done).toEqual({ state: "posted", text: "Bank statement brought in: 6 rows read, 0 posted to your books. 2 lines were already in the books and are linked, 4 wait for you to match." });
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
    fake.refuseBusiness = { status: 403, code: "ROLE_NOT_ALLOWED", hint: "Staff can't cancel an invoice." };
    const res = await preview(owner);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("Staff can't cancel an invoice.");
  });

  it("doesn't blame the person when MyCA refuses our own session", async () => {
    fake.refuseBusiness = { status: 403, code: "LINKED_SESSION_SCOPE", hint: "Outside the linked session." };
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

  it("carries the paper it came from, and MyCA's next page mark unread", async () => {
    const sources = [{ sha256: "b".repeat(64), label: "Bill 120" }];
    expect((await draft(owner, { ...change, sources, key: crypto.randomUUID() })).status).toBe(200);
    expect(fake.drafts[0]!.sources).toEqual([{ kind: "upload", ...sources[0] }]);
    aBill();
    const first = await listOpenDrafts(whoIs(owner), { limit: 1 });
    if (!first.ok || !first.data.next) throw new Error("no next page");
    const second = await listOpenDrafts(whoIs(owner), { limit: 1, cursor: first.data.next });
    expect(second.ok && [second.data.drafts[0]!.name, second.data.next]).toEqual(["create_invoice", null]);
  });

  it("says in words why MyCA can't save one more", async () => {
    fake.refuseBusiness = { status: 409, code: "DRAFTS_FULL" };
    const res = await draft(owner, { ...change, key: crypto.randomUUID() });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/200 saved drafts/);
  });
});

describe("checking a draft", () => {
  it("shows a fresh preview with who prepared it and from which paper, then posts once", async () => {
    const d = aBill();
    const res = await checkDraft(owner, d.id);
    const shown = await res.json();
    expect(shown).toMatchObject({ state: "ready", draft: { name: "create_purchase", preparedBy: "Farah Ali", sources: ["Bill 119"], note: "From the email folder" } });
    expect(JSON.stringify(shown)).not.toMatch(/"token"|confirm [0-9a-f]{12}/);
    const both = await Promise.all([confirm(owner, shown.seal), confirm(owner, shown.seal)]);
    expect(both.every((r) => r.status === 200)).toBe(true);
    expect((await Promise.all(both.map((r) => r.json()))).some((r) => r.state === "posted")).toBe(true);
    expect(fake.posted).toHaveLength(1);
    expect(await (await confirm(owner, shown.seal)).json()).toEqual({ state: "finished", how: "posted" });
    expect(fake.posted).toHaveLength(1);
  });

  it("works it out again before posting, and shows it afresh when it has changed", async () => {
    const d = aBill();
    const shown = await (await checkDraft(owner, d.id)).json();
    fake.previewSays = { summary: "Purchase bill from Kaveri Papers: total ₹2,400.00.", effects: [], figures: { total: 2400 } };
    const again = await (await confirm(owner, shown.seal)).json();
    expect(again).toMatchObject({ state: "changed", preview: { state: "ready", figures: { total: 2400 } } });
    expect(fake.posted).toEqual([]);
    expect(await (await confirm(owner, again.preview.seal)).json()).toMatchObject({ state: "posted" });
  });

  it("treats a draft someone else posted or dropped as finished", async () => {
    const d = aBill();
    const shown = await (await checkDraft(owner, d.id)).json();
    d.state = "dropped";
    expect(await (await confirm(owner, shown.seal)).json()).toEqual({ state: "finished", how: "dropped" });
    expect(await (await checkDraft(owner, d.id)).json()).toMatchObject({ state: "finished", how: "dropped" });
    expect(await (await checkDraft(owner, "drf_gone")).json()).toEqual({ state: "finished", how: null });
    expect(await (await dropDraft(owner, d.id, "Twice")).json()).toEqual({ state: "finished" });
    expect(fake.posted).toEqual([]);
  });

  it("won't post a draft of a kind that isn't on our list", async () => {
    const d = fake.addDraft({ businessId: BUSINESS, name: "lock_period", args: {}, summary: "Lock December" });
    const res = await checkDraft(owner, d.id);
    expect(await res.json()).toMatchObject({ state: "elsewhere" });
    expect(fake.posted).toEqual([]);
  });

  it("is dropped only with a reason, and staff drop only their own", async () => {
    const theirs = aBill();
    const other = fake.addDraft({ businessId: BUSINESS, name: "create_purchase", args: {}, summary: "x", preparedBy: { kind: "agent", name: "Books helper" } });
    expect((await dropDraft(owner, theirs.id, " ")).status).toBe(400);
    const refused = await dropDraft(clerk, other.id, "Not needed");
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toContain("Staff drop their own drafts.");
    expect((await dropDraft(clerk, theirs.id, "Entered twice")).status).toBe(200);
    expect(theirs).toMatchObject({ state: "dropped", droppedReason: "Entered twice" });
  });
});

describe("Needs you", () => {
  it("lists drafts, exceptions and reminders that are due, with who, from what and where to check", async () => {
    const d = aBill();
    fake.addDraft({ businessId: BUSINESS, name: "post_expense", args: {}, summary: "Net Co ₹1,180.00", preparedBy: { kind: "agent", name: "Books helper" } });
    fake.answers.set("list_reminders", { today: "2026-12-26", due: 1, reminders: [{ id: "REM-1", text: "Send bills to Dev", due: "2026-12-26", createdOn: "2026-12-20", createdBy: "x", done: null, inDays: 0, state: "today" }, { id: "REM-2", text: "Later one", due: "2027-02-01", createdOn: "2026-12-20", createdBy: "x", done: null, inDays: 37, state: "later" }] });
    const r = await loadNeedsYou(whoIs(owner), acme.slug);
    if (r.state !== "ready") throw new Error(r.state);
    expect(r.rows.map((x) => [x.kind, x.who, x.source])).toEqual([
      ["draft", "Prepared by Books helper, an agent", "No paper attached"],
      ["draft", "Prepared by Farah Ali", "From Bill 119"],
      ["exception", "Found in your books", "From the bank statement"],
      ["reminder", "Set on 20 Dec", "A reminder in Books"],
    ]);
    expect(r.rows[1]!.href).toBe(`/books/${acme.slug}/draft/${d.id}`);
    expect(r.later.map((x) => x.title)).toEqual(["Later one"]);
    expect(r.rows[3]).toMatchObject({ href: `/books/${acme.slug}/entry/complete_reminder?for=REM-1`, cta: "Mark as done" });
    expect(r.rows.slice(0, 3).map((x) => x.cta)).toEqual(["Review", "Review", "Review"]);
  });

  it("lets staff tick off a reminder too", async () => {
    fake.answers.set("list_reminders", { today: "2026-12-26", due: 1, reminders: [{ id: "REM-1", text: "Send bills to Dev", due: "2026-12-26", createdOn: "2026-12-20", createdBy: "x", done: null, inDays: 0, state: "today" }] });
    const r = await loadNeedsYou({ ...whoIs(clerk), role: "staff" }, acme.slug);
    if (r.state !== "ready") throw new Error(r.state);
    expect(r.rows.find((x) => x.kind === "reminder")).toMatchObject({ href: `/books/${acme.slug}/entry/complete_reminder?for=REM-1`, cta: "Mark as done" });
  });

  it("waits 4 seconds for anything it only reads, and 8 when saving", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    const waits = async (run: () => Promise<unknown>) => {
      await forgetSessions();
      spy.mockClear();
      await run();
      return Math.max(...spy.mock.calls.map(([ms]) => ms));
    };
    try {
      const who = whoIs(owner);
      expect(await waits(() => askBooks(who, "sales", "list_invoices"))).toBeLessThanOrEqual(4000);
      expect(await waits(() => loadNeedsYou(who, acme.slug))).toBeLessThanOrEqual(4000);
      expect(await waits(() => listOpenDrafts(who))).toBeLessThanOrEqual(4000);
      expect(await waits(() => openDraft(who, "none"))).toBeLessThanOrEqual(4000);
      expect(await waits(() => countsRoute(owner.req("http://localhost/api/firm/books")))).toBeLessThanOrEqual(4000);
      expect(await waits(() => previewChange(who, "sales", "create_invoice", change.args))).toBe(8000);
    } finally {
      spy.mockRestore();
    }
  });

  it("leaves out clients of an organisation whose sign-in rules this visit doesn't meet", async () => {
    const strict = await makeFirm("Strict firm");
    const theirs = await makeStartup(strict.id, "Strict Daily");
    await setBooksSwitch(theirs.id, true, "test");
    await saveBooksLink(theirs.id, "44444444-4444-4444-8444-444444444444", "test");
    const both = await makePerson({ name: "Both Firms", org: { firmId: acme.firmId, role: "owner" } });
    await (await getDb()).insert(schema.orgMemberships).values({ firmId: strict.id, userId: both.id, role: "owner" });
    const ask = async () => ((await (await countsRoute(both.req("http://localhost/api/firm/books"))).json()) as { clients: { slug: string }[] }).clients.map((c) => c.slug).sort();
    expect(await ask()).toEqual([acme.slug, theirs.slug].sort());
    await saveOrgPolicy(strict.id, { requireMfa: true, ipAllowlist: [] }, "test");
    expect(await ask()).toEqual([acme.slug]);
  });

  it("still shows the rest when one of the three doesn't answer, and says so", async () => {
    fake.answers.set("exceptions", { nonsense: true });
    const r = await loadNeedsYou(whoIs(owner), acme.slug);
    expect(r).toMatchObject({ state: "ready", missing: ["things to sort out"] });
  });

  it("gives a firm counts only when MyCA sends them, without opening any client's books", async () => {
    const ask = async () => (await countsRoute(owner.req("http://localhost/api/firm/books"))).json();
    expect(await ask()).toEqual({ clients: [{ startupId: acme.id, slug: acme.slug, needsYou: null }] });
    fake.needsYou.set(acme.id, { drafts: 2, exceptions: 1, remindersDue: 0, oldestAt: "2026-12-24T10:00:00Z" });
    expect(await ask()).toEqual({ clients: [{ startupId: acme.id, slug: acme.slug, needsYou: { drafts: 2, exceptions: 1, remindersDue: 0, oldestAt: "2026-12-24T10:00:00Z" } }] });
    expect(fake.calls.every((c) => c === "POST /v1/link/overview")).toBe(true);
    fake.mode = "down";
    expect(await ask()).toEqual({ clients: [{ startupId: acme.id, slug: acme.slug, needsYou: null }] });
  });
});

describe("files", () => {
  it("uploads a text file, then a statement is proposed by its mark and never without one", async () => {
    const up = await post(uploadRoute, "upload", owner, { name: "december.csv", content: "Date,Narration\n" });
    const { sha256 } = await up.json();
    expect(sha256).toBe(fake.uploads[0]!.sha256);
    const args = { documentSha256: sha256, type: "csv", fileName: "december.csv", post: "hold" };
    expect((await preview(owner, { page: "bank", name: "import_bank", args })).status).toBe(200);
    expect((await preview(owner, { page: "bank", name: "import_bank", args: { ...args, documentSha256: "" } })).status).toBe(400);
  });

  const asUrl = (type: string, bytes: Buffer) => `data:${type};base64,${bytes.toString("base64")}`;
  const PDF = Buffer.from("%PDF-1.7\n%\u00e2\u00e3\n");
  const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  const send = (name: string, content: string) => post(uploadRoute, "upload", owner, { name, content });

  it("passes a PDF, JPG or PNG bill on the way MyCA takes it", async () => {
    for (const [name, type, bytes] of [["bill.pdf", "application/pdf", PDF], ["bill.jpg", "image/jpeg", JPG], ["bill.png", "image/png", PNG]] as const) {
      expect((await send(name, asUrl(type, bytes))).status).toBe(200);
      expect(fake.uploads.at(-1)).toMatchObject({ name, content: asUrl(type, bytes) });
    }
  });

  it("goes by the file's first bytes, not its name or what it says it is", async () => {
    for (const [name, content] of [
      ["bill.pdf", asUrl("application/pdf", Buffer.from("MZ not a pdf at all"))],
      ["bill.png", asUrl("image/png", JPG)],
      ["bill.html", asUrl("text/html", Buffer.from("<script>"))],
      ["bill.pdf", "data:application/pdf;base64,%%%%"],
      ["bill.pdf", "%PDF\u0000\uFFFD"],
    ] as const) expect((await send(name, content)).status).toBe(400);
    expect(fake.calls).toEqual([]);
  });

  it("takes a bill of 5 MB and refuses a bigger one", async () => {
    const pdf = (size: number) => asUrl("application/pdf", Buffer.concat([PDF, Buffer.alloc(size - PDF.length, 65)]));
    expect((await send("bill.pdf", pdf(5_000_000))).status).toBe(200);
    fake.calls = [];
    const big = await send("bill.pdf", pdf(5_000_001));
    expect(big.status).toBe(400);
    expect((await big.json()).error).toContain("5 MB");
    expect(fake.calls).toEqual([]);
  });

  it("downloads MyCA's own file, and only the named ones", async () => {
    const csv = await get(downloadRoute, "download?file=profit-and-loss&from=2026-12-07&to=2026-12-27", owner);
    expect(csv.headers.get("content-disposition")).toContain("profit_and_loss_36AAACD0000D1ZQ_2026-12-07_2026-12-27.csv");
    expect(await csv.text()).toContain("Result,,Net profit,9292");
    expect(fake.queries.at(-1)).toEqual({ name: "profit_and_loss", args: { from: "2026-12-07", to: "2026-12-27" } });
    const xlsx = await get(downloadRoute, "download?file=trial-balance", owner);
    expect(Buffer.from(await xlsx.arrayBuffer()).toString("base64")).toBe("UEsDBA==");
    expect((await get(downloadRoute, "download?file=everything", owner)).status).toBe(400);
    expect((await get(downloadRoute, "download?file=profit-and-loss&from=yesterday", owner)).status).toBe(400);
  });
});

describe("a stored paper", () => {
  const get1 = (sha: string, p: Person) => get(downloadRoute, `download?file=paper&for=${sha}`, p);
  it("comes back as the file that was stored, named and typed by what it is", async () => {
    const content = "%PDF-1.4 made up";
    const sha = fake.keepPaper(BUSINESS, Buffer.from(content));
    const r = await get1(sha, owner);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe(content);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("content-disposition")).toBe(`attachment; filename="paper-${sha.slice(0, 8)}.pdf"`);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it("is never served as a web page, whatever it holds", async () => {
    const r = await get1(fake.keepPaper(BUSINESS, Buffer.from("<script>alert(1)</script>")), owner);
    expect(r.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(r.headers.get("content-disposition")).toContain("attachment");
  });
  it("isn't found for another company's paper, and a made-up mark is refused before MyCA is asked", async () => {
    const r = await get1(fake.keepPaper("44444444-4444-4444-8444-444444444444", Buffer.from("%PDF- theirs")), owner);
    expect(r.status).toBe(404);
    expect((await r.json()).error).toContain("isn't in these books");
    fake.calls.length = 0;
    expect((await get1("../../me", owner)).status).toBe(400);
    expect(fake.calls).toEqual([]);
  });
});

describe("how much one person may ask for", () => {
  const read = (p: Person) => needsRoute(p.req(`http://localhost/api/startups/${acme.slug}/books/needs-you`, { headers: { "x-forwarded-for": "10.7.7.7" } }), { params: Promise.resolve({ slug: acme.slug }) });

  it("counts by person, so two people in one office don't stop each other", async () => {
    resetRateLimits();
    const statuses = [];
    for (let i = 0; i < 120; i++) statuses.push((await read(owner)).status);
    expect(new Set(statuses)).toEqual(new Set([200]));
    const over = await read(owner);
    expect(over.status).toBe(429);
    expect(Number(over.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await read(second)).status).toBe(200);
    resetRateLimits();
  });

  it("still refuses a request from another site", async () => {
    const res = await previewRoute(
      owner.req(`http://localhost/api/startups/${acme.slug}/books/preview`, { method: "POST", headers: { "content-type": "application/json", "sec-fetch-site": "cross-site" }, body: JSON.stringify(change) }),
      { params: Promise.resolve({ slug: acme.slug }) },
    );
    expect(res.status).toBe(403);
    expect(fake.calls).toEqual([]);
  });
});

describe("MyCA sessions", () => {
  it("opens one session for several calls, and never shares it between people", async () => {
    fake.answers.set("list_invoices", []);
    for (let i = 0; i < 3; i++) expect(await askBooks(whoIs(owner), "sales", "list_invoices")).toEqual({ ok: true, data: [] });
    expect(fake.passes).toHaveLength(1);
    await askBooks(whoIs(second), "sales", "list_invoices");
    expect(fake.passes.map((p) => p.sub)).toEqual([owner.id, second.id]);
  });

  it("opens a new one when MyCA has ended it, once", async () => {
    await askBooks(whoIs(owner), "sales", "list_invoices");
    fake.tokens.clear();
    expect((await askBooks(whoIs(owner), "sales", "list_invoices")).ok).toBe(true);
    expect(fake.passes).toHaveLength(2);
  });

  it("drops a held session when the person's access ends", async () => {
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
    fake.refuseBusiness = { status: 409, code: "PERIOD_CLOSED", hint: "Vega Traders is in a closed month." };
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
    for (const text of [lines.join("\n"), saved]) expect(text).not.toMatch(/fake-token|confirm [0-9a-f]{12}|Vega Traders|₹531/);
  });
});
