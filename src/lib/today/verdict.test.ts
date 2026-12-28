import { describe, expect, it } from "vitest";
import { booksQueueItems } from "@/lib/books/today";
import type { BooksOverview } from "@/lib/books/client";
import overview from "@/lib/books/contract/overview.json";
import { buildTodayQueue } from "./actions";
import { todayVerdict } from "./verdict";

const books = overview as BooksOverview;
const now = new Date("2026-12-26T06:00:00Z");
const say = (b: Partial<BooksOverview>, gstNote: string | null = null) => todayVerdict({ firstName: "Asha", items: booksQueueItems({ ...books, ...b }, "acme", now), gstNote });

describe("the first line on Today", () => {
  it("never says on track while a customer's invoice is late", () => {
    expect(say({}).title).not.toMatch(/on track|all clear/i);
    expect(say({}).title).toBe("1 thing is late");
  });
  it("doesn't call something due today late", () => {
    expect(todayVerdict({ firstName: "Asha", items: [{ tone: "late", when: "Due today" }], gstNote: null }).title).toBe("1 thing is due today");
  });
  it("says on track when nothing is late", () => {
    expect(say({ receivable: { total: 100, count: 1, overdueTotal: 0, overdueCount: 0 } }).title).toBe("You're on track, Asha");
  });
  it("promises nothing while the books haven't answered", () => {
    const v = todayVerdict({ firstName: "Asha", items: [], gstNote: "GST dates can't load right now" });
    expect(`${v.title} ${v.line}`).not.toMatch(/on track|clear|nothing is late/i);
  });
});

describe("Today's list", () => {
  it("names late invoices as something to do, with the money left to Books", () => {
    const item = booksQueueItems(books, "acme", now).find((i) => i.id === "books:receivable")!;
    expect(item).toMatchObject({ title: "Collect a late invoice", tone: "late", href: "/books/acme" });
    expect(booksQueueItems(books, "acme", now).every((i) => i.amount === null)).toBe(true);
    expect(booksQueueItems({ ...books, receivable: { total: 9, count: 4, overdueTotal: 9, overdueCount: 3 } }, "acme", now)[0]!.title).toBe("Collect 3 late invoices");
  });
  it("uses plain names for our own GST dates too", () => {
    const deadline = { id: "d", companyId: "c", title: "GSTR-1 for December 2026", authority: "GSTN", frequency: "Monthly", dueDate: "2027-01-11", penaltyRisk: "", status: "upcoming" } as const;
    const items = buildTodayQueue({ companyQuery: "", deadlines: [deadline], invoices: [], transactions: [], documents: [], meetings: [], contractors: [] }, now);
    expect(items[0]!.title).toBe("Sales return for December (GSTR-1)");
  });
});
