import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { MemoryStore, setObjectStoreForTests } from "@/lib/files/storage";
import { uploadFile } from "@/lib/files/vault";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { GET as startupGet } from "@/app/api/startups/[slug]/route";
import { POST as createInstrument } from "@/app/api/startups/[slug]/instruments/route";
import { PUT as stakeholderPut } from "@/app/api/startups/[slug]/stakeholders/route";
import { GET as filesList } from "@/app/api/startups/[slug]/files/route";
import { POST as invitePost } from "@/app/api/org/invitations/route";
import { GET as portfolioGet } from "@/app/api/investor/route";
import { GET as companyGet, POST as companyPost } from "@/app/api/investor/[slug]/route";
import { GET as capGet } from "@/app/api/investor/[slug]/captable/route";
import { GET as fileGet } from "@/app/api/investor/[slug]/files/[fileId]/route";
import { GET as adminGet, POST as adminPost } from "@/app/api/investor-access/[slug]/route";
import { claimAutomaticAccess, getInvestorLink, ownCertificates, viewCapTableByLink } from "./access";

/**
 * Investor view isolation: an investor sees only companies they hold in, only their own holding and certificates,
 * a names-and-holdings cap table only when the company allows it, and never PAN, address or email of anyone.
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-investor-test-"));
const SLUG = "kaveri-agritech";
const OTHER = "nilgiri-health-labs";
const json = { "content-type": "application/json" };
const PAN = "ABCPE1234F";
const ADDRESS = "14 Residency Road, Bengaluru 560025";
const SECRET_EMAIL = "meera.private@example.com";

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.CLAMAV_HOST;
  delete (globalThis as { __db?: unknown }).__db;
  setObjectStoreForTests(new MemoryStore());
  await getDb();
}, 60_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const p = (slug: string) => ({ params: Promise.resolve({ slug }) });

async function captureEmailLink(run: () => Promise<unknown>): Promise<string> {
  const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    await run();
    const match = spy.mock.calls.map((c) => String(c[0])).join("\n").match(/https?:\/\/\S+/g);
    if (!match) throw new Error("No link was emailed");
    return match[match.length - 1]!;
  } finally {
    spy.mockRestore();
  }
}

const ip = () => `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

async function register(body: Record<string, unknown>) {
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "x-forwarded-for": ip() },
      body: JSON.stringify({ password: "Str0ngPassphrase!", acceptTerms: true, ...body }),
    }),
  );
  expect(res.status, await res.clone().text()).toBe(201);
  return requester(readCookie(res, "stakethread_session")!);
}

async function inviteInvestor(owner: ReturnType<typeof requester>, startupId: string, email: string, name: string, holderName: string) {
  const link = await captureEmailLink(async () => {
    const r = await invitePost(
      owner("http://localhost/api/org/invitations", { method: "POST", headers: json, body: JSON.stringify({ email, role: "investor", startupId, holderName }) }),
    );
    expect(r.status, await r.clone().text()).toBe(201);
  });
  return register({ email, name, inviteToken: new URL(link).searchParams.get("token") });
}

async function addInstrument(owner: ReturnType<typeof requester>, slug: string, body: Record<string, unknown>) {
  const r = await createInstrument(
    owner(`http://localhost/api/startups/${slug}/instruments`, { method: "POST", headers: json, body: JSON.stringify({ issueDate: "2025-04-01", ...body }) }),
    p(slug),
  );
  expect(r.status, await r.clone().text()).toBe(201);
}

const admin = (owner: ReturnType<typeof requester>, body: Record<string, unknown>) =>
  adminPost(owner(`http://localhost/api/investor-access/${SLUG}`, { method: "POST", headers: json, body: JSON.stringify(body) }), p(SLUG));

describe("Investor view", () => {
  let owner: ReturnType<typeof requester>;
  let meera: ReturnType<typeof requester>;
  let debby: ReturnType<typeof requester>;
  let startupId = "";

  it("sets up a company with an equity holder and a debenture holder", async () => {
    owner = requester(await signIn());
    startupId = ((await (await startupGet(owner(`http://localhost/api/startups/${SLUG}`), p(SLUG))).json()) as { startup: { id: string } }).startup.id;
    await addInstrument(owner, SLUG, { holder: "Meera Angel Fund", holderType: "investor", kind: "equity", series: "Seed", shares: 25000, investedInr: 2500000 });
    await addInstrument(owner, SLUG, { holder: "Debby Bonds LLP", holderType: "investor", kind: "ccd", series: "2025 CCD", shares: 0, investedInr: 1000000, interestPct: 9 });
    await addInstrument(owner, SLUG, { holder: "Rahul Engineer", holderType: "employee", kind: "esop_grant", series: "ESOP 2025", shares: 4000, strikeInr: 10 });
    const sh = await stakeholderPut(
      owner(`http://localhost/api/startups/${SLUG}/stakeholders`, {
        method: "PUT",
        headers: json,
        body: JSON.stringify({ name: "Meera Angel Fund", pan: PAN, address: ADDRESS, email: SECRET_EMAIL, folio: "F-0042" }),
      }),
      p(SLUG),
    );
    expect(sh.status, await sh.clone().text()).toBeLessThan(300);
    meera = await inviteInvestor(owner, startupId, "meera@angel.example", "Meera Shah", "Meera Angel Fund");
    debby = await inviteInvestor(owner, startupId, "debby@bonds.example", "Debby Fernandes", "Debby Bonds LLP");
  }, 60_000);

  it("lists only the companies the investor holds in and 404s every other company", async () => {
    const list = (await (await portfolioGet(meera("http://localhost/api/investor"))).json()) as { companies: Array<{ slug: string; categories: string[] }> };
    expect(list.companies.map((c) => c.slug)).toEqual([SLUG]);
    expect(list.companies[0]!.categories).toEqual(["equity"]);
    expect((await companyGet(meera(`http://localhost/api/investor/${OTHER}`), p(OTHER))).status).toBe(404);
    expect((await capGet(meera(`http://localhost/api/investor/${OTHER}/captable`), p(OTHER))).status).toBe(404);
    // A company insider is not an investor: the investor view is only for investor memberships.
    expect((await companyGet(owner(`http://localhost/api/investor/${SLUG}`), p(SLUG))).status).toBe(404);
  });

  it("keeps investors out of the company workspace, its full cap table, its vault and the admin page", async () => {
    // The company endpoint answers investors with their own holding only (holdings:read_own), never the register.
    const own = await (await startupGet(meera(`http://localhost/api/startups/${SLUG}`), p(SLUG))).text();
    for (const leak of [PAN, ADDRESS, SECRET_EMAIL, "Debby Bonds", "Rahul Engineer"]) expect(own).not.toContain(leak);
    expect([403, 404]).toContain((await filesList(meera(`http://localhost/api/startups/${SLUG}/files`), p(SLUG))).status);
    expect([403, 404]).toContain((await adminGet(meera(`http://localhost/api/investor-access/${SLUG}`), p(SLUG))).status);
    const r = await adminPost(
      meera(`http://localhost/api/investor-access/${SLUG}`, { method: "POST", headers: json, body: JSON.stringify({ action: "set_rule", category: "equity", mode: "auto" }) }),
      p(SLUG),
    );
    expect([403, 404]).toContain(r.status);
  });

  it("shows the investor only their own holding and certificate, with no one's PAN or address", async () => {
    const res = await companyGet(meera(`http://localhost/api/investor/${SLUG}`), p(SLUG));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(PAN);
    expect(text).not.toContain(ADDRESS);
    expect(text).not.toContain(SECRET_EMAIL);
    expect(text).not.toContain("Debby Bonds");
    expect(text).not.toContain("Rahul Engineer");
    const body = JSON.parse(text) as { company: { holder: string; certificates: Array<{ folio: string | null }>; holdings: { equity: { totals: { sharesHeld: number } } } } };
    expect(body.company.holder).toBe("Meera Angel Fund");
    expect(body.company.holdings.equity.totals.sharesHeld).toBe(25000);

    const link = (await getInvestorLink((await userId("meera@angel.example"))!, SLUG))!;
    const mine = await ownCertificates(link.startup, link.holder);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((c) => c.quantity > 0)).toBe(true);
    const all = await ownCertificates(link.startup, "Debby Bonds LLP");
    expect(all).toEqual([]); // debentures get no share certificate until they convert
  });

  it("makes the investor ask first, then shows names and holdings only, logs every view and tells the company", async () => {
    const before = await capGet(meera(`http://localhost/api/investor/${SLUG}/captable`), p(SLUG));
    expect(before.status).toBe(403);

    const asked = await companyPost(meera(`http://localhost/api/investor/${SLUG}`, { method: "POST", headers: json, body: JSON.stringify({ action: "request_access" }) }), p(SLUG));
    expect(asked.status, await asked.clone().text()).toBe(201);
    const again = await companyPost(meera(`http://localhost/api/investor/${SLUG}`, { method: "POST", headers: json, body: JSON.stringify({ action: "request_access" }) }), p(SLUG));
    expect(again.status).toBe(409);

    const state = (await (await adminGet(owner(`http://localhost/api/investor-access/${SLUG}`), p(SLUG))).json()) as { requests: Array<{ id: string; status: string; holder: string }> };
    const req = state.requests.find((r) => r.holder === "Meera Angel Fund" && r.status === "pending")!;
    expect(req).toBeTruthy();
    // Debby can't approve Meera's request, and Debby still can't see the table.
    expect((await adminPost(debby(`http://localhost/api/investor-access/${SLUG}`, { method: "POST", headers: json, body: JSON.stringify({ action: "decide", requestId: req.id, decision: "approved" }) }), p(SLUG))).status).not.toBe(200);
    expect((await admin(owner, { action: "decide", requestId: req.id, decision: "approved" })).status).toBe(200);

    const seen = await capGet(meera(`http://localhost/api/investor/${SLUG}/captable`, { headers: { "cf-connecting-ip": "203.0.113.7" } }), p(SLUG));
    expect(seen.status).toBe(200);
    const text = await seen.text();
    expect(text).not.toContain(PAN);
    expect(text).not.toContain(ADDRESS);
    expect(text).not.toContain(SECRET_EMAIL);
    expect(text).not.toContain("F-0042");
    expect(text).not.toContain("Rahul Engineer"); // employee grants are one pooled line
    expect(text).not.toContain("2500000"); // no price paid for shares
    const cap = JSON.parse(text) as { capTable: { rows: Array<Record<string, unknown>>; optionPoolShares: number } };
    expect(cap.capTable.rows.some((r) => r.holder === "Meera Angel Fund")).toBe(true);
    expect(cap.capTable.optionPoolShares).toBeGreaterThan(0);
    for (const r of cap.capTable.rows) expect(Object.keys(r).sort()).toEqual(["fdPct", "holder", "holding", "principalInr", "shares"]);

    const db = await getDb();
    const logs = await db
      .select()
      .from(schema.auditLogs)
      .where(and(eq(schema.auditLogs.startupId, startupId), eq(schema.auditLogs.action, "investor.captable_viewed")));
    expect(logs.length).toBe(1);
    const trail = (logs[0]!.metadata as { trail: { network: { ip: string }; actor: { email: string; role: string }; category: string } }).trail;
    expect(trail.network.ip).toBe("203.0.113.7");
    expect(trail.actor.email).toBe("meera@angel.example");
    expect(trail.actor.role).toBe("investor");
    expect(trail.category).toBe("view");
    const notes = (await db.execute(sql`SELECT "kind" FROM "user_notifications" WHERE "kind" = 'investor_captable_view'`)) as unknown;
    const rows = Array.isArray(notes) ? notes : (notes as { rows: unknown[] }).rows;
    expect(rows.length).toBeGreaterThan(0);

    // Withdrawn access closes it again.
    expect((await admin(owner, { action: "decide", requestId: req.id, decision: "revoked" })).status).toBe(200);
    expect((await capGet(meera(`http://localhost/api/investor/${SLUG}/captable`), p(SLUG))).status).toBe(403);
  });

  it("applies the company's per-category rules, so groups can be mixed", async () => {
    expect((await admin(owner, { action: "set_rule", category: "debenture", mode: "auto" })).status).toBe(200);
    expect((await admin(owner, { action: "set_rule", category: "equity", mode: "off" })).status).toBe(200);
    expect((await capGet(debby(`http://localhost/api/investor/${SLUG}/captable`), p(SLUG))).status).toBe(200);
    expect((await capGet(meera(`http://localhost/api/investor/${SLUG}/captable`), p(SLUG))).status).toBe(403);
    const off = await companyPost(meera(`http://localhost/api/investor/${SLUG}`, { method: "POST", headers: json, body: JSON.stringify({ action: "request_access" }) }), p(SLUG));
    expect(off.status).toBe(403);
  });

  it("serves only files the company shared, and only that company's", async () => {
    const startup = { id: startupId, slug: SLUG, name: "Kaveri" };
    const by = { userId: null, actor: "test" };
    const mis = await uploadFile({ startup, filename: "mis-march.pdf", bytes: new Uint8Array(Buffer.from("%PDF-1.4 mis")), category: "other", by });
    const hr = await uploadFile({ startup, filename: "salaries.pdf", bytes: new Uint8Array(Buffer.from("%PDF-1.4 hr")), category: "other", by });
    const misId = (mis as { file: { id: string } }).file.id;
    const hrId = (hr as { file: { id: string } }).file.id;
    expect((await admin(owner, { action: "share_file", fileId: misId, kind: "mis" })).status).toBe(200);
    const fp = (slug: string, fileId: string) => ({ params: Promise.resolve({ slug, fileId }) });
    expect((await fileGet(meera(`http://localhost/api/investor/${SLUG}/files/${misId}`), fp(SLUG, misId))).status).toBe(200);
    expect((await fileGet(meera(`http://localhost/api/investor/${SLUG}/files/${hrId}`), fp(SLUG, hrId))).status).toBe(404);
    expect((await fileGet(meera(`http://localhost/api/investor/${OTHER}/files/${misId}`), fp(OTHER, misId))).status).toBe(404);
    const view = (await (await companyGet(meera(`http://localhost/api/investor/${SLUG}`), p(SLUG))).json()) as { company: { files: Array<{ id: string }> } };
    expect(view.company.files.map((f) => f.id)).toEqual([misId]);
    expect((await admin(owner, { action: "unshare_file", fileId: misId })).status).toBe(200);
    expect((await fileGet(meera(`http://localhost/api/investor/${SLUG}/files/${misId}`), fp(SLUG, misId))).status).toBe(404);
  });

  it("share links show the table to anyone with the link, log each view, and stop when switched off", async () => {
    const made = await admin(owner, { action: "create_link", label: "Series A leads", days: 7 });
    expect(made.status, await made.clone().text()).toBe(201);
    const { url, link } = (await made.json()) as { url: string; link: { id: string } };
    const token = url.split("/captable/")[1]!;
    const view = await viewCapTableByLink(token, new Headers({ "cf-connecting-ip": "198.51.100.4" }));
    expect(view.ok).toBe(true);
    if (view.ok) expect(JSON.stringify(view.table)).not.toContain(PAN);
    expect((await viewCapTableByLink("x".repeat(32), new Headers())).ok).toBe(false);
    const db = await getDb();
    // The view is on the shared audit trail, filed under this company, with where it came from.
    const [logged] = await db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, "investor.captable_viewed_by_link"))
      .limit(1);
    const trail = (logged?.metadata as { trail?: { network: { ip: string }; account: { startupId: string; via: string } } } | null)?.trail;
    expect(trail?.network.ip).toBe("198.51.100.4");
    expect(trail?.account.via).toBe("guest");
    expect(logged?.startupId).toBeTruthy();
    const stored = (await db.execute(sql`SELECT "token_hash" FROM "inv_links"`)) as unknown;
    const rows = (Array.isArray(stored) ? stored : (stored as { rows: Array<{ token_hash: string }> }).rows) as Array<{ token_hash: string }>;
    expect(rows.every((r) => r.token_hash !== token)).toBe(true); // only the hash is stored
    expect((await admin(owner, { action: "revoke_link", id: link.id })).status).toBe(200);
    expect((await viewCapTableByLink(token, new Headers())).ok).toBe(false);
  });

  it("lets an investor sign up free, with no workspace, and links them automatically by verified email", async () => {
    const solo = await register({ email: "angel.two@example.com", name: "Angel Two", accountType: "investor" });
    const me = (await (await meGet(solo("http://localhost/api/auth/me"))).json()) as { organisations: unknown[]; companies: unknown[] };
    expect(me.organisations).toEqual([]);
    expect(me.companies).toEqual([]);
    expect(((await (await portfolioGet(solo("http://localhost/api/investor"))).json()) as { companies: unknown[] }).companies).toEqual([]);

    await addInstrument(owner, SLUG, { holder: "Angel Two Capital", holderType: "investor", kind: "equity", series: "Seed", shares: 1000, investedInr: 100000 });
    await stakeholderPut(
      owner(`http://localhost/api/startups/${SLUG}/stakeholders`, { method: "PUT", headers: json, body: JSON.stringify({ name: "Angel Two Capital", email: "angel.two@example.com" }) }),
      p(SLUG),
    );
    const db = await getDb();
    const uid = (await userId("angel.two@example.com"))!;
    // Not verified yet: nothing happens.
    const [u0] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, uid));
    expect(await claimAutomaticAccess(u0!)).toBe(0);
    await db.update(schema.workspaceUsers).set({ emailVerifiedAt: new Date() }).where(eq(schema.workspaceUsers.id, uid));
    const list = (await (await portfolioGet(solo("http://localhost/api/investor"))).json()) as { companies: Array<{ slug: string; holder: string }> };
    expect(list.companies).toEqual([expect.objectContaining({ slug: SLUG, holder: "Angel Two Capital" })]);

    // Removed by the company: it is never re-created.
    await db.delete(schema.companyMemberships).where(and(eq(schema.companyMemberships.userId, uid), eq(schema.companyMemberships.startupId, startupId)));
    const [u1] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, uid));
    expect(await claimAutomaticAccess(u1!)).toBe(0);
  }, 60_000);
});

async function userId(email: string): Promise<string | undefined> {
  const db = await getDb();
  const [u] = await db.select({ id: schema.workspaceUsers.id }).from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, email));
  return u?.id;
}
