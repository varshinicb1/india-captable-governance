import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { getEntitlements } from "./entitlements";
import { grandfatherCutoff, isCompAllowlistedOrg, ownersQualify, parseCompAllowlist } from "./comp-allowlist";

describe("comp allowlist parsing", () => {
  it("accepts only full addresses, case-insensitively", () => {
    const list = parseCompAllowlist(" A@Example.com, b@example.in;c@x.co\n*@example.com example.com @x.co  ");
    expect([...list].sort()).toEqual(["a@example.com", "b@example.in", "c@x.co"]);
    expect(parseCompAllowlist(undefined).size).toBe(0);
    expect(parseCompAllowlist("").size).toBe(0);
  });

  it("needs a verified owner whose email is listed", () => {
    const list = parseCompAllowlist("vip@example.com");
    const at = new Date();
    expect(ownersQualify([{ email: "VIP@example.com", role: "owner", emailVerifiedAt: at }], list)).toBe(true);
    expect(ownersQualify([{ email: "vip@example.com", role: "owner", emailVerifiedAt: null }], list)).toBe(false);
    expect(ownersQualify([{ email: "vip@example.com", role: "admin", emailVerifiedAt: at }], list)).toBe(false);
    expect(ownersQualify([{ email: "other@example.com", role: "owner", emailVerifiedAt: at }], list)).toBe(false);
    expect(ownersQualify([{ email: "vip@example.com", role: "owner", emailVerifiedAt: at }], new Set())).toBe(false);
  });

  it("lets accounts created before the cutoff qualify unverified, but not later ones", () => {
    const list = parseCompAllowlist("vip@example.com");
    const cutoff = new Date("2026-12-03T16:00:00Z");
    const before = { email: "vip@example.com", role: "owner", emailVerifiedAt: null, createdAt: new Date("2026-12-03T10:00:00Z") };
    const after = { ...before, createdAt: new Date("2026-12-03T17:00:00Z") };
    expect(ownersQualify([before], list, cutoff)).toBe(true);
    expect(ownersQualify([after], list, cutoff)).toBe(false);
    expect(ownersQualify([before], list, null)).toBe(false);
    expect(ownersQualify([{ ...before, role: "admin" }], list, cutoff)).toBe(false);
    expect(grandfatherCutoff("not a date")).toBeNull();
    expect(grandfatherCutoff("")).toBeNull();
  });
});

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "comp-allowlist-"));
const ids: Record<string, string> = {};

async function orgWith(name: string, members: { email: string; role: string; verified: boolean }[]) {
  const db = await getDb();
  const [firm] = await db.insert(schema.firms).values({ name, city: "Hyderabad" }).returning();
  for (const m of members) {
    const [u] = await db
      .insert(schema.workspaceUsers)
      .values({ email: m.email, name: m.email, passwordHash: "x", firmName: name, emailVerifiedAt: m.verified ? new Date() : null })
      .onConflictDoNothing()
      .returning();
    const userId = u?.id ?? (await db.select().from(schema.workspaceUsers)).find((r) => r.email === m.email)!.id;
    await db.insert(schema.orgMemberships).values({ firmId: firm!.id, userId, role: m.role });
  }
  return firm!.id;
}

describe("comp allowlist entitlements", () => {
  beforeAll(async () => {
    process.env.PGLITE_DIR = tmpDir;
    delete process.env.DATABASE_URL;
    delete (globalThis as { __db?: unknown }).__db;
    process.env.BILLING_DEMO_COMP = "off";
    ids.listed = await orgWith("Listed Co", [{ email: "vip@example.com", role: "owner", verified: true }]);
    ids.unverified = await orgWith("Unverified Co", [{ email: "vip2@example.com", role: "owner", verified: false }]);
    ids.memberOnly = await orgWith("Member Co", [
      { email: "someone@example.com", role: "owner", verified: true },
      { email: "vip@example.com", role: "admin", verified: true },
    ]);
    ids.stranger = await orgWith("Stranger Co", [{ email: "stranger@example.com", role: "owner", verified: true }]);
  }, 60_000);

  afterEach(() => {
    delete process.env.BILLING_COMP_EMAILS;
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("gives the top plan to a listed, verified owner's organisation", async () => {
    process.env.BILLING_COMP_EMAILS = "vip@example.com, vip2@example.com";
    const ent = await getEntitlements(ids.listed!);
    expect(ent).toMatchObject({ plan: "practice_scale", source: "comp", readOnly: false, companies: 75 });
  });

  it("never comps anyone who isn't a listed, verified owner", async () => {
    process.env.BILLING_COMP_EMAILS = "vip@example.com, vip2@example.com";
    for (const key of ["unverified", "memberOnly", "stranger"]) {
      expect(await isCompAllowlistedOrg(ids[key]!)).toBe(false);
      expect((await getEntitlements(ids[key]!)).source).not.toBe("comp");
    }
  });

  it("comps nobody when the list is empty or unset, and drops access when an email is removed", async () => {
    expect(await isCompAllowlistedOrg(ids.listed!)).toBe(false);
    process.env.BILLING_COMP_EMAILS = "";
    expect((await getEntitlements(ids.listed!)).source).not.toBe("comp");
    process.env.BILLING_COMP_EMAILS = "vip2@example.com";
    expect((await getEntitlements(ids.listed!)).source).not.toBe("comp");
  });
});
