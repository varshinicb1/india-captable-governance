import { describe, expect, it } from "vitest";
import { resolveHref, visibleTo } from "./nav-extra";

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
