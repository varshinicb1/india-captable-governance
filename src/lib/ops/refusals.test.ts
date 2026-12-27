import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { requester, signIn } from "@/test/session";
import { GET as hrGet, POST as hrPost } from "@/app/api/ops/hr/route";
import { POST as payrollPost } from "@/app/api/ops/hr/run-payroll/route";
import { GET as contractorsGet, PATCH as contractorsPatch, POST as contractorsPost } from "@/app/api/ops/contractors/route";
import { PATCH as boardPatch, POST as boardPost } from "@/app/api/ops/boardroom/route";
import { POST as invoicePost } from "@/app/api/ops/invoices/route";
import { GET as financeGet, POST as financePost } from "@/app/api/ops/finance/route";
import { GET as documentsGet, DELETE as documentsDelete } from "@/app/api/ops/documents/route";
import { POST as runAutomation } from "@/app/api/ops/automations/run/route";
import { POST as instrumentPost } from "@/app/api/startups/[slug]/instruments/route";
import { PATCH as instrumentPatch } from "@/app/api/instruments/[id]/route";
import { POST as capitalPost } from "@/app/api/startups/[slug]/capital/route";

/** Wrong numbers and dates are refused by the field that holds them, and a form is saved once. */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-refusals-"));
const SLUG = "kaveri-agritech";
let owner: ReturnType<typeof requester>;
let companyId = "";
let startupId = "";
let ip = 0;

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete (globalThis as unknown as { __db?: unknown }).__db;
  const db = await getDb();
  owner = requester(await signIn());
  const [s] = await db.select().from(schema.startups).where(eq(schema.startups.slug, SLUG)).limit(1);
  startupId = s!.id;
  const made = await hrPost(post("ops/hr", { fullName: "First Person", email: "first@example.com", annualCtcInr: 1_200_000, joiningDate: "2026-01-05" }));
  companyId = ((await made.json()) as { employee: { companyId: string } }).employee.companyId;
}, 60_000);
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

function post(route: string, body: unknown, key?: string, method = "POST") {
  const req = owner(`http://localhost/api/${route}`, { method, headers: { "content-type": "application/json", ...(key ? { "idempotency-key": key } : {}) }, body: JSON.stringify(body) });
  req.headers.set("cf-connecting-ip", `198.51.100.${(++ip % 250) + 1}`);
  return req;
}
const slugCtx = { params: Promise.resolve({ slug: SLUG }) };
async function refused(res: Response, field: string) {
  expect(res.status).toBe(400);
  const j = (await res.json()) as { error: string; details: Record<string, string[]> };
  expect(j.error).toMatch(/\w+ \w+/);
  expect(Object.keys(j.details)).toContain(field);
}

const employee = { fullName: "Asha Rao", email: "asha@example.com", annualCtcInr: 900_000, joiningDate: "2026-04-01" };
const share = { holder: "Asha Rao", holderType: "founder", kind: "equity", series: "Founder equity", shares: 100, issueDate: "2026-04-01" };
const employees = async () => ((await (await hrGet(owner(`http://localhost/api/ops/hr?company=${companyId}`))).json()) as { employees: Array<{ id: string; fullName: string }> }).employees;

describe("Wrong numbers and dates", () => {
  it.each([
    ["a salary that is text", { annualCtcInr: "lots" }, "annualCtcInr"],
    ["a salary of 1e30", { annualCtcInr: 1e30 }, "annualCtcInr"],
    ["a negative salary", { annualCtcInr: -5 }, "annualCtcInr"],
    ["a joining date of 31/31", { joiningDate: "31/31" }, "joiningDate"],
    ["half an option", { esopOptions: 1.5 }, "esopOptions"],
    ["no name", { fullName: "" }, "fullName"],
    ["no real email", { email: "@" }, "email"],
  ])("refuses an employee with %s", async (_n, patch, field) => refused(await hrPost(post("ops/hr", { ...employee, ...patch })), field));

  it.each([
    ["a negative rate", { monthlyRate: -100 }],
    ["a rate that is text", { monthlyRate: "ten" }],
    ["a rate of 1e30", { monthlyRate: 1e30 }],
  ])("refuses a contractor with %s", async (_n, patch) =>
    refused(await contractorsPost(post("ops/contractors", { companyId, fullName: "Ravi", email: "ravi@example.com", ...patch })), "monthlyRate"));

  it("refuses a contractor or meeting id that isn't text, and a status that doesn't exist", async () => {
    expect((await contractorsPatch(post("ops/contractors", { contractorId: 5 }, undefined, "PATCH"))).status).toBe(400);
    expect((await boardPatch(post("ops/boardroom", { id: { a: 1 }, status: "held" }, undefined, "PATCH"))).status).toBe(400);
    expect((await boardPatch(post("ops/boardroom", { id: "bm_1", status: "whatever" }, undefined, "PATCH"))).status).toBe(400);
  });

  it("refuses a meeting date of 'soon'", async () => refused(await boardPost(post("ops/boardroom", { companyId, meetingTitle: "Board", meetingDate: "soon" })), "meetingDate"));

  it("refuses a wrong invoice or finance amount and date", async () => {
    await refused(await invoicePost(post("ops/invoices", { companyId, clientName: "Acme", subtotal: 1e30 })), "subtotal");
    await refused(await invoicePost(post("ops/invoices", { companyId, clientName: "Acme", subtotal: 100, dueDate: "2026-02-31" })), "dueDate");
    await refused(await financePost(post("ops/finance", { companyId, partyName: "Acme", amountInr: "x" })), "amountInr");
    await refused(await financePost(post("ops/finance", { companyId, partyName: "Acme", amountInr: 5, txDate: "never" })), "txDate");
  });

  it("refuses 1.5 shares, an issue date of 'never' and 1e30 shares", async () => {
    await refused(await instrumentPost(post("x", { ...share, shares: 1.5 }), slugCtx), "shares");
    await refused(await instrumentPost(post("x", { ...share, issueDate: "never" }), slugCtx), "issueDate");
    await refused(await instrumentPost(post("x", { ...share, shares: 1e30 }), slugCtx), "shares");
  });

  it("refuses a valuation dated 31 February", async () =>
    refused(await capitalPost(post("x", { kind: "valuation", entryDate: "2026-02-31", data: { fmvPerShareInr: 10, valuer: "V" } }), slugCtx), "entryDate"));

  it("changes only the fields that were sent when a holding is edited", async () => {
    const made = (await (await instrumentPost(post("x", { ...share, holder: "Patch Person", shares: 250, investedInr: 2500 }), slugCtx)).json()) as { instrument: { id: string } };
    const res = await instrumentPatch(post("x", { series: "Renamed" }, undefined, "PATCH"), { params: Promise.resolve({ id: made.instrument.id }) });
    expect(((await res.json()) as { instrument: unknown }).instrument).toMatchObject({ series: "Renamed", shares: 250, investedInr: 2500 });
  });

  it("refuses a wrong salary in the new hire automation", async () =>
    refused(await runAutomation(post("ops/automations/run", { companyId, workflow: "new_hire_autopilot", payload: { annualComp: "1e30" } })), "annualComp"));
});

describe("A form is saved once", () => {
  it("makes one employee from three quick taps, and gives each tap the same answer", async () => {
    const before = (await employees()).length;
    const key = crypto.randomUUID();
    const res = await Promise.all([1, 2, 3].map(() => hrPost(post("ops/hr", { ...employee, companyId, fullName: "Tapped Thrice" }, key))));
    expect(res.map((r) => r.status)).toEqual([201, 201, 201]);
    const ids = await Promise.all(res.map(async (r) => ((await r.json()) as { employee: { id: string } }).employee.id));
    expect(new Set(ids).size).toBe(1);
    expect((await employees()).length).toBe(before + 1);
  });

  it("makes one share issue from three quick taps", async () => {
    const key = crypto.randomUUID();
    await Promise.all([1, 2, 3].map(() => instrumentPost(post("x", { ...share, holder: "Once Only" }, key), slugCtx)));
    const db = await getDb();
    const rows = await db.select().from(schema.instruments).where(eq(schema.instruments.startupId, startupId));
    expect(rows.filter((r) => r.holder === "Once Only")).toHaveLength(1);
  });

  it("lets a corrected form through after a refusal, and saves a second form with its own key", async () => {
    const key = crypto.randomUUID();
    expect((await hrPost(post("ops/hr", { ...employee, companyId, joiningDate: "x" }, key))).status).toBe(400);
    expect((await hrPost(post("ops/hr", { ...employee, companyId }, key))).status).toBe(201);
    const before = (await employees()).length;
    await hrPost(post("ops/hr", { ...employee, companyId }, crypto.randomUUID()));
    expect((await employees()).length).toBe(before + 1);
  });

  it("doesn't answer one company's form with another form's result", async () => {
    const key = crypto.randomUUID();
    await hrPost(post("ops/hr", { ...employee, companyId, fullName: "Key Owner" }, key));
    const other = await contractorsPost(post("ops/contractors", { companyId, fullName: "Ravi Contractor", email: "ravi@example.com", monthlyRate: 10 }, key));
    expect(other.status).toBe(201);
    const list = (await (await contractorsGet(owner(`http://localhost/api/ops/contractors?company=${companyId}`))).json()) as { contractors: Array<{ fullName: string }> };
    expect(list.contractors.some((c) => c.fullName === "Ravi Contractor")).toBe(true);
    const changed = await hrPost(post("ops/hr", { ...employee, companyId, fullName: "Different Person" }, key));
    expect(changed.status).toBe(409);
  });
});

describe("Payroll estimate", () => {
  const run = (month: unknown) => payrollPost(post("ops/hr/run-payroll", { companyId, payMonth: month }));
  const registers = async () =>
    ((await (await documentsGet(owner(`http://localhost/api/ops/documents?company=${companyId}`))).json()) as { documents: Array<{ id: string; title: string; docType: string }> }).documents.filter((d) => d.docType === "hr-payroll-register");

  it("runs once for the month asked, even from three quick taps", async () => {
    const res = await Promise.all([1, 2, 3].map(() => run("2026-10")));
    expect(res.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const said = (await res.find((r) => r.status === 409)!.json()) as { error: string };
    expect(said.error).toMatch(/October 2026/);
    const docs = await registers();
    expect(docs).toHaveLength(1);
    expect(docs[0]!.title).toMatch(/October 2026/);
  });

  it("posts nothing to the old Finance page", async () => {
    const f = (await (await financeGet(owner(`http://localhost/api/ops/finance?company=${companyId}`))).json()) as { transactions: Array<{ id: string; category: string }> };
    expect(f.transactions.filter((t) => t.category === "Payroll" && t.id !== "tx_03" /* sample data */)).toEqual([]);
  });

  it("refuses a month that isn't one, or hasn't started", async () => {
    for (const bad of ["soon", "2026-13", 5, "2199-01"]) await refused(await run(bad), "payMonth");
  });

  it("can be run again once the saved register is deleted", async () => {
    const [doc] = await registers();
    expect((await documentsDelete(post(`ops/documents?id=${doc!.id}`, {}, undefined, "DELETE"))).status).toBe(200);
    expect((await run("2026-10")).status).toBe(201);
  });
});
