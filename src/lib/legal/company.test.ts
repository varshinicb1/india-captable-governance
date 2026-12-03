import { describe, expect, it } from "vitest";
import { OPERATOR, REGISTERED_OFFICE_ONE_LINE, SUB_PROCESSORS } from "./company";
import { getSupplier } from "@/lib/billing/supplier";

describe("operator legal identity", () => {
  it("matches the registered office published on mldynamic.com", () => {
    expect(OPERATOR.legalName).toBe("M L Dynamic Solutions Private Limited");
    expect(REGISTERED_OFFICE_ONE_LINE).toContain("Gowra Fountainhead");
    expect(REGISTERED_OFFICE_ONE_LINE).toContain("Hyderabad, Telangana 500081");
    expect(OPERATOR.registeredOffice.stateCode).toBe("36");
  });

  it("uses mldynamic.com mailboxes, never the old placeholder domain", () => {
    for (const email of Object.values(OPERATOR.emails)) {
      expect(email).toMatch(/@mldynamic\.com$/);
    }
  });

  it("lists every outside service the server talks to", () => {
    const names = SUB_PROCESSORS.map((p) => p.name).join(" ");
    for (const n of ["Cloudflare", "Neon", "Razorpay", "Resend", "Google"]) expect(names).toContain(n);
  });
});

describe("default invoice seller", () => {
  it("is the operator in Telangana when no supplier env is set", () => {
    const saved = { ...process.env };
    delete process.env.BILLING_SUPPLIER_NAME;
    delete process.env.BILLING_SUPPLIER_GSTIN;
    delete process.env.BILLING_SUPPLIER_STATE_CODE;
    delete process.env.BILLING_SUPPLIER_ADDRESS;
    try {
      const s = getSupplier();
      expect(s.name).toBe(OPERATOR.legalName);
      expect(s.stateCode).toBe("36");
      expect(s.address).toBe(REGISTERED_OFFICE_ONE_LINE);
    } finally {
      process.env = saved;
    }
  });
});
