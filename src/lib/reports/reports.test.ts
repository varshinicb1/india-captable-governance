import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { createUserSession, SESSION_COOKIE_NAME } from "@/lib/security/auth";
import type { Instrument } from "@/lib/domain/types";
import { readXlsx } from "@/lib/import/xlsx";
import { buildShareholdingPattern, categorise } from "./shareholding";
import { buildCapTableWorkbook } from "./captable-workbook";
import { buildXlsx, colName, safeSheetName } from "./xlsx-writer";
import { applicableItems, CLOSING_ITEMS, closingProgress } from "./closing";
import { buildBoardPackPdf, buildRegistersBookPdf, pdfSafe } from "./pdf";
import { buildCapTable } from "@/lib/domain/captable";
import { buildRegisters } from "@/lib/registers/registers";
import { buildMonthlyReport, sendDueReports } from "./store";
import { GET as reportsGet, POST as reportsPost } from "@/app/api/startups/[slug]/reports/route";

const base: Omit<Instrument, "id" | "holder" | "holderType" | "kind" | "shares"> = {
  series: "",
  investedInr: 0,
  conversionRatio: 1,
  liqMultiple: 1,
  participating: false,
  participationCapMultiple: 0,
  seniority: 1,
  strikeInr: 0,
  interestPct: 0,
  discountPct: 0,
  capInr: 0,
  paidToDateInr: 0,
  accruedYears: 0,
};
const inst = (id: string, holder: string, holderType: Instrument["holderType"], kind: Instrument["kind"], shares: number, extra: Partial<Instrument> = {}): Instrument => ({
  ...base,
  id,
  holder,
  holderType,
  kind,
  shares,
  ...extra,
});

const SAMPLE: Instrument[] = [
  inst("1", "Asha Founder", "founder", "equity", 600_000),
  inst("2", "Ravi Founder", "founder", "equity", 200_000),
  inst("3", "Peak Fund LP", "investor", "ccps", 100_000, { series: "Seed CCPS", conversionRatio: 2, investedInr: 50_000_000 }),
  inst("4", "Neha Angel", "investor", "equity", 50_000, { investedInr: 5_000_000 }),
  inst("5", "ESOP Pool", "pool", "esop_pool", 30_000),
  inst("6", "Kiran Engineer", "employee", "esop_grant", 20_000, { strikeInr: 10 }),
  inst("7", "Note Holder", "investor", "isafe", 0, { investedInr: 2_000_000, discountPct: 20 }),
];
const PROFILES = [
  { name: "Asha Founder", category: "individual", residentStatus: "resident" },
  { name: "Ravi Founder", category: "individual", residentStatus: "non_resident" },
  { name: "Peak Fund LP", category: "body_corporate", residentStatus: "non_resident" },
  { name: "Neha Angel", category: "individual", residentStatus: "resident" },
];

describe("shareholding pattern", () => {
  it("puts each holder in the right category", () => {
    expect(categorise("founder", { name: "", category: "individual", residentStatus: "non_resident" })).toBe("promoter_nonresident");
    expect(categorise("investor", { name: "", category: "body_corporate", residentStatus: "resident" })).toBe("corporate_resident");
    expect(categorise("investor", undefined)).toBe("individual_resident");
    expect(categorise("pool", undefined)).toBe("esop_pool");
  });

  it("adds up to the issued and fully diluted totals, with options only in the diluted column", () => {
    const p = buildShareholdingPattern(SAMPLE, PROFILES);
    const by = new Map(p.rows.map((r) => [r.category, r]));
    expect(p.totalIssued).toBe(600_000 + 200_000 + 200_000 + 50_000);
    expect(by.get("corporate_foreign")!.issuedShares).toBe(200_000);
    expect(by.get("promoter_nonresident")!.issuedShares).toBe(200_000);
    expect(by.get("esop_pool")!.fdShares).toBe(50_000);
    expect(by.get("esop_pool")!.issuedShares).toBe(0);
    expect(p.rows.reduce((a, r) => a + r.issuedShares, 0)).toBe(p.totalIssued);
    expect(p.rows.reduce((a, r) => a + r.fdShares, 0)).toBe(p.totalFd);
    expect(p.rows.reduce((a, r) => a + r.issuedPct, 0)).toBeCloseTo(1, 6);
    expect(p.unknownResidence).toEqual(["Kiran Engineer"]);
  });
});

describe("Excel cap table", () => {
  it("names columns and sheets safely", () => {
    expect(colName(0)).toBe("A");
    expect(colName(25)).toBe("Z");
    expect(colName(26)).toBe("AA");
    const used = new Set<string>();
    expect(safeSheetName("a/b:c", used)).toBe("a b c");
    expect(safeSheetName("A B C", used)).toBe("A B C (2)");
  });

  it("writes a workbook with live formulas that the import reader can open", async () => {
    const sheets = buildCapTableWorkbook({ company: { name: "Test Co <&>", cin: "U1", faceValueInr: 10 }, instruments: SAMPLE, profiles: PROFILES, asOf: "2026-12-03" });
    const bytes = buildXlsx(sheets);
    const read = await readXlsx(bytes);
    expect(read.map((s) => s.name)).toEqual(["Cap table", "By class", "Instruments", "Shareholding pattern", "Notes"]);
    const cap = read[0]!.rows;
    expect(cap[0]![0]).toContain("Test Co <&>");
    expect(cap.some((r) => r[0] === "Asha Founder")).toBe(true);
    const xml = new TextDecoder().decode(bytes);
    expect(xml).toContain("<f>SUM(");
    expect(xml).toContain("fullCalcOnLoad");
    // CCPS as-converted is shares × conversion ratio as a formula, not a typed number.
    expect(xml).toMatch(/<f>E\d+\*F\d+<\/f>/);
  });

  it("writes text that looks like a formula as plain text", () => {
    const bytes = buildXlsx([{ name: "S", rows: [["=HYPERLINK(\"http://x\")"]] }]);
    const xml = new TextDecoder().decode(bytes);
    expect(xml).not.toContain("<f>HYPERLINK");
    expect(xml).toContain("inlineStr");
  });
});

describe("closing checklist and PDF text", () => {
  it("drops the foreign-only steps for a domestic round", () => {
    const all = applicableItems(true).length;
    const domestic = applicableItems(false).length;
    expect(all).toBe(CLOSING_ITEMS.length);
    expect(domestic).toBeLessThan(all);
    expect(applicableItems(false).some((i) => i.id === "fc_gpr")).toBe(false);
    expect(closingProgress({ foreignInvestor: false, items: { term_sheet: { done: true }, fc_gpr: { done: true } } })).toEqual({ done: 1, total: domestic });
  });

  it("builds the board pack and the certified registers book", async () => {
    const company = { name: "Test Co", cin: "U72900KA2026PTC000001", city: "Bengaluru", state: "Karnataka" };
    const board = await buildBoardPackPdf({
      company,
      asOf: "2026-12-03",
      meetingLabel: "Board meeting, December 2026",
      cap: buildCapTable(SAMPLE),
      pattern: buildShareholdingPattern(SAMPLE, PROFILES),
      filings: [],
      kpis: [{ label: "Latest valuation", value: "₹40 Cr" }],
      dataRoom: { activeLinks: 2, openQuestions: 1 },
    });
    const boardText = Buffer.from(await board.arrayBuffer()).toString("latin1");
    expect(boardText.startsWith("%PDF")).toBe(true);
    expect(boardText).toContain("Board pack");

    const registers = buildRegisters({ company: { name: "Test Co", cin: "U1", faceValueInr: 10 }, events: [], instruments: [], stakeholders: [] });
    const book = await buildRegistersBookPdf({ company, asOf: "2026-12-03", registers, certify: true });
    const bookText = Buffer.from(await book.arrayBuffer()).toString("latin1");
    expect(bookText).toContain("CERTIFIED TRUE COPY");
  });

  it("keeps PDF text to the built-in font's characters", () => {
    expect(pdfSafe("₹5 – “ok” · done…")).toBe('Rs. 5 - "ok" - done...');
  });
});

describe("reports API and monthly email", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-reports-test-"));
  const slug = "kaveri-agritech";
  const otherSlug = "nilgiri-health-labs";
  let owner = "";
  let stranger = "";
  let ownerId = "";
  let strangerId = "";
  let startupId = "";
  const params = (s: string) => ({ params: Promise.resolve({ slug: s }) });
  const req = (s: string, cookie: string | null, body?: unknown) => {
    const headers = new Headers();
    if (cookie) headers.set("cookie", cookie);
    if (body) headers.set("content-type", "application/json");
    return new Request(`http://localhost/api/startups/${s}/reports`, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined });
  };

  beforeAll(async () => {
    process.env.PGLITE_DIR = tmpDir;
    delete process.env.DATABASE_URL;
    delete process.env.RESEND_API_KEY;
    delete (globalThis as { __db?: unknown }).__db;
    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).limit(1);
    ownerId = user!.id;
    const cookieFor = async (u: typeof user) =>
      `${SESSION_COOKIE_NAME}=${encodeURIComponent((await createUserSession({ user: u!, mfaVerified: true, authMethod: "test" })).token)}`;
    owner = await cookieFor(user);
    const [s] = await db
      .insert(schema.workspaceUsers)
      .values({ email: "stranger.reports@example.com", name: "Reports Stranger", role: "ca_cs", passwordHash: "x", mfaEnabled: false, sessionVersion: 1 })
      .returning();
    strangerId = s!.id;
    stranger = await cookieFor(s);
    const [k] = await db.select().from(schema.startups).where(eq(schema.startups.slug, slug)).limit(1);
    startupId = k!.id;
  }, 60_000);

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("keeps closing checklists inside their company", async () => {
    const created = await reportsPost(req(slug, owner, { action: "createRound", name: "Seed CCPS", foreignInvestor: true }), params(slug));
    expect(created.status).toBe(201);
    const round = ((await created.json()) as { round: { id: string } }).round;

    const tick = await reportsPost(req(slug, owner, { action: "setItem", roundId: round.id, itemId: "term_sheet", done: true }), params(slug));
    expect(tick.status).toBe(200);
    const bad = await reportsPost(req(slug, owner, { action: "setItem", roundId: round.id, itemId: "not_real", done: true }), params(slug));
    expect(bad.status).toBe(400);

    // Same organisation, different company: the round is not found there.
    const cross = await reportsPost(req(otherSlug, owner, { action: "setItem", roundId: round.id, itemId: "sha", done: true }), params(otherSlug));
    expect(cross.status).toBe(404);
    expect((await reportsPost(req(otherSlug, owner, { action: "deleteRound", roundId: round.id }), params(otherSlug))).status).toBe(404);
    const otherList = (await (await reportsGet(req(otherSlug, owner), params(otherSlug))).json()) as { rounds: unknown[] };
    expect(otherList.rounds).toHaveLength(0);

    // Outside the organisation the company does not exist.
    expect((await reportsGet(req(slug, stranger), params(slug))).status).toBe(404);
    expect((await reportsPost(req(slug, stranger, { action: "schedule", enabled: true }), params(slug))).status).toBe(404);
    expect((await reportsGet(req(slug, null), params(slug))).status).toBe(401);

    const list = (await (await reportsGet(req(slug, owner), params(slug))).json()) as {
      rounds: { id: string; state: { items: Record<string, { done: boolean }> } }[];
      canEdit: boolean;
    };
    expect(list.canEdit).toBe(true);
    expect(list.rounds[0]!.state.items.term_sheet!.done).toBe(true);
  });

  it("emails the monthly report only to subscribers who still have access, once a month", async () => {
    const on = await reportsPost(req(slug, owner, { action: "schedule", enabled: true }), params(slug));
    expect(on.status).toBe(200);
    // A subscription row for someone without access (as if they were removed later) must not get mail.
    const db = await getDb();
    await db.execute(sql`INSERT INTO "report_schedules" ("startup_id", "user_id") VALUES (${startupId}, ${strangerId})`);

    const report = await buildMonthlyReport(startupId);
    expect(report!.text).toContain("Fully diluted shares");

    const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      expect(await sendDueReports()).toBe(1);
      expect(await sendDueReports()).toBe(0);
    } finally {
      spy.mockRestore();
    }
    const left = await db.execute(sql`SELECT "user_id" FROM "report_schedules" WHERE "startup_id" = ${startupId}`);
    const rows = (Array.isArray(left) ? left : (left as unknown as { rows: { user_id: string }[] }).rows) as { user_id: string }[];
    expect(rows.map((r) => r.user_id)).toEqual([ownerId]);

    const off = await reportsPost(req(slug, owner, { action: "schedule", enabled: false }), params(slug));
    expect(((await off.json()) as { schedule: unknown }).schedule).toBeNull();
  });
});
