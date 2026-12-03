import { describe, expect, it } from "vitest";
import { sealFor } from "./seal";

describe("seal by document type", () => {
  it("seals share certificates and resolutions", () => {
    expect(sealFor("cs-share-certificate")).toBe(true);
    expect(sealFor("br-allotment", "board")).toBe(true);
    expect(sealFor("sr-esop-plan", "shareholders")).toBe(true);
    expect(sealFor("cs-board-esop")).toBe(true);
  });
  it("never seals payroll, HR letters or policies", () => {
    expect(sealFor("payslip", "people")).toBe(false);
    expect(sealFor("full-and-final", "people")).toBe(false);
    expect(sealFor("hr-offer-letter")).toBe(false);
    expect(sealFor("posh-policy", "policies")).toBe(false);
  });
  it("leaves agreements to the letterhead setting", () => {
    expect(sealFor("nda-mutual", "agreements")).toBeUndefined();
  });
});
