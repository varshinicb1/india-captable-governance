import { describe, expect, it } from "vitest";
import { buildRegisters, membersCsv, type LedgerEvent, type RegisterInstrument, type StakeholderProfile } from "./registers";

let n = 0;
const ev = (e: Partial<LedgerEvent> & Pick<LedgerEvent, "eventType" | "eventDate" | "holder" | "quantity">): LedgerEvent => ({
  id: `e${++n}`,
  instrumentId: null,
  kind: "equity",
  series: "Equity",
  counterparty: null,
  pricePerUnit: 10,
  amountInr: e.quantity * 10,
  source: "manual",
  batchId: null,
  notes: null,
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, n)),
  ...e,
});

const inst = (i: Partial<RegisterInstrument> & Pick<RegisterInstrument, "id" | "holder" | "kind" | "shares">): RegisterInstrument => ({
  holderType: "founder",
  series: "Equity",
  vestedShares: i.shares,
  investedInr: 0,
  strikeInr: 0,
  interestPct: 0,
  discountPct: 0,
  capInr: 0,
  conversionRatio: 1,
  issueDate: null,
  ...i,
});

const profile = (name: string, o: Partial<StakeholderProfile> = {}): StakeholderProfile => ({
  name,
  holderType: "founder",
  category: "individual",
  email: null,
  pan: "ABCPR1234K",
  address: "Bengaluru",
  nationality: "India",
  residentStatus: "resident",
  fatherOrSpouseName: "S Rao",
  occupation: null,
  folio: null,
  ...o,
});

const company = { name: "Acme Pvt Ltd", cin: "U00000KA2021PTC000001", faceValueInr: 10 };

describe("buildRegisters", () => {
  it("numbers shares per class and moves distinctive numbers on transfer", () => {
    const events = [
      ev({ instrumentId: "a", eventType: "opening_balance", eventDate: "2021-04-01", holder: "Asha", quantity: 1000 }),
      ev({ instrumentId: "b", eventType: "opening_balance", eventDate: "2021-04-01", holder: "Vikram", quantity: 500 }),
      ev({ instrumentId: "c", eventType: "allotment", eventDate: "2026-11-18", holder: "Lotus Fund", kind: "ccps", series: "Series A CCPS", quantity: 200, pricePerUnit: 200 }),
      ev({ instrumentId: "a", eventType: "transfer_out", eventDate: "2026-11-20", holder: "Asha", counterparty: "Meera", quantity: 300, batchId: "t1" }),
      ev({ instrumentId: "d", eventType: "transfer_in", eventDate: "2026-11-20", holder: "Meera", counterparty: "Asha", quantity: 300, batchId: "t1" }),
    ];
    const instruments = [
      inst({ id: "a", holder: "Asha", kind: "equity", shares: 700 }),
      inst({ id: "b", holder: "Vikram", kind: "equity", shares: 500 }),
      inst({ id: "c", holder: "Lotus Fund", kind: "ccps", series: "Series A CCPS", shares: 200, holderType: "investor" }),
      inst({ id: "d", holder: "Meera", kind: "equity", shares: 300 }),
    ];
    const r = buildRegisters({
      company,
      events,
      instruments,
      stakeholders: [profile("Asha"), profile("Vikram"), profile("Lotus Fund", { residentStatus: "non_resident", category: "body_corporate", pan: null }), profile("Meera")],
    });

    const asha = r.members.find((m) => m.name === "Asha")!;
    expect(asha.holdings).toEqual([{ kind: "equity", series: "Equity", shares: 700, nominalValueInr: 7000, distinctive: "301–1000" }]);
    expect(r.members.find((m) => m.name === "Vikram")!.holdings[0]!.distinctive).toBe("1001–1500");
    expect(r.members.find((m) => m.name === "Meera")!.holdings[0]!.distinctive).toBe("1–300");
    // Preference shares have their own numbering.
    expect(r.members.find((m) => m.name === "Lotus Fund")!.holdings[0]!.distinctive).toBe("1–200");
    expect(r.allotments.find((a) => a.allottee === "Lotus Fund")!.premiumPerUnit).toBe(190);
    expect(r.transfers).toHaveLength(1);
    expect(r.transfers[0]).toMatchObject({ transferor: "Asha", transferee: "Meera", distinctive: "1–300", crossBorder: false });
    expect(r.reconciliation).toEqual([]);
    expect(r.gaps).toEqual([{ holder: "Lotus Fund", missing: ["PAN"] }]);
    expect(asha.history.map((h) => h.balance)).toEqual([1000, 700]);
    expect(membersCsv(r)).toContain("Register of members (Form MGT-1)");
  });

  it("marks members who sold out as ceased and keeps their history", () => {
    const events = [
      ev({ eventType: "allotment", eventDate: "2022-01-01", holder: "Angel", quantity: 100 }),
      ev({ eventType: "transfer_out", eventDate: "2025-06-01", holder: "Angel", counterparty: "Fund", quantity: 100, batchId: "x" }),
      ev({ eventType: "transfer_in", eventDate: "2025-06-01", holder: "Fund", counterparty: "Angel", quantity: 100, batchId: "x" }),
    ];
    const r = buildRegisters({ company, events, instruments: [], stakeholders: [] });
    const angel = r.members.find((m) => m.name === "Angel")!;
    expect(angel.ceasedOn).toBe("2025-06-01");
    expect(angel.totalShares).toBe(0);
    expect(r.members.find((m) => m.name === "Fund")!.holdings[0]!.distinctive).toBe("1–100");
  });

  it("builds the SH-6 option register and flags ledger drift", () => {
    const events = [
      ev({ instrumentId: "g", eventType: "grant", eventDate: "2025-01-15", holder: "Kiran", kind: "esop_grant", series: "ESOP 2024", quantity: 1000 }),
      ev({ instrumentId: "g", eventType: "reduction", eventDate: "2026-02-01", holder: "Kiran", kind: "esop_grant", series: "ESOP 2024", quantity: 200 }),
      ev({ instrumentId: "p", eventType: "pool_created", eventDate: "2024-04-01", holder: "Pool", kind: "esop_pool", series: "ESOP 2024", quantity: 5000 }),
    ];
    const instruments = [
      inst({ id: "g", holder: "Kiran", kind: "esop_grant", series: "ESOP 2024", shares: 800, vestedShares: 300, strikeInr: 10, holderType: "employee" }),
      inst({ id: "p", holder: "Pool", kind: "esop_pool", series: "ESOP 2024", shares: 4000, holderType: "pool" }),
    ];
    const r = buildRegisters({ company, events, instruments, stakeholders: [] });
    expect(r.esop.grants[0]).toMatchObject({ grantee: "Kiran", granted: 1000, lapsed: 200, vested: 300, unvested: 500, outstanding: 800, grantDate: "2025-01-15" });
    expect(r.esop.schemes[0]).toMatchObject({ scheme: "ESOP 2024", poolUnallocated: 4000, granted: 1000 });
    // Pool shows 5000 in the ledger but 4000 on the cap table.
    expect(r.reconciliation).toEqual([{ instrumentId: "p", holder: "Pool", series: "ESOP 2024", ledger: 5000, capTable: 4000 }]);
    expect(r.members).toEqual([]);
  });
});
