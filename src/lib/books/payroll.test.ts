import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { POST as runAutomation } from "@/app/api/ops/automations/run/route";
import { POST as runPayroll } from "@/app/api/ops/hr/run-payroll/route";
import { ensureOpsForStartup } from "@/lib/ops/company-link";
import { createHrEmployee, listFinanceTransactions, listOpsDocuments } from "@/lib/ops/store";
import { makeFirm, makePerson, makeStartup, type Person } from "@/test/people";
import { saveBooksLink, setBooksSwitch } from "./store";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-books-pay-"));
const headers = { "content-type": "application/json" };
let owner: Person;
/** ops profile ids */
let plain: string, switched: string, withBooks: string;

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  process.env.WEBHOOKS_DISABLED = "1";
  delete (globalThis as unknown as { __db?: unknown }).__db;
  await getDb();
  const firm = await makeFirm("Payroll firm");
  owner = await makePerson({ name: "Kavya Rao", org: { firmId: firm.id, role: "owner" }, mfa: true });
  const make = async (name: string) => {
    const startup = await makeStartup(firm.id, name);
    const id = await ensureOpsForStartup(firm.id, startup);
    await createHrEmployee({
      companyId: id, fullName: "Asha Nair", email: "asha@example.test", department: "Engineering", designation: "Engineer",
      portalRole: "Employee", annualCtcInr: 1200000, esopOptions: 0, joiningDate: "2026-04-01", status: "active",
    });
    return { id, startup };
  };
  plain = (await make("Plain Co")).id;
  const s = await make("Switched Co");
  switched = s.id;
  await setBooksSwitch(s.startup.id, true, "test");
  const b = await make("Books Co");
  withBooks = b.id;
  await setBooksSwitch(b.startup.id, true, "test");
  await saveBooksLink(b.startup.id, "33333333-3333-4333-8333-333333333333", "test");
}, 90_000);
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const payroll = (companyId: string) => runPayroll(owner.req("http://localhost/api/ops/hr/run-payroll", { method: "POST", headers, body: JSON.stringify({ companyId }) }));
const close = (companyId: string) =>
  runAutomation(owner.req("http://localhost/api/ops/automations/run", { method: "POST", headers, body: JSON.stringify({ companyId, workflow: "month_end_close" }) }));

describe("payroll for companies with books", () => {
  it("keeps the estimate register but posts nothing to the old Finance page", async () => {
    const res = await payroll(withBooks);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ ok: true, estimate: true, headcount: 1, financeTx: null });
    expect(await listFinanceTransactions(withBooks)).toEqual([]);
    const register = (await listOpsDocuments(withBooks)).find((d) => d.docType === "hr-payroll-register")!;
    expect(register.title).toMatch(/estimate/i);
    expect(register.bodyText).not.toMatch(/Finance ledger ref/);
  });

  it("refuses the old month-end close, which would work a profit out of the old Finance page", async () => {
    const res = await close(withBooks);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Books/);
    expect(await listFinanceTransactions(withBooks)).toEqual([]);
  });

  it("posts as before for a company without books, or one that hasn't connected them yet", async () => {
    for (const id of [plain, switched]) {
      const res = await payroll(id);
      expect(res.status).toBe(201);
      expect((await res.json()).financeTx).toMatchObject({ category: "Payroll", txType: "pay_out" });
      expect(await listFinanceTransactions(id)).toHaveLength(1);
    }
    expect((await close(plain)).status).toBe(200);
  });
});
