import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as redeemPost } from "@/app/api/billing/access-code/route";
import {
  createAccessCode,
  generateAccessCode,
  hashAccessCode,
  listAccessCodes,
  normalizeAccessCode,
  redeemAccessCode,
  revokeAccessCode,
} from "./access-codes";
import { getEntitlements } from "./entitlements";
import { rowsOf } from "./store";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-access-codes-test-"));

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.BILLING_COMP_EMAILS;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const json = { "content-type": "application/json" };
const PASSWORD = "Str0ngPassphrase!";
let ipSeq = 0;
const nextIp = () => `10.44.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;

async function register(email: string, org: string, accessCode?: string, ip = nextIp()) {
  return registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "x-forwarded-for": ip },
      body: JSON.stringify({ email, name: "Test Person", password: PASSWORD, acceptTerms: true, organisationName: org, accountType: "company", accessCode }),
    }),
  );
}

/** The organisation of whoever signed in most recently (each test signs up just before asking). */
async function orgOf(): Promise<string> {
  const db = await getDb();
  const rows = rowsOf<{ firm_id: string }>(
    await db.execute(sql`SELECT m."firm_id" FROM "org_memberships" m JOIN "user_sessions" s ON s."user_id" = m."user_id" ORDER BY s."created_at" DESC LIMIT 1`),
  );
  return rows[0]!.firm_id;
}

describe("access code format", () => {
  it("generates readable, unambiguous codes that normalise however they are typed", () => {
    const code = generateAccessCode();
    expect(code).toMatch(/^ST-[A-Z2-9]{5}-[A-Z2-9]{5}-[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(code).not.toMatch(/[01OILU]/);
    const n = normalizeAccessCode(code)!;
    expect(normalizeAccessCode(code.toLowerCase())).toBe(n);
    expect(normalizeAccessCode(code.replace(/-/g, " "))).toBe(n);
    expect(normalizeAccessCode(code.slice(3))).toBe(n); // without "ST-"
    expect(normalizeAccessCode("ST-0000")).toBeNull();
    expect(hashAccessCode(n)).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(Array.from({ length: 200 }, generateAccessCode)).size).toBe(200);
  });
});

const ORG = Object.fromEntries("abcdef".split("").map((k) => [k, crypto.randomUUID()])) as Record<"a" | "b" | "c" | "d" | "e" | "f", string>;

describe("access codes", () => {
  it("stores only a hash of the code", async () => {
    const db = await getDb();
    const { code } = await createAccessCode(db, { label: "hash check" });
    const dump = JSON.stringify(await db.execute(sql`SELECT * FROM "access_codes"`));
    expect(dump).not.toContain(code);
    expect(dump).not.toContain(normalizeAccessCode(code)!);
    expect(JSON.stringify(await listAccessCodes(db))).not.toContain("code_hash");
  });

  it("gives full access at sign-up with a valid code, and the trial without one", async () => {
    const db = await getDb();
    const { code } = await createAccessCode(db, { label: "signup" });
    const withCode = await register("with.code@outside.example", "Coded Labs", code.toLowerCase());
    expect(withCode.status).toBe(201);
    expect((await withCode.json()).accessCodeApplied).toBe(true);
    const codedOrg = await orgOf();
    const ent = await getEntitlements(codedOrg);
    expect(ent).toMatchObject({ source: "comp", plan: "practice_scale", readOnly: false });

    const plain = await register("no.code@outside.example", "Plain Labs");
    expect(plain.status).toBe(201);
    expect((await plain.json()).accessCodeApplied).toBe(false);
    const plainOrg = await orgOf();
    expect(plainOrg).not.toBe(codedOrg);
    expect((await getEntitlements(plainOrg)).source).not.toBe("comp");
  });

  it("rejects a wrong code at sign-up without creating the account", async () => {
    const bad = await register("bad.code@outside.example", "Bad Labs", "ST-AAAAA-AAAAA-AAAAA-AAAAA");
    expect(bad.status).toBe(400);
    const again = await register("bad.code@outside.example", "Bad Labs");
    expect(again.status).toBe(201); // the email wasn't taken by the failed attempt
  });

  it("honours max uses, expiry and revoke", async () => {
    const db = await getDb();
    const once = await createAccessCode(db, { maxUses: 1 });
    expect((await redeemAccessCode(db, { code: once.code, orgId: ORG.a, userId: "u" })).ok).toBe(true);
    // Same org again: idempotent, no extra use.
    expect(await redeemAccessCode(db, { code: once.code, orgId: ORG.a, userId: "u" })).toMatchObject({ ok: true, alreadyRedeemed: true });
    expect((await redeemAccessCode(db, { code: once.code, orgId: ORG.b, userId: "u" })).ok).toBe(false);

    const expired = await createAccessCode(db, { expiresAt: new Date(Date.now() - 1000) });
    expect((await redeemAccessCode(db, { code: expired.code, orgId: ORG.c, userId: "u" })).ok).toBe(false);

    const revoked = await createAccessCode(db, {});
    expect((await redeemAccessCode(db, { code: revoked.code, orgId: ORG.d, userId: "u" })).ok).toBe(true);
    expect(await revokeAccessCode(db, revoked.row.id, { removeAccess: true })).toBe(true);
    expect((await redeemAccessCode(db, { code: revoked.code, orgId: ORG.e, userId: "u" })).ok).toBe(false);
    expect((await getEntitlements(ORG.d)).source).not.toBe("comp");

    const limited = await createAccessCode(db, { compDays: 30 });
    const r = await redeemAccessCode(db, { code: limited.code, orgId: ORG.f, userId: "u" });
    expect(r.ok && r.until && r.until.getTime() > Date.now()).toBeTruthy();
  });

  it("lets an owner redeem a code later from billing, and rate limits guessing", async () => {
    const db = await getDb();
    const res = await register("later@outside.example", "Later Labs");
    const as = requester(readCookie(res, "stakethread_session")!);
    const orgId = await orgOf();
    const ip = "10.99.1.1";
    const redeem = (code: string) =>
      redeemPost(as("http://localhost/api/billing/access-code", { method: "POST", headers: { ...json, "x-forwarded-for": ip }, body: JSON.stringify({ code }) }));

    const wrong = await redeem("ST-BBBBB-BBBBB-BBBBB-BBBBB");
    expect(wrong.status).toBe(400);
    const { code } = await createAccessCode(db, {});
    const ok = await redeem(code);
    expect(ok.status).toBe(200);
    expect((await getEntitlements(orgId)).source).toBe("comp");

    let last = 0;
    for (let i = 0; i < 10; i++) last = (await redeem("ST-CCCCC-CCCCC-CCCCC-CCCCC")).status;
    expect(last).toBe(429);
  });

  it("refuses signed-out redemption", async () => {
    const res = await redeemPost(new Request("http://localhost/api/billing/access-code", { method: "POST", headers: json, body: JSON.stringify({ code: "x" }) }));
    expect(res.status).toBe(401);
  });
});
