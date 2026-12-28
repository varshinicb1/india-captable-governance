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
    expect(Object.keys(CHANGE_FORMS)).toHaveLength(27);
    for (const name of ["lock_period", "constructor", "__proto__"]) expect(isChange(name)).toBe(false);
    expect(labelOf("lock_period")).toBe("Entry");
  });

  it("sends MyCA's own field names, numbers as numbers, and works out nothing", () => {
    expect(buildArgs("create_invoice", { partyName: " Kiran Stores ", partyGstin: "", partyState: "36", date: "2026-12-27", paymentTermsDays: "" }, [line])).toEqual({
      ok: true,
      args: { partyName: "Kiran Stores", partyGstin: "", partyState: "36", date: "2026-12-27", lines: [{ description: "Files", hsn: "4802", qty: 10, unit: "NOS", rate: 45.5, gstRate: 18 }] },
    });
    expect(buildArgs("create_quote", { partyName: "A", partyGstin: "", partyState: "36", date: "2026-12-27", validDays: "15" }, [line])).toMatchObject({ args: { kind: "quote", validDays: 15 } });
    expect(buildArgs("record_receipt", { amount: "₹1,20,000.50", mode: "bank", date: "2026-12-27" }, [], { invoiceId: "INV-0001" })).toEqual({ ok: true, args: { invoiceId: "INV-0001", amount: 120000.5, mode: "bank", date: "2026-12-27" } });
    expect(buildArgs("exception_decide", { note: "It was cash" }, [], { id: "EXC-1" })).toEqual({ ok: true, args: { id: "EXC-1", decision: "resolve", note: "It was cash" } });
    expect(buildArgs("import_bank", { fileName: "dec.csv" }, [], { documentSha256: "ab" })).toEqual({ ok: true, args: { documentSha256: "ab", type: "csv", fileName: "dec.csv", post: "hold" } });
  });

  it("says which box needs attention", () => {
    expect(buildArgs("record_payment", { amount: "lots", mode: "bank", date: "2026-12-27" }, [], { billId: "B" })).toEqual({ ok: false, field: "amount", error: "Amount paid must be a number." });
    expect(buildArgs("record_payment", { amount: "", mode: "bank", date: "2026-12-27" }, [], { billId: "B" })).toMatchObject({ ok: false, field: "amount" });
    expect(buildArgs("create_invoice", { partyName: "A", partyState: "36", date: "2026-12-27" }, [{ ...line, qty: "" }])).toMatchObject({ ok: false, error: "Line 1 needs a quantity." });
    expect(buildArgs("create_invoice", { partyName: "A", partyState: "36", date: "2026-12-27" }, [])).toMatchObject({ ok: false });
    expect(buildArgs("attach_document", {}, [], { id: "BILL-1" })).toMatchObject({ ok: false, error: "Add the file first." });
  });
});

describe("figures and dates", () => {
  it("keeps paise and groups the Indian way", () => {
    expect([rupees(1234567), rupees(40.5), rupees(-590), rupees(0)]).toEqual(["₹12,34,567", "₹40.50", "−₹590", "₹0"]);
    expect([yearStart("2026-12-27"), yearStart("2026-03-31")]).toEqual(["2026-04-01", "2025-04-01"]);
  });

  const bill = { partyName: "Ravi", date: "2026-12-27", startDate: "2026-12-27", validDays: "15", supplierInvoiceNo: "7" };
  it("asks for the other side's state only when there is no GSTIN, on every sale and bill", () => {
    for (const name of ["create_invoice", "create_purchase", "create_quote", "add_recurring"] as const) {
      expect(buildArgs(name, { ...bill, partyGstin: "", partyState: "27" }, [line])).toMatchObject({ ok: true, args: { partyGstin: "", partyState: "27" } });
      expect(buildArgs(name, { ...bill, partyGstin: "" }, [line])).toMatchObject({ ok: false, field: "partyState" });
      const registered = buildArgs(name, { ...bill, partyGstin: "29AAACT9087Q1Z9", partyState: "27" }, [line]);
      expect(registered.ok && registered.args).not.toHaveProperty("partyState");
    }
  });
  it("sends only what the chosen way to settle a bank line needs", () => {
    const fixed = { lineId: "BL-1" };
    const all = { billId: "BILL-1", head: "5100", otherAccount: "1001", note: "Personal" };
    const args = (kind: string) => buildArgs("match_bank_line", { ...all, kind }, [], fixed);
    expect(args("payment")).toEqual({ ok: true, args: { lineId: "BL-1", kind: "payment", billId: "BILL-1" } });
    expect(args("expense")).toEqual({ ok: true, args: { lineId: "BL-1", kind: "expense", head: "5100" } });
    expect(args("charge")).toEqual({ ok: true, args: { lineId: "BL-1", kind: "charge" } });
    expect(args("interest")).toEqual({ ok: true, args: { lineId: "BL-1", kind: "interest" } });
    expect(args("transfer")).toEqual({ ok: true, args: { lineId: "BL-1", kind: "transfer", otherAccount: "1001" } });
    expect(args("ignore")).toEqual({ ok: true, args: { lineId: "BL-1", kind: "ignore", note: "Personal" } });
    expect(buildArgs("match_bank_line", { kind: "ignore" }, [], fixed)).toMatchObject({ ok: false, field: "note" });
    expect(buildArgs("match_bank_line", {}, [], fixed)).toMatchObject({ ok: false, field: "kind" });
    expect(buildArgs("match_bank_line", {}, [], { lineId: "BL-1", kind: "receipt", partyName: "Kiran", invoiceId: "INV-2" })).toEqual({ ok: true, args: { lineId: "BL-1", kind: "receipt", partyName: "Kiran", invoiceId: "INV-2" } });
  });
  it("sends owner's money and a starting balance in MyCA's words", () => {
    expect(buildArgs("record_owner_money", { kind: "loan", amount: "20,000", paidBy: "bank", date: "2026-12-12", note: "" })).toEqual({ ok: true, args: { kind: "loan", amount: 20000, paidBy: "bank", date: "2026-12-12" } });
    expect(buildArgs("record_opening_balance", { account: "cash", amount: "10000", date: "2026-04-01" })).toEqual({ ok: true, args: { account: "cash", amount: 10000, date: "2026-04-01" } });
    expect(buildArgs("match_bank_line", { kind: "owner", ownerKind: "loan" }, [], { lineId: "BL-1" })).toEqual({ ok: true, args: { lineId: "BL-1", kind: "owner", ownerKind: "loan" } });
    expect(buildArgs("match_bank_line", { kind: "owner" }, [], { lineId: "BL-1" })).toMatchObject({ ok: false, field: "ownerKind" });
  });
  it("sends only what a correction changes, and refuses one that changes nothing", () => {
    const was = { of: "money", amount: "50000", date: "2026-12-07", kind: "in", paidBy: "bank", note: "Capital" };
    const fix = (now: object) => buildArgs("correct_owner_entry", { ...was, ...now }, [], { id: "OM-0001" }, was);
    expect(fix({ amount: "55,000" })).toEqual({ ok: true, args: { id: "OM-0001", amount: 55000 } });
    expect(fix({ note: "" })).toEqual({ ok: true, args: { id: "OM-0001", note: "" } });
    expect(fix({ kind: "loan", paidBy: "cash" })).toEqual({ ok: true, args: { id: "OM-0001", kind: "loan", paidBy: "cash" } });
    expect(fix({ amount: "50,000.00" })).toEqual({ ok: false, error: "Nothing has changed yet. Change what was wrong first." });
    expect(fix({ amount: "" })).toMatchObject({ ok: false, field: "amount" });
    const opening = { of: "opening", amount: "100000", date: "2026-04-01", account: "bank" };
    expect(buildArgs("correct_owner_entry", { ...opening, account: "cash" }, [], { id: "OB-0001" }, opening)).toEqual({ ok: true, args: { id: "OB-0001", account: "cash" } });
  });
  it("needs a real PIN code with the address on invoices", () => {
    expect(buildArgs("set_business_address", { address: "12 MG Road", city: "Hyderabad", pin: "500 001" })).toEqual({ ok: true, args: { address: "12 MG Road", city: "Hyderabad", pin: "500001" } });
    expect(buildArgs("set_business_address", { address: "12 MG Road", pin: "5000" })).toEqual({ ok: false, field: "pin", error: "PIN code must be 6 digits." });
    expect(buildArgs("set_business_address", { address: "12 MG Road", pin: "" })).toMatchObject({ ok: false, field: "pin" });
  });
});
