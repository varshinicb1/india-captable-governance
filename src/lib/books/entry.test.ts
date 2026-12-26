import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeMyca, newLinkKeyPem } from "@/test/fake-myca";
import { forgetSessions } from "./daily";
import { prepareEntry } from "./entry";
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
beforeEach(() => {
  fake.reset();
  forgetSessions();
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
    expect(await ready("match_bank_line", "BL-000006", "INV-0002")).toMatchObject({ fixed: { lineId: "BL-000006", partyName: "Kiran Stores", invoiceId: "INV-0002" } });
    expect((await ready("exception_decide", "EXC-000001")).fixed).toEqual({ id: "EXC-000001" });
    expect((await ready("post_expense")).choices.head).toHaveLength(20);
    expect((await ready("record_transfer")).choices.fromAccount).toHaveLength(2);
  });

  it("won't open for a row that isn't there, or a match MyCA didn't suggest", async () => {
    expect(await prepareEntry(who, "record_payment", "BILL-9999")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await prepareEntry(who, "match_bank_line", "BL-000006", "INV-0009")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await prepareEntry(who, "record_receipt")).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("asks MyCA for nothing when a blank form needs nothing", async () => {
    expect(await ready("create_invoice")).toMatchObject({ about: null, fixed: {} });
    expect(fake.calls).toEqual([]);
  });
});
