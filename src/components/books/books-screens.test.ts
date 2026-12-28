import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BooksOverview } from "@/lib/books/client";
import { isChange } from "@/lib/books/forms";
import overview from "@/lib/books/contract/overview.json";
import { BooksGstScreen, BooksNotReady, BooksOverviewScreen } from "./books-screens";

const access = { startupId: "s", slug: "acme", name: "Acme", role: "owner" as const, linked: true, linkedOn: "2026-12-01" };
const props = (over: Partial<BooksOverview>, datesHref: string | null) => ({ access, datesHref, books: { ...(overview as unknown as BooksOverview), ...over } });
const show = (over: Partial<BooksOverview>, datesHref: string | null = null) => renderToStaticMarkup(createElement(BooksOverviewScreen, props(over, datesHref)));
const showGst = (over: Partial<BooksOverview>, datesHref: string | null = null) => renderToStaticMarkup(createElement(BooksGstScreen, props(over, datesHref)));
const count = (html: string, text: string) => html.split(text).length - 1;
const noGst = { gstin: null, gst: null, deadlines: [] };

describe("Books overview", () => {
  it("shows the GST to pay, and hides the GST box when MyCA sends none", () => {
    expect(show({})).toContain('href="/books/acme/gst"');
    const none = show({ gst: null });
    expect(none).not.toContain('href="/books/acme/gst"');
    expect(none).not.toContain("Not worked out");
    expect(none).toContain("You owe");
  });
  it("shows one first step to a new company, not a row of zeros", () => {
    const zero = { total: 0, count: 0, overdueTotal: 0, overdueCount: 0 };
    const html = show({ bank: null, receivable: zero, payable: { total: 0, count: 0 }, gst: null });
    expect(html).toContain("Record your first sale");
    const steps = [...html.matchAll(/\/books\/acme\/entry\/(\w+)/g)].map((m) => m[1]!);
    expect(steps).toEqual(["create_invoice", "import_bank"]);
    expect(steps.every(isChange)).toBe(true);
    expect(html).not.toContain("₹0");
    expect(html).not.toContain("Customers owe you");
    expect(show({})).not.toContain("Record your first sale");
  });
  it("leaves the dates to Deadlines, and lists them only for someone who can't open it", () => {
    expect(show({}, "/calendar?company=a")).toContain('href="/calendar?company=a"');
    expect(show({}, "/calendar?company=a")).not.toContain("Sales return for December");
    expect(show({})).toContain("Sales return for December (GSTR-1)");
    expect(showGst({}, "/calendar?company=a")).not.toContain("Sales return for December");
  });
  it("says test mode once, as a label by the title", () => {
    for (const html of [show({}), showGst({})]) expect(count(html, "Test mode")).toBe(1);
    expect(show({ providerMode: "live" })).not.toContain("Test mode");
  });
});

describe("the books of a company with no GST number", () => {
  it("says nothing about GST or empty return dates", () => {
    const html = show(noGst);
    expect(html).not.toContain("GST review");
    expect(html).not.toContain("Return dates");
  });
});

describe("the GST page of a company with no GST number", () => {
  it("says so in plain words, with no figures or return dates", () => {
    const html = showGst(noGst);
    expect(html).toContain("No GST number");
    expect(html).not.toContain("What you owe");
    expect(html).not.toContain("Return dates");
  });
});

describe("when Books can't open", () => {
  const screen = (state: "two_step" | "refused" | "down") => renderToStaticMarkup(createElement(BooksNotReady, { access, state, notice: null, retryHref: "/books/acme/gst" }));
  it("sends the person to two-step sign-in, with the way back", () => {
    expect(screen("two_step").replace(/<[^>]+>/g, "")).toContain("Set up two-step sign-in to open Books");
    expect(screen("two_step")).toContain('href="/account?back=%2Fbooks%2Facme%2Fgst#two-step"');
  });
  it("says a refusal is a refusal, and only silence is 'not answering'", () => {
    expect(screen("refused")).toContain("refused");
    expect(screen("refused")).not.toContain("answering");
    expect(screen("down")).toContain("answering");
  });
  it("calls it Books, not MyCA", () => {
    for (const s of ["two_step", "refused", "down"] as const) expect(screen(s)).not.toContain("MyCA");
  });
});
