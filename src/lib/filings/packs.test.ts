import { describe, expect, it } from "vitest";
import type { LedgerEvent, StakeholderProfile } from "@/lib/registers/registers";
import { addDays, buildFilingPacks, packTableCsv, renderPackText, type FilingInstrument } from "./packs";

let n = 0;
const ev = (e: Partial<LedgerEvent> & Pick<LedgerEvent, "eventType" | "eventDate" | "holder" | "quantity">): LedgerEvent => ({
  id: `e${++n}`,
  instrumentId: null,
  kind: "ccps",
  series: "Series A CCPS",
  counterparty: null,
  pricePerUnit: 200,
  amountInr: e.quantity * 200,
  source: "manual",
  batchId: null,
  notes: null,
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, n)),
  ...e,
});
const person = (name: string, o: Partial<StakeholderProfile> = {}): StakeholderProfile => ({
  name,
  holderType: "investor",
  category: "body_corporate",
  email: null,
  pan: "AAAFL1234Q",
  address: "Somewhere",
  nationality: "India",
  residentStatus: "resident",
  fatherOrSpouseName: null,
  occupation: null,
  folio: null,
  ...o,
});
const company = { name: "Acme Pvt Ltd", cin: "U72900KA2022PTC123456", faceValueInr: 10, authorisedShares: 10_000_000, city: "Bengaluru", state: "Karnataka" };
const instruments: FilingInstrument[] = [
  { holder: "Asha", holderType: "founder", kind: "equity", series: "Equity", shares: 4_000_000, conversionRatio: 1 },
  { holder: "Lotus Fund", holderType: "investor", kind: "ccps", series: "Series A CCPS", shares: 500_000, conversionRatio: 1 },
  { holder: "Local Angels", holderType: "investor", kind: "ccps", series: "Series A CCPS", shares: 100_000, conversionRatio: 1 },
];

describe("buildFilingPacks", () => {
  const events = [
    ev({ eventType: "opening_balance", eventDate: "2021-04-01", holder: "Asha", kind: "equity", series: "Equity", quantity: 4_000_000, pricePerUnit: 10 }),
    ev({ eventType: "allotment", eventDate: "2026-11-18", holder: "Lotus Fund", quantity: 500_000 }),
    ev({ eventType: "allotment", eventDate: "2026-11-18", holder: "Local Angels", quantity: 100_000 }),
  ];
  const stakeholders = [
    person("Asha", { category: "individual", holderType: "founder" }),
    person("Lotus Fund", { residentStatus: "non_resident", nationality: "Singapore", pan: null }),
    person("Local Angels"),
  ];

  it("raises PAS-3, MGT-14, FC-GPR and FLA for a recent round with a foreign investor", () => {
    const packs = buildFilingPacks({ company, events, instruments, stakeholders, today: "2026-12-02" });
    const forms = packs.map((p) => p.form).sort();
    expect(forms).toEqual(["FC-GPR", "FLA", "MGT-14", "PAS-3"]);
    const pas3 = packs.find((p) => p.form === "PAS-3")!;
    // Private placement: 15 days from the 18 Nov allotment (s.42(8): "within fifteen days from the date of the allotment"), not the 30 days for other allotments.
    expect(pas3.dueDate).toBe("2026-12-03");
    expect(pas3.daysLeft).toBe(1);
    expect(pas3.urgency).toBe("due_soon");
    expect(pas3.dueRule).toContain("15 days");
    expect(pas3.table!.rows).toHaveLength(2);
    expect(pas3.fields.find((f) => f.label === "Premium per share")!.value).toBe("₹190");
    expect(pas3.checks.some((c) => c.text.includes("Lotus Fund: PAN missing"))).toBe(true);
    const fcgpr = packs.find((p) => p.form === "FC-GPR")!;
    expect(fcgpr.table!.rows).toEqual([["Lotus Fund", "Singapore", "Series A CCPS", 500_000, 200, 100_000_000]]);
    expect(fcgpr.fields.find((f) => f.label === "Post-issue foreign holding")!.value).toBe("10.87% of issued capital (as converted)");
    expect(packs.find((p) => p.form === "FLA")!.dueDate).toBe("2027-07-15");
    // Founder subscription in 2021 is historical: no pack.
    expect(packs.some((p) => p.triggerDate === "2021-04-01")).toBe(false);
  });

  it("tracks due dates and filed status", () => {
    const packs = buildFilingPacks({
      company,
      events,
      instruments,
      stakeholders,
      today: "2026-11-30",
      statuses: [{ packKey: "MGT-14:2026-11-18", status: "filed", srn: "AB1234567", filedOn: "2026-12-01" }],
    });
    expect(packs.find((p) => p.form === "PAS-3")!.urgency).toBe("due_soon");
    const mgt = packs.find((p) => p.form === "MGT-14")!;
    expect(mgt).toMatchObject({ status: "filed", urgency: "done", srn: "AB1234567" });
    const late = buildFilingPacks({ company, events, instruments, stakeholders, today: addDays("2026-11-18", 16) });
    expect(late.find((p) => p.form === "PAS-3")!.urgency).toBe("overdue");
  });

  it("blocks on authorised capital and flags discounted issues", () => {
    const packs = buildFilingPacks({
      company: { ...company, authorisedShares: 4_200_000 },
      events: [...events, ev({ eventType: "allotment", eventDate: "2026-11-20", holder: "Cheap", kind: "equity", series: "Equity", quantity: 10, pricePerUnit: 5 })],
      instruments,
      stakeholders,
      today: "2026-12-02",
    });
    const sh7 = packs[0]!;
    expect(sh7.form).toBe("SH-7");
    expect(sh7.urgency).toBe("blocked");
    const pas3 = packs.find((p) => p.key === "PAS-3:2026-11-20")!;
    expect(pas3.checks.some((c) => c.level === "error" && c.text.includes("below face value"))).toBe(true);
  });

  it("raises FC-TRS only for resident/non-resident transfers", () => {
    const transfer = [
      ev({ eventType: "transfer_out", eventDate: "2026-11-25", holder: "Local Angels", counterparty: "Lotus Fund", quantity: 1000, batchId: "t1", pricePerUnit: 220, amountInr: 220_000 }),
      ev({ eventType: "transfer_in", eventDate: "2026-11-25", holder: "Lotus Fund", counterparty: "Local Angels", quantity: 1000, batchId: "t1", pricePerUnit: 220, amountInr: 220_000 }),
    ];
    const packs = buildFilingPacks({ company, events: transfer, instruments, stakeholders, today: "2026-12-02" });
    const trs = packs.find((p) => p.form === "FC-TRS")!;
    expect(trs.dueDate).toBe("2027-01-24");
    expect(trs.fields.find((f) => f.label === "Filed by")!.value).toContain("Local Angels");
    expect(trs.fields.find((f) => f.label === "Stamp duty on SH-4 (0.015%)")!.value).toBe("₹33");
    const text = renderPackText(trs, company);
    expect(text).toContain("FC-TRS");
    expect(packTableCsv(packs.find((p) => p.form === "FLA")!)).toContain("Lotus Fund");
  });
});
