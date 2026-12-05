import { describe, expect, it } from "vitest";
import { buildRegisters } from "@/lib/registers/registers";
import type { G2Record } from "@/lib/registers/g2-schema";
import { buildDesk, healthScore, isSmallCompany, nextKycDue, rptMembersLimit } from "./secretarial";
import { extendableDeadlines, standardDueDate, statutoryDeadlines } from "./statutory-calendar";
import { mgt7Sheet } from "./annual";

const company = { name: "Acme Pvt Ltd", cin: "U72900KA2020PTC000001", faceValueInr: 10, authorisedShares: 1_000_000 };
const rec = (kind: G2Record["kind"], data: Record<string, unknown>, id = `g2_${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`): G2Record =>
  ({ id, kind, data, createdAt: "2026-01-01T00:00:00Z" }) as G2Record;
const emptyRegisters = buildRegisters({ company, events: [], instruments: [], stakeholders: [] });

describe("secretarial desk", () => {
  it("works out the next DIR-3 KYC under the three-year cycle", () => {
    expect(nextKycDue("2025-09-20")).toBe("2028-06-30");
    expect(nextKycDue("2026-05-01")).toBe("2029-06-30");
    expect(nextKycDue("2026-02-01")).toBe("2028-06-30");
  });

  it("raises DIR-12, DSC and KYC items with late fees", () => {
    const desk = buildDesk({
      today: "2026-12-03",
      company,
      registers: emptyRegisters,
      valuations: [],
      packs: [],
      records: [
        rec("director", { name: "Asha", din: "01234567", designation: "director", appointedOn: "2026-10-01", ceasedOn: null, dir12FiledOn: null, kycFiledOn: "2025-09-01", dscExpiry: "2026-11-30", email: null, mbp1On: null, dir8On: null }),
        rec("director", { name: "Ravi", din: null, designation: "director", appointedOn: "2020-01-01", ceasedOn: null, dir12FiledOn: null, kycFiledOn: null, dscExpiry: "2026-12-20", email: null, mbp1On: "2026-04-10", dir8On: "2026-04-10" }),
      ],
    });
    const dir12 = desk.tasks.find((t) => t.form === "DIR-12")!;
    expect(dir12.dueDate).toBe("2026-10-31");
    expect(dir12.status).toBe("overdue");
    expect(dir12.fee?.amountInr).toBe(2400); // 33 days late: 4x the ₹600 normal fee (authorised capital ₹1 crore)
    expect(desk.tasks.find((t) => t.form === "DIR-3 KYC")?.dueDate).toBe("2028-06-30");
    expect(desk.checks.find((c) => c.key.startsWith("dsc-") && c.title.includes("Asha"))?.level).toBe("error");
    expect(desk.checks.find((c) => c.key.startsWith("dsc-") && c.title.includes("Ravi"))?.level).toBe("warning");
    expect(desk.checks.some((c) => c.key.startsWith("din-"))).toBe(true);
    expect(desk.score.score).toBeLessThan(100);
  });

  it("honours a due-date extension", () => {
    const desk = buildDesk({
      today: "2026-11-05",
      company,
      registers: emptyRegisters,
      valuations: [],
      packs: [],
      records: [rec("charge", { holder: "HDFC Bank", amountInr: 5e6, createdOn: "2026-09-01", assets: null, chg1FiledOn: null, satisfiedOn: null, chg4FiledOn: null }, "g2_aaaaaaaaaaaa")],
      extensions: new Map([["chg1-g2_aaaaaaaaaaaa", "2026-12-31"]]),
    });
    const t = desk.tasks.find((t) => t.form === "CHG-1")!;
    expect(t.dueDate).toBe("2026-12-31");
    expect(t.status).toBe("upcoming");
  });

  it("tests related-party contracts against Rule 15(3)", () => {
    const p = { party: "X", relation: "Director's firm", nature: "services", valueInr: 2e6, contractDate: "2026-05-01", armsLength: false, ordinaryCourse: false, boardApprovalOn: null, membersApprovalOn: null } as const;
    expect(rptMembersLimit(p, { turnoverInr: 1e7 } as never).needed).toBe(true);
    expect(rptMembersLimit(p, { turnoverInr: 1e8 } as never).needed).toBe(false);
    expect(rptMembersLimit(p, null).needed).toBeNull();
  });

  it("applies the December 2025 small company limits", () => {
    expect(isSmallCompany({ entity: "private", paidUpInr: 9e7, turnoverInr: 9e8 } as never)).toBe(true);
    expect(isSmallCompany({ entity: "private", paidUpInr: 1.1e8, turnoverInr: 1e8 } as never)).toBe(false);
    expect(isSmallCompany({ entity: "private", paidUpInr: null, turnoverInr: 1e8 } as never)).toBeNull();
  });

  it("never treats a holding, subsidiary or section 8 company as small (s.2(85) proviso)", () => {
    expect(isSmallCompany({ entity: "private", paidUpInr: 1e5, turnoverInr: 1e6, notSmallByType: true } as never)).toBe(false);
    expect(isSmallCompany({ entity: "private", paidUpInr: null, turnoverInr: null, notSmallByType: true } as never)).toBe(false);
  });

  it("flags physical share transfers after the Rule 9B deadline", () => {
    const registers = { ...emptyRegisters, transfers: [
      { date: "2025-05-01", transferor: "Old", transferee: "Older", kind: "equity", series: "Equity", quantity: 10, pricePerUnit: 10, amountInr: 100, distinctive: "", crossBorder: false },
      { date: "2026-08-01", transferor: "Asha", transferee: "Ravi", kind: "equity", series: "Equity", quantity: 10, pricePerUnit: 10, amountInr: 100, distinctive: "", crossBorder: false },
    ] };
    const desk = (profile: Record<string, unknown>) =>
      buildDesk({ today: "2026-12-05", company, registers, valuations: [], packs: [], records: [rec("profile", { entity: "private", ...profile })] });
    const big = desk({ paidUpInr: 2e8, turnoverInr: 1e9 }).checks.find((c) => c.key === "demat-transfers");
    expect(big?.level).toBe("error");
    expect(big?.title).toContain("1 share transfer");
    expect(desk({ paidUpInr: 1e5, turnoverInr: 1e6 }).checks.some((c) => c.key === "demat-transfers")).toBe(false);
    expect(desk({ paidUpInr: 1e5, turnoverInr: 1e6, notSmallByType: true }).checks.some((c) => c.key === "demat-transfers")).toBe(true);
    expect(desk({ paidUpInr: 2e8, turnoverInr: 1e9, isin: "INE000A01010" }).checks.some((c) => c.key === "demat-transfers")).toBe(false);
  });

  it("scores 100 with nothing open", () => {
    expect(healthScore([], []).score).toBe(100);
  });

  it("fills MGT-7 values and flags what's missing", () => {
    const sheet = mgt7Sheet({ company, registers: emptyRegisters, records: [], fyStart: 2025 });
    expect(sheet.form).toBe("MGT-7");
    expect(sheet.fields.find((f) => f.label === "CIN")?.value).toBe(company.cin);
    expect(sheet.fields.find((f) => f.label === "Number of board meetings")?.missing).toBe(true);
  });
});

describe("statutory calendar entity types and extensions", () => {
  it("gives LLPs Form 11 and Form 8 instead of company forms", () => {
    const items = statutoryDeadlines("2027-01-01", "2027-12-31", { gst: false, payroll: false, entity: "llp" });
    expect(items.some((i) => i.key === "llp11-2027" && i.dueDate === "2027-05-30")).toBe(true);
    expect(items.some((i) => i.key === "llp8-2027" && i.dueDate === "2027-10-30")).toBe(true);
    expect(items.some((i) => i.key.startsWith("aoc4") || i.key.startsWith("agm"))).toBe(false);
  });

  it("gives OPCs AOC-4 at 180 days and no AGM", () => {
    const items = statutoryDeadlines("2027-01-01", "2027-12-31", { gst: false, payroll: false, entity: "opc" });
    expect(items.find((i) => i.key === "aoc4-2027")?.dueDate).toBe("2027-09-27");
    expect(items.some((i) => i.key.startsWith("agm"))).toBe(false);
    expect(items.find((i) => i.key === "mgt7-2027")?.title).toContain("MGT-7A");
  });

  it("knows the standard date of an extendable key", () => {
    expect(standardDueDate("aoc4-2027")).toBe("2027-10-29"); // safe under both readings of "within thirty days of"
    expect(standardDueDate("mgt7-2027")).toBe("2027-11-29");
    expect(standardDueDate("nope-2027")).toBeNull();
    expect(extendableDeadlines("2027-01-01", "2027-12-31").some((i) => i.key === "llp11-2027")).toBe(true);
  });
});
