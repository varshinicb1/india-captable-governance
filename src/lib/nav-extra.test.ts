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
