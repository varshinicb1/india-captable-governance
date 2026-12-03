import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as opsCompaniesGet } from "@/app/api/ops/companies/route";
import { POST as companyPost } from "@/app/api/onboarding/company/route";
import { GET as kitGet, POST as kitPost } from "@/app/api/onboarding/kit/route";
import { POST as clientPost } from "@/app/api/onboarding/client/route";
import { GET as startupsGet } from "@/app/api/startups/route";
import { GET as lhGet } from "@/app/api/ops/letterhead/route";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-onboarding-test-"));
beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete (globalThis as unknown as { __db?: unknown }).__db;
  await getDb();
}, 60_000);
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const json = { "content-type": "application/json" };
async function register(email: string, organisationName: string, accountType: "company" | "practice") {
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "x-forwarded-for": `10.8.${Math.floor(Math.random() * 250)}.1` },
      body: JSON.stringify({ email, name: "Meera Rao", password: "Str0ngPassphrase!", acceptTerms: true, organisationName, accountType }),
    }),
  );
  expect(res.status).toBe(201);
  return requester(readCookie(res, "sutraledger_session")!);
}
async function myCompanyId(who: ReturnType<typeof requester>) {
  // Opening any operations page provisions the organisation's own company.
  const lh = (await (await lhGet(who("http://localhost/api/ops/letterhead"))).json()) as { letterhead: { id: string } };
  return lh.letterhead.id;
}
const doc = (text: string) => ({ templateId: "nda-mutual", title: "Mutual NDA", category: "legal", text });

describe("onboarding API", () => {
  it("sets up a founder's company, saves the kit, and refuses leftover placeholders", async () => {
    const me = await register("meera@tarangini.example", "Tarangini Robotics", "company");
    const companyId = await myCompanyId(me);

    const setup = await companyPost(
      me("http://localhost/api/onboarding/company", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ companyId, name: "Tarangini Robotics Private Limited", cin: "U62013KA2025PTC198421", founderName: "Meera Rao" }),
      }),
    );
    expect(setup.status, await setup.clone().text()).toBe(200);
    const body = (await setup.json()) as { startup: { slug: string }; deadlines: unknown[] };
    expect(body.startup.slug).toMatch(/tarangini-robotics/);
    expect(body.deadlines.length).toBeGreaterThan(0);

    const list = (await (await startupsGet(me("http://localhost/api/startups"))).json()) as { clients: Array<{ startup: { state: string; sector: string; incorporationYear: number } }> };
    expect(list.clients.some((c) => c.startup.state === "Karnataka" && c.startup.sector === "Software and IT services" && c.startup.incorporationYear === 2025)).toBe(true);

    const bad = await kitPost(
      me("http://localhost/api/onboarding/kit", { method: "POST", headers: json, body: JSON.stringify({ companyId, docs: [doc("This NDA is between [company.name] and [cpName] for testing.")] }) }),
    );
    expect(bad.status).toBe(400);
    expect(await bad.text()).toMatch(/placeholders/);

    const good = () =>
      kitPost(me("http://localhost/api/onboarding/kit", { method: "POST", headers: json, body: JSON.stringify({ companyId, docs: [doc("This NDA is between Tarangini and ____________ for testing.")] }) }));
    expect((await good()).status).toBe(201);
    expect((await good()).status).toBe(201);
    const saved = (await (await kitGet(me(`http://localhost/api/onboarding/kit?company=${companyId}`))).json()) as { documents: unknown[] };
    // Running it twice replaces the draft instead of duplicating it.
    expect(saved.documents).toHaveLength(1);
  });

  it("never lets another organisation write a kit into someone else's company", async () => {
    const owner = await register("owner@first.example", "First Co", "company");
    const victimId = await myCompanyId(owner);
    const other = await register("intruder@second.example", "Second Co", "company");
    const r = await kitPost(
      other("http://localhost/api/onboarding/kit", { method: "POST", headers: json, body: JSON.stringify({ companyId: victimId, docs: [doc("Planted text with enough characters.")] }) }),
    );
    expect(r.status).toBe(404);
    const c = await companyPost(
      other("http://localhost/api/onboarding/company", { method: "POST", headers: json, body: JSON.stringify({ companyId: victimId, name: "Hijacked Pvt Ltd" }) }),
    );
    expect(c.status).toBe(404);
  });

  it("adds a CA/CS firm's clients from their CIN, inside the firm only", async () => {
    const firm = await register("ca@sharma.example", "Sharma & Associates", "practice");
    const add = (body: object) => clientPost(firm("http://localhost/api/onboarding/client", { method: "POST", headers: json, body: JSON.stringify(body) }));
    const r = await add({ name: "Kaveri Foods Private Limited", cin: "U10790TN2021PTC145678", email: "accounts@kaveri.example" });
    expect(r.status, await r.clone().text()).toBe(201);
    const again = await add({ name: "Kaveri Foods Private Limited", cin: "U10790TN2021PTC145678" });
    expect(again.status).toBe(200);
    expect((await add({ name: "Bad Co", cin: "NOTACIN" })).status).toBe(400);

    const companies = (await (await opsCompaniesGet(firm("http://localhost/api/ops/companies"))).json()) as { companies: Array<{ companyName: string; cin: string; email: string }> };
    const kaveri = companies.companies.find((c) => c.companyName.startsWith("Kaveri"));
    expect(kaveri?.cin).toBe("U10790TN2021PTC145678");
    // Nothing invented: no placeholder email or phone.
    expect(companies.companies.every((c) => !/example\.in|0000 0000|PTC000001/.test(JSON.stringify(c)))).toBe(true);
  });

  it("lets a CA/CS firm on the free trial add at least three clients (CSV import goes one per request)", async () => {
    const firm = await register("cs@iyer.example", "Iyer Corporate Advisors", "practice");
    const add = (name: string) => clientPost(firm("http://localhost/api/onboarding/client", { method: "POST", headers: json, body: JSON.stringify({ name }) }));
    for (const name of ["Alpha Labs Private Limited", "Beta Foods Private Limited", "Gamma Motors Private Limited", "Delta Retail Private Limited"]) {
      const r = await add(name);
      expect(r.status, `${name}: ${await r.clone().text()}`).toBe(201);
    }
  });
});
