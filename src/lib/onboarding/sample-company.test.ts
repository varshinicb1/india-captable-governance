import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as startupsGet } from "@/app/api/startups/route";
import { DELETE as sampleDelete, GET as sampleGet, POST as samplePost } from "@/app/api/onboarding/sample/route";
import { listOpsCompanyIdsForUser } from "@/lib/access/ops-guard";
import { getUserMemberships } from "@/lib/access/accounts";
import { listComplianceDeadlines } from "@/lib/ops/extended-store";
import { listHrEmployees } from "@/lib/ops/store";
import { planSample } from "./sample-company";
import { FOUNDER_TOUR, PRACTICE_TOUR, resolveSteps } from "./tours";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-onboarding-test-"));

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

async function register(email: string, accountType: "company" | "practice", organisationName: string) {
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.7.${Math.floor(Math.random() * 250)}.1` },
      body: JSON.stringify({ email, name: "Test Person", password: "Str0ngPassphrase!", acceptTerms: true, accountType, organisationName }),
    }),
  );
  expect(res.status).toBe(201);
  return requester(readCookie(res, "stakethread_session")!);
}

type SampleBody = { kind: string; samples: { slug: string; name: string; opsCompanyId: string }[]; remaining: number };

describe("sample companies for new accounts", () => {
  it("plans random, labelled companies with valid-looking identifiers", () => {
    const a = planSample("seed");
    const b = planSample("seed");
    expect(a.slug).not.toBe(b.slug);
    expect(a.name).toMatch(/\(Sample\)$/);
    expect(a.cin).toMatch(/^U\d{5}[A-Z]{2}\d{4}PTC\d{6}$/);
    expect(a.gstin).toHaveLength(15);
  });

  it("gives a founder one sample company of their own, and nobody else's", async () => {
    const founder = await register("founder@onboard.example", "company", "Real Co");
    const before = (await (await sampleGet(founder("http://localhost/api/onboarding/sample"))).json()) as SampleBody;
    expect(before).toMatchObject({ kind: "company", samples: [], remaining: 1 });

    const created = (await (await samplePost(founder("http://localhost/api/onboarding/sample", { method: "POST" }))).json()) as SampleBody;
    expect(created.samples).toHaveLength(1);
    expect(created.remaining).toBe(0);
    // A second call does not add more.
    const again = (await (await samplePost(founder("http://localhost/api/onboarding/sample", { method: "POST" }))).json()) as SampleBody;
    expect(again.samples).toHaveLength(1);

    const list = (await (await startupsGet(founder("http://localhost/api/startups"))).json()) as { clients: { startup: { slug: string } }[] };
    expect(list.clients.map((c) => c.startup.slug)).toEqual([created.samples[0]!.slug]);

    const db = await getDb();
    const [u] = (await db.query.workspaceUsers.findMany()).filter((x) => x.email === "founder@onboard.example");
    const ops = await listOpsCompanyIdsForUser({ memberships: await getUserMemberships(u!.id), userId: u!.id });
    expect(ops.has(created.samples[0]!.opsCompanyId)).toBe(true);
    expect(ops.has("mldynamic")).toBe(false);
    expect(ops.has("vidyuthlabs")).toBe(false);

    const opsId = created.samples[0]!.opsCompanyId;
    expect((await listHrEmployees(opsId)).length).toBeGreaterThan(0);
    const deadlines = await listComplianceDeadlines(opsId);
    expect(deadlines.some((d) => d.dueDate < new Date().toISOString().slice(0, 10) && d.status !== "filed")).toBe(true);
  });

  it("gives a CA/CS practice three sample clients, then removes only those", async () => {
    const cs = await register("cs@onboard.example", "practice", "Iyer & Co");
    let body: SampleBody = { kind: "", samples: [], remaining: 1 };
    for (let i = 0; i < 5 && body.remaining > 0; i++) {
      body = (await (await samplePost(cs("http://localhost/api/onboarding/sample", { method: "POST" }))).json()) as SampleBody;
    }
    expect(body.samples).toHaveLength(3);
    expect(new Set(body.samples.map((s) => s.name.split(" ")[0])).size).toBe(3);

    const del = await sampleDelete(cs("http://localhost/api/onboarding/sample", { method: "DELETE" }));
    expect(((await del.json()) as { removed: number }).removed).toBe(3);
    const list = (await (await startupsGet(cs("http://localhost/api/startups"))).json()) as { clients: unknown[] };
    expect(list.clients).toHaveLength(0);
    expect(await listHrEmployees(body.samples[0]!.opsCompanyId)).toHaveLength(0);
  });

  it("fills every placeholder in both tours", () => {
    const vars = { app: "App", company: "Co", slug: "s", ops: "o", clients: "3" };
    for (const kind of ["founder", "practice"] as const) {
      for (const s of resolveSteps(kind, vars)) {
        expect(JSON.stringify(s)).not.toMatch(/\{(app|company|slug|ops|clients)\}/);
      }
    }
    expect(FOUNDER_TOUR.length).toBeGreaterThan(10);
    expect(PRACTICE_TOUR.length).toBeGreaterThan(8);
  });
});
