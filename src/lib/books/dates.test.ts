import { describe, expect, it } from "vitest";
import type { OpsComplianceItem } from "@/lib/ops/extended-store";
import type { BooksOverview } from "./client";
import overview from "./contract/overview.json";
import { gstNoteFor, showDates } from "./dates";

const books = overview as BooksOverview;
const row = (title: string, authority: string, dueDate: string) =>
  ({ id: title, companyId: "c", title, authority, dueDate, status: "upcoming", penaltyRisk: "", frequency: "Monthly" }) as OpsComplianceItem;
const own = [row("GSTR-1 for December 2026", "GSTN", "2027-01-11"), row("GSTR-3B and GST payment for December 2026", "GSTN", "2027-01-20"), row("AOC-4", "MCA / ROC", "2026-12-30")];
const now = new Date("2026-12-27T06:00:00Z");
const show = (deadlines: BooksOverview["deadlines"]) => showDates(own, { state: "books", books: { ...books, deadlines }, slug: "acme", linkedOn: "2026-12-20" }, now);

describe("the dates on Deadlines", () => {
  it("are ours for a company without books", () => {
    expect(showDates(own, { state: "own" }, now).map((d) => [d.title, d.dueDate])).toEqual([
      ["Sales return for December (GSTR-1)", "2027-01-11"],
      ["GST summary and payment for December (GSTR-3B)", "2027-01-20"],
      ["AOC-4", "2026-12-30"],
    ]);
  });
  it("are the books' 13 and 24 January for a quarterly GST firm, once each", () => {
    const rows = show([
      { returnType: "GSTR-1", period: "2026-12", dueDate: "2027-01-13", level: "on_track" },
      { returnType: "GSTR-3B", period: "2026-12", dueDate: "2027-01-24", level: "on_track" },
    ]);
    expect(rows.map((r) => r.dueDate)).toEqual(["2026-12-30", "2027-01-13", "2027-01-24"]);
    expect(rows[1]).toMatchObject({ authority: "GST", status: "upcoming", href: "/books/acme/gst" });
  });
  it("are CMP-08 for a composition shop, never GSTR-1 or GSTR-3B", () => {
    const rows = show([{ returnType: "CMP-08", period: "2026-12", dueDate: "2027-01-18", level: "on_track" }]);
    expect(rows.map((r) => r.title).join()).not.toMatch(/GSTR/);
    expect(rows.map((r) => r.dueDate)).toEqual(["2026-12-30", "2027-01-18"]);
  });
  it("say filed when the books do, due soon inside two weeks, and leave out months with nothing to file", () => {
    const rows = show([
      { returnType: "GSTR-1", period: "2026-11", dueDate: "2026-12-11", level: "filed" },
      { returnType: "GSTR-3B", period: "2026-11", dueDate: "2027-01-02", level: "due" },
      { returnType: "GSTR-3B", period: "2026-10", dueDate: "2026-11-20", level: "nothing_due" },
    ]);
    expect(rows.filter((r) => r.href).map((r) => [r.dueDate, r.status])).toEqual([["2026-12-11", "filed"], ["2027-01-02", "due_soon"]]);
  });
  it("hold no GST date of ours while the books load, can't answer or can't be opened", () => {
    for (const state of ["loading", "down", "consent", "no_role"] as const) {
      expect(showDates(own, { state }, now).map((r) => r.title)).toEqual(["AOC-4"]);
      expect(gstNoteFor(state)).toBeTruthy();
    }
    expect(gstNoteFor("loading")).toBe("GST dates are loading");
    expect(gstNoteFor("down")).toBe("GST dates can't load right now");
    expect(gstNoteFor("own")).toBeNull();
    expect(gstNoteFor("books")).toBeNull();
  });
});
