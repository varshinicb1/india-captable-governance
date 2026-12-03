import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { SESSION_COOKIE_NAME } from "@/lib/security/auth";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { PATCH as startupPatch, GET as startupGet } from "@/app/api/startups/[slug]/route";
import { POST as startupsPost } from "@/app/api/startups/route";

/**
 * Database side of the country engine: the expand migration (country/jurisdiction/currency + currency-neutral
 * amount columns kept in sync by trigger), sign-up with a country, and changing a company's country inside
 * its own organisation only.
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "country-db-"));
const params = (p: { slug: string }) => ({ params: Promise.resolve(p) });
const json = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.BILLING_COMP_EMAILS;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const rows = (r: unknown) => (Array.isArray(r) ? r : ((r as { rows?: unknown[] }).rows ?? [])) as Record<string, unknown>[];

describe("expand migration", () => {
  it("backfills every existing company as India with matching amounts", async () => {
    const db = await getDb();
    const bad = rows(
      await db.execute(sql`SELECT count(*)::int AS n FROM "startups" WHERE "country" <> 'IN' OR "jurisdiction" <> 'in' OR "currency" <> 'INR'
        OR "face_value" IS DISTINCT FROM "face_value_inr" OR "latest_valuation" IS DISTINCT FROM "latest_valuation_inr"`),
    );
    expect(Number(bad[0]!.n)).toBe(0);
    const inst = rows(
      await db.execute(sql`SELECT count(*)::int AS n FROM "instruments" WHERE "invested_amount" IS DISTINCT FROM "invested_inr"
        OR "strike_price" IS DISTINCT FROM "strike_inr" OR "cap_amount" IS DISTINCT FROM "cap_inr" OR "paid_to_date" IS DISTINCT FROM "paid_to_date_inr"`),
    );
    expect(Number(inst[0]!.n)).toBe(0);
    const ev = rows(await db.execute(sql`SELECT count(*)::int AS n FROM "securities_events" WHERE "amount" IS DISTINCT FROM "amount_inr"`));
    expect(Number(ev[0]!.n)).toBe(0);
  });

  it("keeps the new columns in step on insert and update (old code paths untouched)", async () => {
    const db = await getDb();
    const [s] = await db.select().from(schema.startups).limit(1);
    const [i] = await db
      .insert(schema.instruments)
      .values({ startupId: s!.id, holder: "Trigger Test", holderType: "investor", kind: "ccps", series: "T", investedInr: 1234.5, strikeInr: 7, capInr: 99, paidToDateInr: 3 })
      .returning();
    expect([i!.investedAmount, i!.strikePrice, i!.capAmount, i!.paidToDate]).toEqual([1234.5, 7, 99, 3]);
    const [u] = await db.update(schema.instruments).set({ investedInr: 5000 }).where(eq(schema.instruments.id, i!.id)).returning();
    expect(u!.investedAmount).toBe(5000);
    await db.delete(schema.instruments).where(eq(schema.instruments.id, i!.id));
  });
});

describe("country at sign-up and in settings", () => {
  it("creates a UK organisation whose new companies are in pounds with no Indian filings", async () => {
    const email = `uk-founder-${Date.now()}@example.com`;
    const res = await registerPost(
      new Request("http://localhost/api/auth/register", {
        ...json({ name: "Ada Lovelace", email, password: "Correct horse battery staple 42!", accountType: "company", organisationName: "Analytical Engines Ltd", country: "GB", acceptTerms: true }),
        headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9" },
      }),
    );
    expect(res.status).toBe(201);
    const cookie = readCookie(res, SESSION_COOKIE_NAME)!;
    const db = await getDb();
    const [firm] = await db.select().from(schema.firms).where(eq(schema.firms.name, "Analytical Engines Ltd")).limit(1);
    expect(firm!.country).toBe("GB");

    const add = await startupsPost(requester(cookie)("http://localhost/api/startups", json({ name: "Difference Engine Ltd", authorisedShares: 1000 })));
    expect(add.status).toBe(201);
    const { startup } = (await add.json()) as { startup: typeof schema.startups.$inferSelect };
    expect([startup.country, startup.currency, startup.cin]).toEqual(["GB", "GBP", ""]);
    expect(startup.jurisdiction.startsWith("basic-gb") || startup.jurisdiction === "gb").toBe(true);
  });

  it("rejects a country that isn't on the list", async () => {
    const res = await registerPost(
      new Request("http://localhost/api/auth/register", {
        ...json({ name: "Zed Zee", email: `zz-${Date.now()}@example.com`, password: "Correct horse battery staple 42!", accountType: "company", organisationName: "Zed Co", country: "ZZ", acceptTerms: true }),
        headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.8" },
      }),
    );
    expect(res.status).toBe(400);
  });

  it("changes a company's country only with confirmation, only in its own organisation, and audits it", async () => {
    const owner = requester(await signIn());
    const db = await getDb();
    const [mine] = await db.select().from(schema.startups).where(eq(schema.startups.slug, "kaveri-agritech")).limit(1);
    expect(mine!.country).toBe("IN");
    const url = `http://localhost/api/startups/${mine!.slug}`;

    expect((await startupPatch(owner(url, json({ country: "US" }, "PATCH")), params({ slug: mine!.slug }))).status).toBe(400);
    const ok = await startupPatch(owner(url, json({ country: "US", confirm: true }, "PATCH")), params({ slug: mine!.slug }));
    expect(ok.status).toBe(200);
    const got = (await (await startupGet(owner(url), params({ slug: mine!.slug }))).json()) as { startup: { country: string; currency: string } };
    expect([got.startup.country, got.startup.currency]).toEqual(["US", "USD"]);
    const audit = rows(await db.execute(sql`SELECT count(*)::int AS n FROM "audit_logs" WHERE "action" = 'startup.country_changed' AND "resource_id" = ${mine!.id}`));
    expect(Number(audit[0]!.n)).toBe(1);
    // Back to India for the other tests.
    expect((await startupPatch(owner(url, json({ country: "IN", confirm: true }, "PATCH")), params({ slug: mine!.slug }))).status).toBe(200);

    // A user from another organisation cannot touch it.
    const email = `outsider-${Date.now()}@example.com`;
    const reg = await registerPost(
      new Request("http://localhost/api/auth/register", {
        ...json({ name: "Out Sider", email, password: "Correct horse battery staple 42!", accountType: "company", organisationName: "Outsider Pvt Ltd", acceptTerms: true }),
        headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.7" },
      }),
    );
    const outsider = requester(readCookie(reg, SESSION_COOKIE_NAME)!);
    const denied = await startupPatch(outsider(url, json({ country: "GB", confirm: true }, "PATCH")), params({ slug: mine!.slug }));
    expect([403, 404]).toContain(denied.status);
    const [after] = await db.select().from(schema.startups).where(eq(schema.startups.id, mine!.id)).limit(1);
    expect(after!.country).toBe("IN");
  });
});
