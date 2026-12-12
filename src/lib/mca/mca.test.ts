import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as firmGet } from "@/app/api/firm/route";
import { GET as mcaGet, POST as mcaPost } from "@/app/api/firm/mca/route";
import { listG2Records, saveG2Record } from "@/lib/registers/g2-store";
import { buildDesk } from "@/lib/filings/secretarial";
import { buildRegisters } from "@/lib/registers/registers";
import { parseOgdRecord } from "./providers/ogd";
import { parseMcaPaste } from "./paste";
import { mergeSnapshots } from "./service";
import { buildSyncPlan, mapDesignation } from "./sync";
import { isoDate, type McaSnapshot } from "./types";
import type { G2Record } from "@/lib/registers/g2-schema";

const CIN = "U62099KA2021PTC145678";

const V3_PASTE = `Company Master Data
CIN\t${CIN}
Company Name\tLOOM LEDGER PRIVATE LIMITED
ROC Name\tRoC-Bangalore
Date of Incorporation\t15/03/2021
Email Id\taccounts@loomledger.example
Registered Address\t12, 3rd Cross, Indiranagar, Bengaluru, Karnataka, India, 560038
Class of Company\tPrivate
ACTIVE compliance\tACTIVE Compliant
Company Status\tActive
Authorised Capital (Rs)\t10,00,000
Paid up Capital (Rs)\t5,00,000
Date of last AGM\t30/09/2025
Date of Balance Sheet\t31/03/2025
Director/Signatory Details
DIN/PAN\tName\tDesignation\tDate of Appointment\tCessation Date
01234567\tMEERA RAO\tDirector\t15/03/2021\t
07654321\tARJUN SHETTY\tManaging Director\t01/04/2024\t
ABCPK1234F\tKIRAN PATIL\tCompany Secretary\t01/06/2025\t
Charges
Charge Id\tCharge Holder Name\tDate of Creation\tDate of Modification\tDate of Satisfaction\tAmount\tStatus
100987654\tHDFC BANK LIMITED\t10/01/2025\t\t\t25,00,000\tOpen
100123456\tSIDBI\t05/05/2022\t\t20/08/2024\t10,00,000\tSatisfied
`;

describe("MCA readers", () => {
  it("reads dates the way Indian registers write them", () => {
    expect(isoDate("15/03/2021")).toBe("2021-03-15");
    expect(isoDate("1-Apr-2025")).toBe("2025-04-01");
    expect(isoDate("2025-04-01T00:00:00")).toBe("2025-04-01");
    expect(isoDate("31/02/2025")).toBe("");
    expect(isoDate("NA")).toBe("");
  });

  it("reads an OGD Company Master Data record and leaves missing fields blank", () => {
    const c = parseOgdRecord(CIN, {
      CIN,
      CompanyName: "LOOM LEDGER PRIVATE LIMITED",
      CompanyStatus: "Active",
      CompanyClass: "Private",
      AuthorizedCapital: "1000000",
      PaidupCapital: "500000",
      CompanyRegistrationdate_date: "2021-03-15",
      Registered_Office_Address: "Bengaluru",
      nic_code: "62099",
    })!;
    expect(c).toMatchObject({ name: "LOOM LEDGER PRIVATE LIMITED", status: "Active", paidUpCapitalInr: 500000, incorporatedOn: "2021-03-15", email: "", directors: [], charges: [] });
    expect(parseOgdRecord(CIN, { CIN })).toBeNull();
  });

  it("reads master data, directors and charges from a V3 page copied as text, and drops PANs", () => {
    const r = parseMcaPaste(V3_PASTE, CIN);
    expect(r.company).toMatchObject({ cin: CIN, name: "LOOM LEDGER PRIVATE LIMITED", status: "Active", activeCompliance: "ACTIVE Compliant", paidUpCapitalInr: 500000, lastAgmDate: "2025-09-30", incorporatedOn: "2021-03-15" });
    expect(r.company.directors).toHaveLength(3);
    expect(r.company.directors[0]).toEqual({ din: "01234567", name: "Meera Rao", designation: "Director", appointedOn: "2021-03-15", ceasedOn: "" });
    expect(r.company.directors[2]).toMatchObject({ din: "", name: "Kiran Patil", designation: "Company Secretary" });
    expect(JSON.stringify(r.company)).not.toContain("ABCPK1234F");
    expect(r.company.charges).toHaveLength(2);
    expect(r.company.charges[0]).toMatchObject({ chargeId: "100987654", holder: "HDFC BANK LIMITED", amountInr: 2500000, createdOn: "2025-01-10", status: "Open" });
    expect(r.company.charges[1]).toMatchObject({ satisfiedOn: "2024-08-20", status: "Satisfied" });
  });

  it("reads the V3 layout: 'Company Status(for efiling)', Director/Signatory Details with Signatory column, Index of Charges with SRN", () => {
    const text = [
      "CIN (Corporate Idenitification Number)\t" + CIN,
      "Company Name\tLOOM LEDGER PRIVATE LIMITED",
      "Company Status(for efiling)\tActive",
      "Paidup Capital\t500000",
      "Director/Signatory Details",
      "Director Identification Number\tFull Name\tDesignation\tDate of Appointment\tCessation Date\tSignatory",
      "01234567\tMEERA RAO\tDirector\t15/03/2021\t\tYes",
      "Index of Charges",
      "S.No\tSRN\tCharge Id\tCharge Holder Name\tDate of Creation\tDate of Modification\tDate of Satisfaction\tAmount\tAddress",
      "1\tAB1234567\t100987654\tHDFC BANK LIMITED\t10/01/2025\t-\t-\t2500000\tMumbai",
    ].join("\n");
    const r = parseMcaPaste(text, CIN).company;
    expect(r).toMatchObject({ status: "Active", paidUpCapitalInr: 500000 });
    expect(r.directors).toEqual([{ din: "01234567", name: "Meera Rao", designation: "Director", appointedOn: "2021-03-15", ceasedOn: "" }]);
    expect(r.charges).toEqual([{ chargeId: "100987654", holder: "HDFC BANK LIMITED", amountInr: 2500000, createdOn: "2025-01-10", modifiedOn: "", satisfiedOn: "", status: "" }]);
  });

  it("reads director rows pasted without tabs or headers", () => {
    const r = parseMcaPaste("01234567  MEERA RAO  Director  15/03/2021\n07654321 ARJUN SHETTY Managing Director 01/04/2024");
    expect(r.company.directors.map((d) => [d.din, d.name, d.appointedOn])).toEqual([
      ["01234567", "Meera Rao", "2021-03-15"],
      ["07654321", "Arjun Shetty", "2024-04-01"],
    ]);
  });

  it("maps MCA designations to the register's", () => {
    expect(mapDesignation("Managing Director")).toBe("managing_director");
    expect(mapDesignation("Whole-time director")).toBe("whole_time");
    expect(mapDesignation("Company Secretary")).toBe("cs");
    expect(mapDesignation("Designated Partner")).toBe("director");
  });
});

const rec = <K extends G2Record["kind"]>(kind: K, id: string, data: Record<string, unknown>) => ({ id, kind, data, createdAt: "" }) as unknown as G2Record;

describe("Sync plan", () => {
  const mca = parseMcaPaste(V3_PASTE, CIN).company;

  it("adds missing people and charges, fills a missing DIN, and never deletes ours", () => {
    const ours = [
      rec("director", "g2_aaaaaaaaaaaa", { name: "Meera Rao", din: null, designation: "director", appointedOn: "2021-03-15", ceasedOn: null }),
      rec("director", "g2_bbbbbbbbbbbb", { name: "Old Friend", din: "11112222", designation: "director", appointedOn: "2021-03-15", ceasedOn: null }),
    ];
    const plan = buildSyncPlan(ours, mca, "2026-12-07");
    const keys = plan.changes.map((c) => c.key);
    expect(keys).toContain("dir-upd-g2_aaaaaaaaaaaa");
    expect(plan.changes.find((c) => c.key === "dir-upd-g2_aaaaaaaaaaaa")!.data).toMatchObject({ din: "01234567", onMcaAsOf: "2026-12-07" });
    expect(keys).toContain("dir-add-07654321");
    expect(keys.filter((k) => k.startsWith("chg-add"))).toHaveLength(2);
    expect(plan.changes.find((c) => c.key === "profile")!.data).toMatchObject({ paidUpInr: 500000, lastAgmOn: "2025-09-30", incorporatedOn: "2021-03-15" });
    expect(plan.notes.some((n) => /Old Friend.*not on MCA/.test(n.text))).toBe(true);
    expect(plan.changes.some((c) => c.id === "g2_bbbbbbbbbbbb")).toBe(false);
  });

  it("is quiet once everything matches", () => {
    const ours = [
      rec("director", "g2_aaaaaaaaaaaa", { name: "Meera Rao", din: "01234567", designation: "director", appointedOn: "2021-03-15", ceasedOn: null, onMcaAsOf: "2026-12-07" }),
    ];
    const one = { ...mca, directors: mca.directors.slice(0, 1), charges: [], paidUpCapitalInr: null, incorporatedOn: "", lastAgmDate: "" };
    expect(buildSyncPlan(ours, one, "2026-12-07").changes).toEqual([]);
  });

  it("warns when MCA shows the company struck off or ACTIVE non-compliant", () => {
    const plan = buildSyncPlan([], { ...mca, status: "Strike Off", activeCompliance: "ACTIVE Non-Compliant" }, "2026-12-07");
    expect(plan.notes.filter((n) => n.level === "warning")).toHaveLength(2);
  });

  it("drops DIR-12 and CHG-1/CHG-4 tasks once MCA shows them on record", () => {
    const company = { name: "Loom Ledger Pvt Ltd", cin: CIN, authorisedShares: 100000, faceValueInr: 10 };
    const base = {
      today: "2026-12-07",
      company,
      registers: buildRegisters({ company, events: [], instruments: [], stakeholders: [] }),
      valuations: [],
      packs: [],
      records: [
        rec("director", "g2_aaaaaaaaaaaa", { name: "New Person", din: "01234567", designation: "director", appointedOn: "2026-06-01", ceasedOn: null }),
        rec("charge", "g2_cccccccccccc", { holder: "HDFC", amountInr: 100, createdOn: "2026-01-10", satisfiedOn: "2026-08-01", chg1FiledOn: null, chg4FiledOn: null }),
      ],
    } as unknown as Parameters<typeof buildDesk>[0];
    const before = buildDesk(base).tasks.map((t) => t.form);
    expect(before).toEqual(expect.arrayContaining(["DIR-12", "CHG-1", "CHG-4"]));
    const seen = {
      ...base,
      records: [
        rec("director", "g2_aaaaaaaaaaaa", { name: "New Person", din: "01234567", designation: "director", appointedOn: "2026-06-01", ceasedOn: null, onMcaAsOf: "2026-12-07" }),
        rec("charge", "g2_cccccccccccc", { holder: "HDFC", amountInr: 100, createdOn: "2026-01-10", satisfiedOn: "2026-08-01", onMcaAsOf: "2026-12-07", mcaSatisfied: true }),
      ],
    } as unknown as Parameters<typeof buildDesk>[0];
    const after = buildDesk(seen).tasks.map((t) => t.form);
    expect(after).not.toContain("DIR-12");
    expect(after).not.toContain("CHG-1");
    expect(after).not.toContain("CHG-4");
  });
});

describe("Merging sources", () => {
  it("takes master data from the API and people from a paste, filling blanks only", () => {
    const api: McaSnapshot = { provider: "ogd", fetchedAt: "2026-12-07T10:00:00.000Z", asOf: "2026-10-13", covers: ["master"], company: { ...parseMcaPaste(V3_PASTE, CIN).company, email: "", lastAgmDate: "", directors: [], charges: [], name: "LOOM LEDGER PRIVATE LIMITED" } };
    const paste: McaSnapshot = { provider: "paste", fetchedAt: "2026-12-06T10:00:00.000Z", asOf: "2026-12-06", covers: ["master", "directors", "charges"], company: parseMcaPaste(V3_PASTE, CIN).company };
    const m = mergeSnapshots([paste, api])!;
    expect(m.parts.master!.provider).toBe("ogd");
    expect(m.parts.directors!.provider).toBe("paste");
    expect(m.company.email).toBe("accounts@loomledger.example");
    expect(m.company.directors).toHaveLength(3);
  });
});

// ------------------------------------------------------------------ API on PGlite

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-mca-"));
const TEST_PASSPHRASE = `Mca-Test-${crypto.randomUUID()}`;
const json = { "content-type": "application/json" };

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.SANDBOX_API_KEY;
  delete process.env.DATA_GOV_IN_API_KEY;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.DATA_GOV_IN_API_KEY;
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("MCA data API", () => {
  it("fetches through the free key, caches per firm, applies ticked changes, and keeps other firms out", async () => {
    const owner = requester(await signIn());
    const overview = await (await firmGet(owner("http://localhost/api/firm"))).json();
    const kaveri = overview.clients.find((c: { slug: string }) => c.slug === "kaveri-agritech");
    const db = await getDb();
    await db.execute(sql`UPDATE "startups" SET "cin" = ${CIN} WHERE "id" = ${kaveri.id}::uuid`);
    const post = (body: unknown) => mcaPost(owner("http://localhost/api/firm/mca", { method: "POST", headers: json, body: JSON.stringify(body) }));

    // No key: says what it needs, calls nothing.
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const none = await (await post({ action: "fetch", startupId: kaveri.id })).json();
    expect(none.fetch).toMatchObject({ ok: false, reason: "not_configured" });
    expect(spy).not.toHaveBeenCalled();

    // Free OGD key: one outside call, then the cache.
    process.env.DATA_GOV_IN_API_KEY = "test-key";
    const ogd = vi.fn(async (u: URL | string) => {
      expect(String(u)).toContain("api.data.gov.in/resource/");
      expect(String(u)).toContain(`filters%5BCIN%5D=${CIN}`);
      return new Response(JSON.stringify({ updated_date: "2026-10-13", records: [{ CIN, CompanyName: "LOOM LEDGER PRIVATE LIMITED", CompanyStatus: "Active", PaidupCapital: "500000", CompanyRegistrationdate_date: "2021-03-15" }] }), { status: 200 });
    });
    vi.stubGlobal("fetch", ogd);
    const got = await (await post({ action: "fetch", startupId: kaveri.id })).json();
    expect(got.fetch).toMatchObject({ ok: true, cached: false });
    expect(got.mca.company.name).toBe("LOOM LEDGER PRIVATE LIMITED");
    expect(got.mca.parts.master.asOf).toBe("2026-10-13");
    await post({ action: "fetch", startupId: kaveri.id });
    expect(ogd).toHaveBeenCalledTimes(1);

    // Provider down: falls back to the saved copy, marked.
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    const stale = await (await post({ action: "fetch", startupId: kaveri.id, refresh: true })).json();
    expect(stale.fetch.ok).toBe(true);
    expect(stale.fetch.message).toMatch(/last copy/);

    // Paste for directors and charges, then apply two of the proposed changes.
    const pasted = await (await post({ action: "paste", startupId: kaveri.id, text: V3_PASTE })).json();
    expect(pasted.pasted).toEqual({ fields: 13, directors: 3, charges: 2 });
    const keys: string[] = pasted.plan.changes.map((c: { key: string }) => c.key);
    expect(keys).toContain("dir-add-01234567");
    expect(pasted.plan.changes[0].data).toBeUndefined();
    const applied = await (await post({ action: "apply", startupId: kaveri.id, keys: ["dir-add-01234567", "chg-add-100987654"] })).json();
    expect(applied.applied).toEqual(["dir-add-01234567", "chg-add-100987654"]);
    const records = await listG2Records(kaveri.id);
    expect(records.find((r) => r.kind === "director" && (r.data as { din?: string }).din === "01234567")!.data).toMatchObject({ name: "Meera Rao", onMcaAsOf: expect.any(String) });
    expect(records.find((r) => r.kind === "charge")!.data).toMatchObject({ mcaChargeId: "100987654", amountInr: 2500000 });
    expect(applied.plan.changes.map((c: { key: string }) => c.key)).not.toContain("dir-add-01234567");

    // A read-only member can read the saved copy but can't paste over it or spend lookups.
    const mine = (await db.execute(sql`SELECT m."firm_id", m."role" FROM "org_memberships" m JOIN "workspace_users" u ON u."id" = m."user_id" WHERE u."email" = 'cs.lead@sutraledger.demo'`)).rows as Array<{ firm_id: string; role: string }>;
    expect(mine.length).toBeGreaterThan(0);
    await db.execute(sql`UPDATE "org_memberships" SET "role" = 'viewer' WHERE "user_id" = (SELECT "id" FROM "workspace_users" WHERE "email" = 'cs.lead@sutraledger.demo')`);
    try {
      expect((await post({ action: "paste", startupId: kaveri.id, text: V3_PASTE })).status).toBe(403);
      expect((await post({ action: "fetch", startupId: kaveri.id, refresh: true })).status).toBe(403);
      expect((await post({ action: "fetch-all" })).status).toBe(403);
      expect((await post({ action: "fetch", startupId: kaveri.id })).status).toBe(200);
    } finally {
      for (const m of mine) {
        await db.execute(sql`UPDATE "org_memberships" SET "role" = ${m.role} WHERE "firm_id" = ${m.firm_id}::uuid AND "user_id" = (SELECT "id" FROM "workspace_users" WHERE "email" = 'cs.lead@sutraledger.demo')`);
      }
    }

    // Wrong company in the paste is refused.
    const wrong = await post({ action: "paste", startupId: kaveri.id, text: V3_PASTE.replace(CIN, "U62099KA2021PTC999999") });
    expect(wrong.status).toBe(400);

    // Status list reads saved copies only.
    const status = await (await mcaGet(owner("http://localhost/api/firm/mca?view=status"))).json();
    expect(status.clients.find((c: { id: string }) => c.id === kaveri.id)).toMatchObject({ mcaName: "LOOM LEDGER PRIVATE LIMITED", hasDirectors: true });

    // Another firm can't read or write this client, and doesn't see the cached copy.
    const res = await registerPost(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { ...json, "cf-connecting-ip": "192.0.2.77" },
        body: JSON.stringify({ email: "other@mca-firm.example", name: "Other CA", password: TEST_PASSPHRASE, acceptTerms: true, organisationName: "Other & Co", accountType: "practice" }),
      }),
    );
    expect(res.status).toBe(201);
    const other = requester(readCookie(res, "stakethread_session")!);
    expect((await mcaGet(other(`http://localhost/api/firm/mca?startupId=${kaveri.id}`))).status).toBe(404);
    const otherApply = await mcaPost(other("http://localhost/api/firm/mca", { method: "POST", headers: json, body: JSON.stringify({ action: "apply", startupId: kaveri.id, keys: ["dir-add-07654321"] }) }));
    expect([403, 404]).toContain(otherApply.status);
    const before = (await listG2Records(kaveri.id)).length;
    expect(before).toBe(2);
    const otherStatus = await (await mcaGet(other("http://localhost/api/firm/mca?view=status"))).json();
    expect(JSON.stringify(otherStatus)).not.toContain("LOOM LEDGER");
    void saveG2Record;
  });
});
