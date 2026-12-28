import { describe, expect, it } from "vitest";
import { ANSWERS } from "./answers";
import examples from "./contract/release-2.json";

describe("MyCA's answers", () => {
  it("reads every one of the contract's examples, and there is one for each name", () => {
    expect(Object.keys(ANSWERS).sort()).toEqual(Object.keys(examples.reads).sort());
    for (const [name, schema] of Object.entries(ANSWERS)) {
      const r = schema.safeParse((examples.reads as Record<string, unknown>)[name]);
      expect([name, r.success ? "" : r.error.message]).toEqual([name, ""]);
    }
  });

  it("keeps only what the pages show", () => {
    const bills = ANSWERS.list_bills.parse({ bills: [{ id: "B", total: 1, outstanding: 1, bankAccount: "123456" }], next: null });
    expect(JSON.stringify(bills)).not.toContain("123456");
  });

  it("says which bank lines can be owner's money", () => {
    const { lines } = ANSWERS.bank_reconciliation.parse(examples.openBankLines);
    expect(lines.map((l) => l.ownerMoney)).toEqual([["in", "loan"], ["out"], ["in", "loan"], ["out"], ["in", "loan"]]);
  });
});
