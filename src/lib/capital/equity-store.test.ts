import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { DELETE, GET, POST } from "@/app/api/startups/[slug]/equity/route";
import { buildRegisters } from "@/lib/registers/registers";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-equity-"));
const SLUG = "kaveri-agritech";
const URL_ = `http://localhost/api/startups/${SLUG}/equity`;
const params = { params: Promise.resolve({ slug: SLUG }) };
let owner: ReturnType<typeof requester>;
let outsider: ReturnType<typeof requester>;

const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const scenario = { preMoneyCr: 40, investmentCr: 10, targetPoolPct: 10, poolTiming: "pre_money", convertNotes: true, investorName: "Lead", seriesLabel: "Series A" };

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
  owner = requester(await signIn());
  const reg = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.91" },
      body: JSON.stringify({ email: "outsider@equity-test.example", name: "Omar Outsider", password: "Str0ngPassphrase!", acceptTerms: true, organisationName: "Other Firm" }),
    }),
  );
  expect(reg.status).toBe(201);
  outsider = requester(readCookie(reg, "stakethread_session")!);
}, 60_000);

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

async function kaveri() {
  const db = await getDb();
  const [s] = await db.select().from(schema.startups).where(eq(schema.startups.slug, SLUG));
  return { db, s: s! };
}

describe("equity route", () => {
  it("saves, lists and deletes round scenarios, and keeps them inside the organisation", async () => {
    const res = await POST(owner(URL_, json({ action: "save_scenario", name: "Term sheet A", inputs: scenario })), params);
    expect(res.status).toBe(201);
    const { scenario: saved } = (await res.json()) as { scenario: { id: string } };
    expect(saved.id).toMatch(/^scn_[0-9a-f]{12}$/);

    const list = (await (await GET(owner(URL_), params)).json()) as { scenarios: { id: string; name: string }[] };
    expect(list.scenarios.map((s) => s.name)).toContain("Term sheet A");

    // Another organisation can neither read, write nor delete it.
    expect((await GET(outsider(URL_), params)).status).toBeGreaterThanOrEqual(400);
    expect((await POST(outsider(URL_, json({ action: "save_scenario", name: "x", inputs: scenario })), params)).status).toBeGreaterThanOrEqual(400);
    const del = await DELETE(outsider(`${URL_}?id=${saved.id}`, { method: "DELETE" }), params);
    expect(del.status).toBeGreaterThanOrEqual(400);
    expect(await del.text()).not.toMatch(/Term sheet A/);

    expect((await DELETE(owner(`${URL_}?id=${saved.id}`, { method: "DELETE" }), params)).status).toBe(200);
    expect((await DELETE(owner(`${URL_}?id=${saved.id}`, { method: "DELETE" }), params)).status).toBe(404);
  });

  it("rejects bad input", async () => {
    expect((await POST(owner(URL_, json({ action: "nope" })), params)).status).toBe(400);
    expect((await POST(owner(URL_, json({ action: "save_scenario", name: "", inputs: scenario })), params)).status).toBe(400);
    expect((await DELETE(owner(`${URL_}?id=../../x`, { method: "DELETE" }), params)).status).toBe(400);
  });

  it("applies a good leaver: unvested options lapse to the pool and the ledger and SH-6 agree", async () => {
    const { db, s } = await kaveri();
    const grants = await db.select().from(schema.instruments).where(and(eq(schema.instruments.startupId, s.id), eq(schema.instruments.kind, "esop_grant")));
    const grant = grants[0]!;
    const poolsBefore = await db.select().from(schema.instruments).where(and(eq(schema.instruments.startupId, s.id), eq(schema.instruments.kind, "esop_pool")));
    const poolBefore = poolsBefore.reduce((a, p) => a + p.shares, 0);
    const vested = Math.floor(grant.shares / 4);

    // An outsider cannot touch the grant.
    const bad = await POST(outsider(URL_, json({ action: "leaver", instrumentId: grant.id, type: "good", leavingDate: "2026-11-30", vestedAtLeaving: vested })), params);
    expect(bad.status).toBeGreaterThanOrEqual(400);

    const res = await POST(owner(URL_, json({ action: "leaver", instrumentId: grant.id, type: "good", leavingDate: "2026-11-30", vestedAtLeaving: vested, exerciseWindowMonths: 3 })), params);
    expect(res.status).toBe(200);
    const { result } = (await res.json()) as { result: { lapsed: number; remaining: number; exerciseBy: string } };
    expect(result.lapsed).toBe(grant.shares - vested);
    expect(result.remaining).toBe(vested);
    expect(result.exerciseBy).toBe("2027-02-28");

    const [after] = await db.select().from(schema.instruments).where(eq(schema.instruments.id, grant.id));
    expect(after!.shares).toBe(vested);
    const poolsAfter = await db.select().from(schema.instruments).where(and(eq(schema.instruments.startupId, s.id), eq(schema.instruments.kind, "esop_pool")));
    expect(poolsAfter.reduce((a, p) => a + p.shares, 0)).toBe(poolBefore + result.lapsed);

    // Registers: no drift between ledger and cap table, and the lapse shows in the ESOP register.
    const instruments = await db.select().from(schema.instruments).where(eq(schema.instruments.startupId, s.id));
    const events = await db.select().from(schema.securitiesEvents).where(eq(schema.securitiesEvents.startupId, s.id));
    const regs = buildRegisters({ company: s, instruments, events, stakeholders: [] } as never);
    const sh6 = regs.esop.grants.find((g: { grantee: string }) => g.grantee === grant.holder)!;
    expect(sh6.lapsed).toBe(result.lapsed);
    expect(sh6.granted).toBe(grant.shares);
    expect(regs.reconciliation).toHaveLength(0);
  });

  it("saves share class terms per series and validates paid ≤ called ≤ issue price", async () => {
    const terms = { series: "Equity", votesPerShare: 1, issuePriceInr: 10, calledUpInr: 10, paidUpInr: 5, sweat: false };
    expect((await POST(owner(URL_, json({ action: "class_terms", terms })), params)).status).toBe(200);
    expect((await POST(owner(URL_, json({ action: "class_terms", terms: { ...terms, paidUpInr: 12 } })), params)).status).toBe(400);
    expect((await POST(outsider(URL_, json({ action: "class_terms", terms })), params)).status).toBeGreaterThanOrEqual(400);
    // Saving again replaces the series' terms rather than duplicating them.
    expect((await POST(owner(URL_, json({ action: "class_terms", terms: { ...terms, paidUpInr: 10 } })), params)).status).toBe(200);
    const j = (await (await GET(owner(URL_), params)).json()) as { classTerms: { series: string; paidUpInr: number }[]; scenarios: unknown[] };
    expect(j.classTerms).toEqual([expect.objectContaining({ series: "Equity", paidUpInr: 10 })]);
    expect(j.scenarios.every((s) => (s as { kind: string }).kind === "round")).toBe(true);
  });

  it("tops up the pool to a target and refuses when it already meets it", async () => {
    const res = await POST(owner(URL_, json({ action: "pool_topup", targetPct: 20 })), params);
    expect(res.status).toBe(200);
    const { result } = (await res.json()) as { result: { added: number } };
    expect(result.added).toBeGreaterThan(0);
    expect((await POST(owner(URL_, json({ action: "pool_topup", targetPct: 20 })), params)).status).toBe(400);
    expect((await POST(outsider(URL_, json({ action: "pool_topup", targetPct: 30 })), params)).status).toBeGreaterThanOrEqual(400);
  });
});
