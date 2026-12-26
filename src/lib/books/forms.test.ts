import { describe, expect, it } from "vitest";
import { buildArgs, CHANGE_FORMS, isChange, labelOf, type Line } from "./forms";
import { rupees, yearStart } from "./format";
import { BOOKS_PAGES, mayChange, pageOfChange } from "./names";

const line: Line = { description: "Files", hsn: "4802", qty: "10", unit: "NOS", rate: "45.50", gstRate: "18" };

describe("the forms for a change", () => {
  it("has one for every change on the list, on the page that may make it, and no other", () => {
    for (const [name, form] of Object.entries(CHANGE_FORMS)) expect(mayChange(form.page, name)).toBe(true);
    expect(Object.keys(CHANGE_FORMS).every((n) => pageOfChange(n) !== null)).toBe(true);
    expect(BOOKS_PAGES.every((p) => ["reports"].includes(p) || Object.values(CHANGE_FORMS).some((f) => f.page === p))).toBe(true);
    expect(Object.keys(CHANGE_FORMS)).toHaveLength(21);
    for (const name of ["lock_period", "constructor", "__proto__"]) expect(isChange(name)).toBe(false);
    expect(labelOf("lock_period")).toBe("Entry");
  });

  it("sends MyCA's own field names, numbers as numbers, and works out nothing", () => {
    expect(buildArgs("create_invoice", { partyName: " Kiran Stores ", partyGstin: "", date: "2026-12-27", paymentTermsDays: "" }, [line])).toEqual({
      ok: true,
      args: { partyName: "Kiran Stores", partyGstin: "", date: "2026-12-27", lines: [{ description: "Files", hsn: "4802", qty: 10, unit: "NOS", rate: 45.5, gstRate: 18 }] },
    });
    expect(buildArgs("create_quote", { partyName: "A", partyGstin: "", date: "2026-12-27", validDays: "15" }, [line])).toMatchObject({ args: { kind: "quote", validDays: 15 } });
    expect(buildArgs("record_receipt", { amount: "₹1,20,000.50", mode: "bank", date: "2026-12-27" }, [], { invoiceId: "INV-0001" })).toEqual({ ok: true, args: { invoiceId: "INV-0001", amount: 120000.5, mode: "bank", date: "2026-12-27" } });
    expect(buildArgs("exception_decide", { note: "It was cash" }, [], { id: "EXC-1" })).toEqual({ ok: true, args: { id: "EXC-1", decision: "resolve", note: "It was cash" } });
    expect(buildArgs("import_bank", { fileName: "dec.csv" }, [], { documentSha256: "ab" })).toEqual({ ok: true, args: { documentSha256: "ab", type: "csv", fileName: "dec.csv", post: "hold" } });
  });

  it("says which box needs attention", () => {
    expect(buildArgs("record_payment", { amount: "lots", mode: "bank", date: "2026-12-27" }, [], { billId: "B" })).toEqual({ ok: false, field: "amount", error: "Amount paid must be a number." });
    expect(buildArgs("record_payment", { amount: "", mode: "bank", date: "2026-12-27" }, [], { billId: "B" })).toMatchObject({ ok: false, field: "amount" });
    expect(buildArgs("create_invoice", { partyName: "A", date: "2026-12-27" }, [{ ...line, qty: "" }])).toMatchObject({ ok: false, error: "Line 1 needs a quantity." });
    expect(buildArgs("create_invoice", { partyName: "A", date: "2026-12-27" }, [])).toMatchObject({ ok: false });
    expect(buildArgs("attach_document", {}, [], { id: "BILL-1" })).toMatchObject({ ok: false, error: "Add the file first." });
  });
});

describe("figures and dates", () => {
  it("keeps paise and groups the Indian way", () => {
    expect([rupees(1234567), rupees(40.5), rupees(-590), rupees(0)]).toEqual(["₹12,34,567", "₹40.50", "−₹590", "₹0"]);
    expect([yearStart("2026-12-27"), yearStart("2026-03-31")]).toEqual(["2026-04-01", "2025-04-01"]);
  });
});
