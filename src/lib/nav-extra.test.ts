import { describe, expect, it } from "vitest";
import { extraPagesFor, resolveHref, visibleTo } from "./nav-extra";

describe("nav registry", () => {
  it("fills in the company slug", () => {
    expect(resolveHref("/x/{slug}?tab=a", "acme")).toBe("/x/acme?tab=a");
  });
  it("gates pages by audience", () => {
    expect(visibleTo(undefined, null)).toBe(true);
    expect(visibleTo("practice", null)).toBe(false);
    expect(visibleTo("practice", { orgKind: "practice", hasCompany: false })).toBe(true);
    expect(visibleTo("practice", { orgKind: "startup", hasCompany: true })).toBe(false);
    expect(visibleTo("client", { orgKind: null, hasCompany: true })).toBe(true);
    expect(visibleTo("client", { orgKind: "practice", hasCompany: false })).toBe(false);
  });
});

describe("company-only users", () => {
  const member = { orgKind: null, hasCompany: true, companyOnly: true };
  it("see only member pages", () => {
    expect(visibleTo("member", member)).toBe(true);
    expect(visibleTo(undefined, member)).toBe(false);
    expect(visibleTo("client", member)).toBe(false);
  });
  it("hide member pages from organisation users", () => {
    expect(visibleTo("member", { orgKind: "startup", hasCompany: true })).toBe(false);
  });
});

describe("personal portals", () => {
  it("show Investments only to investors and My equity only to holders", () => {
    const founder = { orgKind: "company", hasCompany: true };
    expect(visibleTo("investor", founder)).toBe(false);
    expect(visibleTo("holder", founder)).toBe(false);
    expect(visibleTo("investor", { orgKind: null, hasCompany: false, companyOnly: true, investor: true })).toBe(true);
    expect(visibleTo("holder", { orgKind: null, hasCompany: true, companyOnly: true, investor: true })).toBe(false);
    expect(visibleTo("holder", { ...founder, holder: true })).toBe(true);
  });
});

describe("books", () => {
  const on = { orgKind: "company", hasCompany: true, books: ["acme"] };
  it("show only for a company with books switched on that this person may open", () => {
    expect(extraPagesFor("books", "acme", on).map((p) => [p.label, p.href])).toEqual([
      ["Overview", "/books/acme"], ["Sales", "/books/acme/sales"], ["Purchases", "/books/acme/purchases"], ["Bank", "/books/acme/bank"], ["GST", "/books/acme/gst"], ["Reports", "/books/acme/reports"],
    ]);
    expect(extraPagesFor("books", "beta", on)).toEqual([]);
    expect(extraPagesFor("books", "acme", { orgKind: "company", hasCompany: true })).toEqual([]);
    expect(extraPagesFor("books", "acme", null)).toEqual([]);
  });
  it("show to a founder invited to one company", () => {
    expect(extraPagesFor("books", "acme", { orgKind: null, hasCompany: true, companyOnly: true, books: ["acme"] })).toHaveLength(6);
  });
  it("mark one page at a time as current", () => {
    const current = (path: string) => extraPagesFor("books", "acme", on).filter((p) => p.match(path)).map((p) => p.label);
    expect(current("/books/acme")).toEqual(["Overview"]);
    expect(current("/books/acme/gst")).toEqual(["GST"]);
    expect(current("/books/acme/sales/invoice/INV-0001")).toEqual(["Sales"]);
  });
});
