import { describe, expect, it, vi } from "vitest";

// Not registered under GST (the real position on 5 Dec 2026): nothing may be charged or shown as GST.
vi.hoisted(() => {
  delete process.env.NEXT_PUBLIC_COMPANY_GSTIN;
  delete process.env.BILLING_SUPPLIER_GSTIN;
});

import { gstPaise, periodPricePaise } from "./catalog";
import { taxFromInclusive, taxOnTop } from "./gst";
import { getSupplier } from "./supplier";
import { gstOn } from "@/lib/esign/wallet/prices";
import { COMPANY, GST_REGISTERED } from "@/lib/legal/company";

describe("selling without GST registration", () => {
  it("knows the company is not registered and names the Grievance Officer", () => {
    expect(GST_REGISTERED).toBe(false);
    expect(getSupplier()).toMatchObject({ registered: false, gstin: null });
    expect(COMPANY.grievanceOfficer).toBe("Varshini CB");
  });

  it("adds no GST to plan prices or signing top-ups", () => {
    expect(gstPaise(periodPricePaise("starter"))).toBe(0);
    expect(gstOn(1_000_00)).toBe(0);
  });

  it("invoices the whole amount as the price, with no tax lines", () => {
    expect(taxFromInclusive(399_00, "36", "29", false)).toMatchObject({ taxablePaise: 399_00, igstPaise: 0, cgstPaise: 0, sgstPaise: 0, totalPaise: 399_00 });
    expect(taxOnTop(500_00, "36", "36", false)).toMatchObject({ taxablePaise: 500_00, cgstPaise: 0, sgstPaise: 0, totalPaise: 500_00 });
  });

  it("still splits GST correctly once registered", () => {
    expect(taxFromInclusive(470_82, "36", "29")).toMatchObject({ taxablePaise: 399_00, igstPaise: 71_82 });
  });
});
