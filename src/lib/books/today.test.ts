import { describe, expect, it } from "vitest";
import type { OpsComplianceItem } from "@/lib/ops/extended-store";
import { complianceArea, dueLabel } from "@/lib/today/actions";
import { statutoryDeadlines } from "@/lib/filings/statutory-calendar";
import type { BooksOverview } from "./client";
import overview from "./contract/overview.json";
import { booksQueueItems, fineUnknown, monthName, openDates, taxKind, withBooksDates } from "./today";

const books = overview as BooksOverview;
const row = (title: string, authority: string, dueDate: string, status = "upcoming") =>
  ({ id: title, title, authority, dueDate, status, penaltyRisk: "" }) as unknown as OpsComplianceItem;

describe("which tax return a date is for", () => {
  it("knows our own titles", () => {
    expect(taxKind("GSTR-1 for December 2026")).toBe("gstr1");
    expect(taxKind("GSTR-3B and GST payment for December 2026")).toBe("gstr3b");
    expect(taxKind("GSTR-9 annual return (FY 2025-26)")).toBe("gstr9");
    expect(taxKind("Deposit TDS deducted in December 2026")).toBe("tds-pay");
    expect(taxKind("TDS statements Form 138 / 140 / 144 for Q3")).toBe("tds-return");
    expect(taxKind("TDS returns 24Q / 26Q for Q3")).toBe("tds-return");
    expect(taxKind("PF and ESI contributions for December 2026")).toBe("pf-esi");
  });
  it("knows MyCA's return types however they are joined up", () => {
    expect(["GSTR1", "GSTR_3B", "GSTR-3B", "TDS_PAYMENT", "TDS_24Q", "PF_ECR", "ESI"].map(taxKind)).toEqual([
      "gstr1", "gstr3b", "gstr3b", "tds-pay", "tds-return", "pf-esi", "pf-esi",
    ]);
  });
  it("knows the quarter's TDS statement and the quarterly GST payments", () => {
    expect(["TDS_QUARTERLY", "PMT-06", "PMT_06", "CMP-08", "CMP08", "GSTR-4"].map(taxKind)).toEqual(["tds-return", "pmt06", "pmt06", "cmp08", "cmp08", "gstr4"]);
  });
  it("covers every GST, TDS and PF title in our calendar and nothing else", () => {
    const all = statutoryDeadlines("2026-04-01", "2027-03-31", { gst: true, payroll: true } as Parameters<typeof statutoryDeadlines>[2]);
    expect(all.length).toBeGreaterThan(30);
    for (const d of all) {
      expect([d.title, taxKind(d.title) !== null]).toEqual([d.title, /GSTN|\(TDS\)|EPFO/.test(d.authority)]);
    }
  });
  it("never claims ROC, FEMA, income tax or advance tax dates", () => {
    for (const t of ["AOC-4 financial statements", "MGT-7 annual return", "FC-GPR for the seed round", "Advance tax instalment (cumulative 75%)", "Income tax return", "DIR-3 KYC", "FLA return"]) {
      expect(taxKind(t)).toBeNull();
    }
  });
});

describe("MyCA's dates on Today", () => {
  const own = [
    row("GSTR-1 for November 2026", "GSTN", "2026-12-11"),
    row("GSTR-1 for December 2026", "GSTN", "2027-01-11"),
    row("GSTR-3B and GST payment for December 2026", "GSTN", "2027-01-20"),
    row("GSTR-9 annual return", "GSTN", "2026-12-31"),
    row("Deposit TDS deducted in December 2026", "Income Tax (TDS)", "2027-01-07"),
    row("AOC-4", "MCA / ROC", "2026-12-30"),
    row("FC-GPR for the seed round", "RBI (FEMA)", "2027-01-05"),
  ];
  it("replaces the same returns from the day books were linked, and keeps every other date", () => {
    expect(withBooksDates(own, books, "2026-12-20").map((d) => d.title)).toEqual([
      "GSTR-1 for November 2026", "GSTR-9 annual return", "Deposit TDS deducted in December 2026", "AOC-4", "FC-GPR for the seed round",
    ]);
  });
  it("replaces TDS and PF once MyCA sends them", () => {
    const more = { ...books, deadlines: [...books.deadlines, { returnType: "TDS payment", period: "2026-12", dueDate: "2027-01-07", level: "on_track" }] };
    expect(withBooksDates(own, more, "2026-12-20").some((d) => d.title.startsWith("Deposit TDS"))).toBe(false);
  });
  it("keeps our own dates until setup is complete", () => {
    expect(withBooksDates(own, { ...books, setupComplete: false }, "2026-12-20")).toEqual(own);
    expect(booksQueueItems({ ...books, setupComplete: false }, "acme", new Date("2026-12-26T06:00:00Z"))).toEqual([]);
  });
  it("adds rows that open Books, with MyCA's amount only on the return it belongs to", () => {
    const items = booksQueueItems(books, "acme", new Date("2026-12-26T06:00:00Z"));
    expect(items.map((i) => [i.title, i.amount, i.dueDate, i.cta, i.fineSoFar])).toEqual([
      ["GSTR-1 for December", null, "2027-01-11", "Review", 0],
      ["GSTR-3B for December", 151380, "2027-01-20", "Review", 0],
    ]);
    expect(items[0]!.call).toEqual({ kind: "open", href: "/books/acme/gst" });
  });
  it("shows a late return once when both sides have it from before the link", () => {
    const late = { ...books, deadlines: [{ returnType: "GSTR-1", period: "2026-11", dueDate: "2026-12-11", level: "overdue" }, ...books.deadlines] };
    expect(withBooksDates(own, late, "2026-12-20").map((d) => d.title)).not.toContain("GSTR-1 for November 2026");
    expect(booksQueueItems(late, "acme", new Date("2026-12-26T06:00:00Z"))[0]).toMatchObject({ title: "GSTR-1 for November", tone: "late" });
  });
  it("says a fine is unknown only when one of MyCA's returns is late", () => {
    const now = new Date("2026-12-26T06:00:00Z");
    const late = { ...books, deadlines: [{ returnType: "GSTR-3B", period: "2026-11", dueDate: "2026-12-20", level: "overdue" }] };
    expect(fineUnknown(booksQueueItems(books, "acme", now))).toBe(false);
    expect(fineUnknown(booksQueueItems(late, "acme", now))).toBe(true);
  });
  it("uses MyCA's own label for a return when it sends one", () => {
    const labelled = { ...books, deadlines: [{ ...books.deadlines[1]!, returnType: "GSTR3B", returnLabel: "GSTR-3B" }] };
    expect(booksQueueItems(labelled, "acme", new Date("2026-12-26T06:00:00Z")).map((i) => [i.title, i.amount])).toEqual([["GSTR-3B for December", 151380]]);
  });
  it("shows a period it can't read as MyCA wrote it", () => {
    expect(monthName("2026-12")).toBe("December");
    expect(monthName("Q3 2026-27")).toBe("Q3 2026-27");
    expect(complianceArea("GSTN")).toBe("GST");
  });
  it("leaves filed returns and months with nothing due out of every list, and drops our date for them too", () => {
    const tds = { returnType: "TDS_PAYMENT", period: "2026-10", dueDate: "2026-11-07", level: "nothing_due" };
    const filed = { returnType: "GSTR-1", period: "2026-11", dueDate: "2026-12-11", level: "filed" };
    const quiet = { ...books, deadlines: [books.deadlines[1]!, tds, filed, books.deadlines[0]!] };
    const now = new Date("2026-12-26T06:00:00Z");
    expect(openDates(quiet).map((d) => d.dueDate)).toEqual(["2027-01-11", "2027-01-20"]);
    expect(booksQueueItems(quiet, "acme", now)).toHaveLength(2);
    expect(fineUnknown(booksQueueItems(quiet, "acme", now))).toBe(false);
    const mine = [row("Deposit TDS deducted in October 2026", "Income Tax (TDS)", "2026-11-07"), row("GSTR-1 for November 2026", "GSTN", "2026-12-11")];
    expect(withBooksDates(mine, quiet, "2026-12-20")).toEqual([]);
  });
  it("shows the quarter's TDS statement once", () => {
    const more = { ...books, deadlines: [{ returnType: "TDS_QUARTERLY", period: "2026-Q3", dueDate: "2027-01-31", level: "on_track" }] };
    const mine = [row("TDS statements Form 138 / 140 / 144 for Q3", "Income Tax (TDS)", "2027-01-31"), row("Deposit TDS deducted in December 2026", "Income Tax (TDS)", "2027-01-07")];
    expect(withBooksDates(mine, more, "2026-12-20").map((d) => d.title)).toEqual(["Deposit TDS deducted in December 2026"]);
  });
  it("drops GSTR-1 and GSTR-3B for a composition company once MyCA sends CMP-08, and not before", () => {
    const cmp = { ...books, deadlines: [{ returnType: "CMP-08", period: "2026-Q3", dueDate: "2027-01-18", level: "on_track" }] };
    expect(withBooksDates(own, cmp, "2026-12-20").map((d) => d.title)).toEqual(["Deposit TDS deducted in December 2026", "AOC-4", "FC-GPR for the seed round"]);
    expect(withBooksDates(own, { ...books, deadlines: [] }, "2026-12-20")).toEqual(own);
    expect(booksQueueItems(cmp, "acme", new Date("2026-12-26T06:00:00Z"))[0]!.call).toEqual({ kind: "open", href: "/books/acme/gst" });
  });
  it("drops our coming GST dates for a company MyCA has as not registered, and keeps older ones", () => {
    const none = { ...books, gstin: null, gst: null, deadlines: [] };
    expect(withBooksDates(own, none, "2026-12-20").map((d) => d.title)).toEqual(["GSTR-1 for November 2026", "Deposit TDS deducted in December 2026", "AOC-4", "FC-GPR for the seed round"]);
    expect(withBooksDates(own, { ...none, gstin: "" }, "2026-12-20")).toEqual(withBooksDates(own, none, "2026-12-20"));
    expect(withBooksDates(own, none, "2027-01-02").map((d) => d.title)).not.toContain("GSTR-9 annual return");
    expect(withBooksDates(own, { ...none, gstin: undefined }, "2026-12-20")).toEqual(own);
  });
  it("counts days and names the date in India time, also between midnight and 5:30 AM", () => {
    const now = new Date("2026-12-26T20:00:00Z"); // 27 December, 1:30 AM in India
    expect(dueLabel("2027-01-11", now)).toMatchObject({ days: 15, when: "Due 11 Jan" });
    expect(dueLabel("2026-12-27", now).when).toBe("Due today");
    expect(dueLabel("2026-12-26", now).when).toBe("1 day late");
  });
});
