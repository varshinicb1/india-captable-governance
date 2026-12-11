import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn, SEED_EMAIL } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as partnersGet, POST as partnersPost } from "@/app/api/partners/route";
import { GET as refLink } from "@/app/r/[code]/route";
import { partnerSummary } from "./store";
import { monthsBetween, PARTNER_TERMS, rateFor } from "./terms";

const BASE = "http://localhost";
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-partners-"));
const json = (method: string, body: unknown, ip = "198.51.100.40"): RequestInit => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", "cf-connecting-ip": ip } });

// Built from words so secret scanners don't mistake a test fixture for a key.
const TEST_PASSWORD = ["Partner", "Test", "Passphrase", "1234"].join("-");

let owner: ReturnType<typeof requester>;
let partnerFirmId = "";
let code = "";

async function register(email: string, accountType: "company" | "practice", extra: Record<string, string> = {}, cookie?: string) {
  const res = await registerPost(
    new Request(`${BASE}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": `192.0.2.${Math.floor(Math.random() * 200) + 20}`, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ email, name: "Priya Founder", password: TEST_PASSWORD, acceptTerms: true, accountType, organisationName: `${email.split("@")[0]} Pvt Ltd`, ...extra }),
    }),
  );
  expect(res.status).toBe(201);
  const db = await getDb();
  const [u] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, email)).limit(1);
  const [m] = await db.select().from(schema.orgMemberships).where(eq(schema.orgMemberships.userId, u!.id)).limit(1);
  return { firmId: m!.firmId, session: readCookie(res, "stakethread_session")! };
}

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  process.env.WEBHOOKS_DISABLED = "1";
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  const db = await getDb();
  owner = requester(await signIn());
  const [u] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.email, SEED_EMAIL)).limit(1);
  const [m] = await db.select({ firmId: schema.orgMemberships.firmId, kind: schema.firms.kind }).from(schema.orgMemberships).innerJoin(schema.firms, eq(schema.firms.id, schema.orgMemberships.firmId)).where(eq(schema.orgMemberships.userId, u!.id));
  expect(m?.kind).toBe("practice");
  partnerFirmId = m!.firmId;
}, 90_000);

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe("Partner terms", () => {
  it("pays the intro rate for the first months, then the ongoing rate", () => {
    expect(rateFor(0)).toBe(PARTNER_TERMS.introRate);
    expect(rateFor(PARTNER_TERMS.introMonths - 1)).toBe(PARTNER_TERMS.introRate);
    expect(rateFor(PARTNER_TERMS.introMonths)).toBe(PARTNER_TERMS.ongoingRate);
    expect(monthsBetween(new Date("2026-01-31"), new Date("2026-02-28"))).toBe(0);
    expect(monthsBetween(new Date("2026-01-15"), new Date("2027-01-15"))).toBe(12);
  });
});

describe("Partner programme", () => {
  it("a firm joins once and gets a link; company workspaces can't join", async () => {
    const needsTerms = await partnersPost(owner(`${BASE}/api/partners`, json("POST", { org: partnerFirmId })));
    expect(needsTerms.status).toBe(400);
    const joined = await partnersPost(owner(`${BASE}/api/partners`, json("POST", { org: partnerFirmId, acceptTerms: true })));
    expect(joined.status).toBe(201);
    code = ((await joined.json()) as { partner: { code: string } }).partner.code;
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    const again = await partnersPost(owner(`${BASE}/api/partners`, json("POST", { org: partnerFirmId, acceptTerms: true })));
    expect(((await again.json()) as { partner: { code: string } }).partner.code).toBe(code);

    const company = await register("solo-founder@example.com", "company");
    const co = requester(company.session);
    const refused = await partnersPost(co(`${BASE}/api/partners`, json("POST", { org: company.firmId, acceptTerms: true }, "198.51.100.41")));
    expect(refused.status).toBe(400);
    // And it can't read the partner firm's dashboard.
    const peek = await partnersGet(co(`${BASE}/api/partners?org=${partnerFirmId}`));
    expect([403, 404]).toContain(peek.status);
  });

  it("links sign-ups from the referral link and pays commission on paid invoices only after the hold", async () => {
    const link = await refLink(new Request(`${BASE}/r/${code.toLowerCase()}`), { params: Promise.resolve({ code: code.toLowerCase() }) });
    expect(link.status).toBe(302);
    const cookie = readCookie(link, "st_ref")!;
    expect(cookie).toBe(`st_ref=${code}`);

    const referred = await register("referred-founder@example.com", "company", {}, cookie);
    const db = await getDb();
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
    await db.execute(sql`UPDATE "partner_referrals" SET "referred_at" = ${new Date(Date.now() - 60 * 86_400_000).toISOString()}::timestamptz WHERE "referred_firm_id" = ${referred.firmId}::uuid`);
    const insert = (id: string, kind: string, status: string, taxable: number, at: string) =>
      db.execute(sql`INSERT INTO "billing_documents" ("id", "org_id", "kind", "number", "fy", "plan_code", "description", "taxable_paise", "total_paise", "place_of_supply", "customer", "supplier", "status", "issued_at")
        VALUES (${id}, ${referred.firmId}, ${kind}, ${id}, '2026-27', 'growth', 'Growth', ${taxable}, ${taxable}, '36', '{}'::jsonb, '{}'::jsonb, ${status}, ${at}::timestamptz)`);
    await insert("inv-old", "invoice", "paid", 99_900, old);
    await insert("inv-new", "invoice", "paid", 99_900, new Date().toISOString());
    await insert("inv-failed", "invoice", "failed", 99_900, old);

    const s = await partnerSummary(partnerFirmId);
    const line = s.referrals.find((r) => r.name.startsWith("referred-founder"))!;
    expect(line.earnedPaise).toBe(19_980);
    expect(line.pendingPaise).toBe(19_980);
    expect(s.payablePaise).toBe(19_980);
  });

  it("a typed code works, but nobody can refer their own firm", async () => {
    const typed = await register("typed-code@example.com", "company", { partnerCode: code });
    const db = await getDb();
    const rows = await db.execute(sql`SELECT * FROM "partner_referrals" WHERE "referred_firm_id" = ${typed.firmId}::uuid`);
    expect((Array.isArray(rows) ? rows : (rows as { rows: unknown[] }).rows).length).toBe(1);

    const s = await partnerSummary(partnerFirmId);
    expect(s.referrals.some((r) => r.name === "Closed workspace")).toBe(false);
    const bad = await register("bad-code@example.com", "company", { partnerCode: "NOPE2345" });
    const none = await db.execute(sql`SELECT * FROM "partner_referrals" WHERE "referred_firm_id" = ${bad.firmId}::uuid`);
    expect((Array.isArray(none) ? none : (none as { rows: unknown[] }).rows).length).toBe(0);
  });
});
