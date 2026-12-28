import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeMyca, newLinkKeyPem } from "@/test/fake-myca";
import { forgetSessions } from "./daily";
import release2 from "./contract/release-2.json";
import { prepareEntry } from "./entry";
import { buildArgs } from "./forms";
import { publicJwks } from "./pass";

const fake = new FakeMyca(publicJwks);
const who = { person: { userId: "u1", name: "Kavya Rao", email: "k@example.test", mfa: false }, company: "c1", role: "owner" as const };

beforeAll(async () => {
  await fake.start();
  vi.stubEnv("MYCA_API_URL", fake.url);
  vi.stubEnv("MYCA_LINK_PRIVATE_KEY", newLinkKeyPem());
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.stop();
});
beforeEach(async () => {
  fake.reset();
  await forgetSessions();
  fake.links.set("c1", "33333333-3333-4333-8333-333333333333");
  fake.consented.add("u1");
});
const ready = async (...a: Parameters<typeof prepareEntry> extends [unknown, ...infer R] ? R : never) => {
  const r = await prepareEntry(who, ...a);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.data;
};

describe("opening a change from a row", () => {
  it("fills in what the row decides, from MyCA and not from the address", async () => {
    expect(await ready("record_receipt", "INV-0001")).toMatchObject({ about: "INV-0001 to Kaveri Stationers, ₹11,800", fixed: { invoiceId: "INV-0001" }, values: { amount: "6210" } });
    expect(await ready("record_payment", "BILL-0001")).toMatchObject({ about: "Bill 118 from Kaveri Papers, ₹11,800", fixed: { billId: "BILL-0001" }, values: { amount: "6800" } });
    expect(await ready("match_bank_line", "BL-000006", "INV-0002")).toMatchObject({ fixed: { lineId: "BL-000006", kind: "receipt", partyName: "Kiran Stores", invoiceId: "INV-0002" } });
    expect((await ready("exception_decide", "EXC-000001")).fixed).toEqual({ id: "EXC-000001" });
    expect((await ready("post_expense")).choices.head).toHaveLength(20);
    expect((await ready("record_transfer")).choices.fromAccount).toHaveLength(2);
  });

  it("won't open for a row that isn't there, or a match MyCA didn't suggest", async () => {
    expect(await prepareEntry(who, "record_payment", "BILL-9999")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await prepareEntry(who, "match_bank_line", "BL-000006", "INV-0009")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await prepareEntry(who, "record_receipt")).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("offers every way to settle money that went out, with the choices from the books", async () => {
    const e = await ready("match_bank_line", "BL-000005");
    expect(e.about).toContain("₹118 out");
    expect(e.fixed).toEqual({ lineId: "BL-000005" });
    expect(e.choices.kind!.map((c) => c.value)).toEqual(["payment", "expense", "charge", "interest", "transfer", "ignore"]);
    expect(e.choices.billId).toEqual([{ value: "BILL-0001", label: "Bill 118 from Kaveri Papers, ₹6,800 left to pay" }]);
    expect(e.choices.head).toHaveLength(20);
    // The line's own account can't be the other side of a transfer.
    expect(e.choices.otherAccount!.map((c) => c.value)).toEqual(["1001"]);
  });

  it("offers the open invoices for money that came in, each with its customer", async () => {
    const e = await ready("match_bank_line", "BL-000001");
    expect(e.choices.kind!.map((c) => c.value)).toEqual(["receipt", "interest", "transfer", "ignore"]);
    const first = e.choices.invoiceId!.find((c) => c.value === "INV-0001");
    expect(first).toMatchObject({ also: { partyName: "Kaveri Stationers" } });
    expect(e.choices.invoiceId!.map((c) => c.value)).not.toContain("INV-0002"); // paid
    expect(e.choices.invoiceId!.map((c) => c.value)).not.toContain("INV-0003"); // cancelled
  });

  it("leaves out a way whose choices this person can't see, instead of failing", async () => {
    fake.answers.set("list_bills", { nonsense: true });
    const e = await ready("match_bank_line", "BL-000005");
    expect(e.choices.kind!.map((c) => c.value)).not.toContain("payment");
    expect(e.choices.kind!.map((c) => c.value)).toContain("ignore");
  });

  it("ticks off a reminder by its own words", async () => {
    expect(await ready("complete_reminder", "REM-0001")).toMatchObject({ about: "Send December bills to Dev", fixed: { id: "REM-0001" } });
    expect(await prepareEntry(who, "complete_reminder", "REM-9999")).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("asks for the state again when a quote for a buyer with no GSTIN becomes an invoice", async () => {
    const quote = (gstin: string) => {
      const q = structuredClone((release2.reads as { quote_document: { buyer: { gstin: string }; placeOfSupply: { code: string } } }).quote_document);
      q.buyer.gstin = gstin;
      q.placeOfSupply.code = "27";
      fake.answers.set("quote_document", q);
    };
    quote("");
    const open = await ready("convert_quote", "QT-0001");
    expect(buildArgs("convert_quote", { ...open.values, date: "2026-12-27" }, [], open.fixed)).toMatchObject({ ok: true, args: { partyState: "27" } });
    quote("29AAACT9087Q1Z9");
    const known = await ready("convert_quote", "QT-0001");
    const built = buildArgs("convert_quote", { ...known.values, date: "2026-12-27" }, [], known.fixed);
    expect(built.ok && built.args).not.toHaveProperty("partyState");
  });

  it("asks MyCA for nothing when a blank form needs nothing", async () => {
    expect(await ready("create_invoice")).toMatchObject({ about: null, fixed: {} });
    expect(fake.calls).toEqual([]);
  });

  it("offers owner's money on a bank line only where MyCA does, and never to staff", async () => {
    fake.answers.set("bank_reconciliation", release2.openBankLines);
    const into = await ready("match_bank_line", "BL-000003");
    expect(into.choices.kind!.map((c) => c.value)).toContain("owner");
    expect(into.choices.ownerKind!.map((c) => c.value)).toEqual(["in", "loan"]);
    expect((await ready("match_bank_line", "BL-000004")).choices.ownerKind!.map((c) => c.value)).toEqual(["out"]);
    const staff = await prepareEntry({ ...who, role: "staff" }, "match_bank_line", "BL-000003");
    expect(staff.ok && staff.data.choices.kind!.map((c) => c.value)).not.toContain("owner");
    fake.answers.delete("bank_reconciliation");
    expect((await ready("match_bank_line", "BL-000005")).choices.kind!.map((c) => c.value)).not.toContain("owner");
  });

  it("sends one bill for a suggestion that names several", async () => {
    const lines = structuredClone(release2.openBankLines);
    const line = lines.lines.find((l) => l.id === "BL-000002")!;
    (line.suggestions[0] as { billIds?: string[] }).billIds = ["BILL-0001", "BILL-0002"];
    fake.answers.set("bank_reconciliation", lines);
    expect((await ready("match_bank_line", "BL-000002", "BILL-0002")).fixed).toEqual({ lineId: "BL-000002", kind: "payment", billId: "BILL-0002" });
  });

  it("opens a correction with what the entry says now, by the account names MyCA takes", async () => {
    expect(await ready("correct_owner_entry", "OM-0005")).toMatchObject({ about: "The owner put in ₹100, Cash, 26 Dec 2026", fixed: { id: "OM-0005" }, values: { of: "money", amount: "100", date: "2026-12-26", kind: "in", paidBy: "cash", note: "" } });
    expect(await ready("correct_owner_entry", "OB-0003")).toMatchObject({ values: { of: "opening", amount: "120000", date: "2026-04-01", account: "bank" } });
    expect((await ready("record_owner_money")).choices.paidBy!.map((c) => c.value)).toEqual(["cash", "bank"]);
    // Already corrected, or booked from a bank line: MyCA takes no correction.
    expect(await prepareEntry(who, "correct_owner_entry", "OM-0001")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    const answer = structuredClone(release2.reads.list_owner_entries);
    Object.assign(answer.entries.at(-1)!, { source: "bank_line" });
    fake.answers.set("list_owner_entries", answer);
    expect(await prepareEntry(who, "correct_owner_entry", "OM-0005")).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("lets only an accountant mark entries as checked, one or all that wait", async () => {
    const ca = { ...who, role: "accountant" as const };
    expect(await prepareEntry(ca, "check_owner_entries", "OM-0005")).toMatchObject({ ok: true, data: { fixed: { id: "OM-0005" } } });
    expect(await prepareEntry(ca, "check_owner_entries", "all")).toMatchObject({ ok: true, data: { about: "1 entry waiting for your check", fixed: { id: "all" } } });
    expect(await prepareEntry(ca, "check_owner_entries", "OM-0002")).toMatchObject({ ok: false, code: "NOT_FOUND" }); // checked already
    expect(await prepareEntry(who, "check_owner_entries", "all")).toMatchObject({ ok: false, status: 403 });
  });

  it("asks MyCA nothing when this person's role can't make the change", async () => {
    const staff = { ...who, role: "staff" as const };
    for (const name of ["record_opening_balance", "record_owner_money", "correct_owner_entry", "check_owner_entries", "set_business_address"] as const) {
      expect([name, await prepareEntry(staff, name, "OM-0005")]).toMatchObject([name, { ok: false, status: 403 }]);
    }
    expect(await prepareEntry({ ...who, role: "accountant" }, "set_business_address")).toMatchObject({ ok: false, status: 403 });
    expect(fake.calls).toEqual([]);
  });
});
