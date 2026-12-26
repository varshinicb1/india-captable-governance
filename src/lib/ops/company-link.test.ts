import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { assignOpsCompanyToFirm } from "@/lib/access/ops-guard";
import { createCompany } from "@/lib/ops/store";
import { ensureOpsForStartup, linkCompany, matchCompanies, opsCompanyForStartup, resolveCompany } from "./company-link";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-company-link-"));

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete (globalThis as unknown as { __db?: unknown }).__db;
  await getDb();
}, 60_000);
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

let n = 0;
async function firm() {
  const db = await getDb();
  const [f] = await db.insert(schema.firms).values({ name: `Link firm ${++n}`, city: "Hyderabad" }).returning();
  return f!.id;
}
async function startup(firmId: string, name: string, cin = "CIN pending") {
  const db = await getDb();
  const [s] = await db
    .insert(schema.startups)
    .values({
      firmId, slug: `link-${++n}`, name, cin, sector: "x", city: "x", state: "x", stage: "x", incorporationYear: 2024,
      authorisedShares: 1000, founderName: "x", summary: "x", nextAction: "x",
    })
    .returning();
  return s!;
}
async function letterhead(firmId: string, companyName: string, cin = "") {
  const c = await createCompany({ companyName, domain: "", jurisdiction: "IN", cin });
  await assignOpsCompanyToFirm(c.id, firmId);
  return c.id;
}

const CIN_A = "U62099TS2025PTC197309";
const CIN_B = "U72900KA2021PTC145678";

describe("matchCompanies", () => {
  const ops = (id: string, name: string, cin = "", startupId: string | null = null) => ({ id, name, cin, startupId });
  const cap = (id: string, name: string, cin = "") => ({ id, name, cin });

  it("links one letterhead to one cap table with the same name", () => {
    expect(matchCompanies([ops("o1", " acme  Pvt Ltd ")], [cap("s1", "Acme Pvt Ltd")])).toEqual([{ opsId: "o1", startupId: "s1" }]);
  });
  it("never links when the name fits two cap tables", () => {
    expect(matchCompanies([ops("o1", "Acme")], [cap("s1", "Acme"), cap("s2", "acme")])).toEqual([]);
  });
  it("never links when two letterheads share the name", () => {
    expect(matchCompanies([ops("o1", "Acme"), ops("o2", "Acme")], [cap("s1", "Acme")])).toEqual([]);
  });
  it("uses the CIN to tell two companies with one name apart", () => {
    expect(matchCompanies([ops("o1", "Acme", CIN_B)], [cap("s1", "Acme", CIN_A), cap("s2", "Acme", CIN_B)])).toEqual([{ opsId: "o1", startupId: "s2" }]);
  });
  it("does not link by name when the CINs disagree", () => {
    expect(matchCompanies([ops("o1", "Acme", CIN_B)], [cap("s1", "Acme", CIN_A)])).toEqual([]);
  });
  it("does not settle a shared name by elimination: a person still chooses", () => {
    expect(matchCompanies([ops("o1", "Acme", "", "s1"), ops("o2", "Acme")], [cap("s1", "Acme"), cap("s2", "Acme")])).toEqual([]);
  });
});

describe("company link store", () => {
  it("saves an unambiguous match as an id that survives a rename", async () => {
    const f = await firm();
    const s = await startup(f, "Rename Me Pvt Ltd");
    const o = await letterhead(f, "Rename Me Pvt Ltd");
    expect((await resolveCompany(o)).startupId).toBe(s.id);
    const db = await getDb();
    await db.execute(sql`UPDATE "company_letterheads" SET "company_name" = 'Something Else' WHERE "id" = ${o}`);
    expect((await resolveCompany(o)).startupId).toBe(s.id);
    expect(await opsCompanyForStartup(f, s.id)).toBe(o);
  });

  it("offers the candidates when a name fits several, and keeps the person's choice", async () => {
    const f = await firm();
    const a = await startup(f, "Twin Pvt Ltd");
    const b = await startup(f, "Twin Pvt Ltd");
    const o = await letterhead(f, "Twin Pvt Ltd");
    const r = await resolveCompany(o);
    expect(r.startupId).toBeNull();
    expect(r.several).toBe(true);
    expect(r.candidates.map((c) => c.id).sort()).toEqual([a.id, b.id].sort());
    expect(await linkCompany({ firmId: f, opsId: o, startupId: b.id })).toBe("linked");
    expect((await resolveCompany(o)).startupId).toBe(b.id);
  });

  it("refuses a company of another organisation, and one already linked elsewhere", async () => {
    const f = await firm();
    const other = await firm();
    const foreign = await startup(other, "Foreign Pvt Ltd");
    const mine = await startup(f, "Mine Pvt Ltd");
    const o1 = await letterhead(f, "Mine Pvt Ltd");
    const o2 = await letterhead(f, "Second Pvt Ltd");
    expect(await linkCompany({ firmId: f, opsId: o1, startupId: foreign.id })).toBe("not_found");
    expect(await linkCompany({ firmId: other, opsId: o1, startupId: foreign.id })).toBe("not_found");
    expect(await linkCompany({ firmId: f, opsId: o1, startupId: mine.id })).toBe("linked");
    expect(await linkCompany({ firmId: f, opsId: o2, startupId: mine.id })).toBe("taken");
  });

  it("makes a new profile rather than using one that may belong to a namesake", async () => {
    const f = await firm();
    const a = await startup(f, "Same Pvt Ltd");
    const b = await startup(f, "Same Pvt Ltd");
    const o = await letterhead(f, "Same Pvt Ltd");
    const forA = await ensureOpsForStartup(f, a);
    expect(forA).not.toBe(o);
    expect(await ensureOpsForStartup(f, a)).toBe(forA);
    expect([o, forA]).not.toContain(await ensureOpsForStartup(f, b));
    expect((await resolveCompany(o)).startupId).toBeNull();
  });
});
