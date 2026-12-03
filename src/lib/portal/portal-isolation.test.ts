import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as startupGet } from "@/app/api/startups/[slug]/route";
import { POST as createInstrument } from "@/app/api/startups/[slug]/instruments/route";
import { POST as invitePost } from "@/app/api/org/invitations/route";
import { GET as portalGet } from "@/app/api/portal/[slug]/route";
import { POST as acceptGrant } from "@/app/api/portal/[slug]/grants/[id]/accept/route";
import { GET as acceptancesGet } from "@/app/api/portal/[slug]/acceptances/route";
import { GET as requestsGet, PATCH as requestsPatch, POST as requestsPost } from "@/app/api/portal/[slug]/requests/route";
import { DELETE as updatesDelete, GET as updatesGet, POST as updatesPost } from "@/app/api/portal/[slug]/updates/route";

/**
 * Employee portal isolation: an ESOP holder sees only their own grants, can accept only their own
 * grants, and sees nothing of other holders, other companies or the admin acceptance list.
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-portal-test-"));
const SLUG = "kaveri-agritech";
const json = { "content-type": "application/json" };

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const p = (slug: string) => ({ params: Promise.resolve({ slug }) });
const pg = (slug: string, id: string) => ({ params: Promise.resolve({ slug, id }) });

async function captureEmailLink(run: () => Promise<unknown>): Promise<string> {
  const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    await run();
    const printed = spy.mock.calls.map((c) => String(c[0])).join("\n");
    const match = printed.match(/https?:\/\/\S+/g);
    if (!match) throw new Error("No link was emailed");
    return match[match.length - 1]!;
  } finally {
    spy.mockRestore();
  }
}

async function inviteAndRegister(
  owner: ReturnType<typeof requester>,
  startupId: string,
  email: string,
  name: string,
  role: string,
  holderName?: string,
) {
  const link = await captureEmailLink(async () => {
    const r = await invitePost(
      owner("http://localhost/api/org/invitations", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ email, role, startupId, ...(holderName ? { holderName } : {}) }),
      }),
    );
    expect(r.status, await r.clone().text()).toBe(201);
  });
  const token = new URL(link).searchParams.get("token");
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "x-forwarded-for": `10.7.${Math.floor(Math.random() * 250)}.3` },
      body: JSON.stringify({ email, name, password: "Str0ngPassphrase!", acceptTerms: true, inviteToken: token }),
    }),
  );
  expect(res.status, await res.clone().text()).toBe(201);
  return requester(readCookie(res, "stakethread_session")!);
}

interface PortalBody {
  view: null | {
    holder: string;
    equity: { grants: { id: string; series: string; granted: number }[]; shares: unknown[] };
    acceptance: Record<string, { state: string; termsHash: string }>;
  };
}

describe("Employee portal isolation", () => {
  it("shows each holder only their own grants and lets them accept only those", async () => {
    const owner = requester(await signIn());
    const company = (await (await startupGet(owner(`http://localhost/api/startups/${SLUG}`), p(SLUG))).json()) as {
      startup: { id: string };
    };
    const startupId = company.startup.id;

    // A second, named grant so there are two holders to keep apart.
    const created = await createInstrument(
      owner(`http://localhost/api/startups/${SLUG}/instruments`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({
          holder: "Asha Iyer",
          holderType: "employee",
          kind: "esop_grant",
          series: "ESOP 2022",
          shares: 12000,
          strikeInr: 10,
          issueDate: "2025-04-01",
        }),
      }),
      p(SLUG),
    );
    expect(created.status, await created.clone().text()).toBe(201);

    const engg = await inviteAndRegister(owner, startupId, "dev@kaveri.example", "Dev Patil", "employee", "Core Engineering ESOPs");
    const asha = await inviteAndRegister(owner, startupId, "asha@kaveri.example", "Asha Iyer", "employee", "Asha Iyer");
    const unlinked = await inviteAndRegister(owner, startupId, "nolink@kaveri.example", "No Link", "employee");

    // 1. Each holder sees only their own grant; nobody else's names leak.
    const devRes = await portalGet(engg(`http://localhost/api/portal/${SLUG}`), p(SLUG));
    expect(devRes.status).toBe(200);
    const devText = await devRes.text();
    const dev = JSON.parse(devText) as PortalBody;
    expect(dev.view?.holder).toBe("Core Engineering ESOPs");
    expect(dev.view?.equity.grants).toHaveLength(1);
    expect(dev.view?.equity.shares).toHaveLength(0);
    for (const other of ["Asha Iyer", "Rohan Deshmukh", "Meera Subramanian", "Malnad Seed Syndicate", "Vikramaditya Rao"]) {
      expect(devText).not.toContain(other);
    }

    const ashaView = (await (await portalGet(asha(`http://localhost/api/portal/${SLUG}`), p(SLUG))).json()) as PortalBody;
    expect(ashaView.view?.equity.grants.map((g) => g.granted)).toEqual([12000]);
    const ashaGrant = ashaView.view!.equity.grants[0]!;
    const devGrant = dev.view!.equity.grants[0]!;
    expect(ashaGrant.id).not.toBe(devGrant.id);

    // 2. A membership with no holder link sees nothing at all.
    const none = (await (await portalGet(unlinked(`http://localhost/api/portal/${SLUG}`), p(SLUG))).json()) as PortalBody;
    expect(none.view).toBeNull();

    // 3. Dev cannot accept Asha's grant, even with her terms hash.
    const ashaHash = ashaView.view!.acceptance[ashaGrant.id]!.termsHash;
    const steal = await acceptGrant(
      engg(`http://localhost/api/portal/${SLUG}/grants/${ashaGrant.id}/accept`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({ typedName: "Dev Patil", agree: true, termsHash: ashaHash }),
      }),
      pg(SLUG, ashaGrant.id),
    );
    expect(steal.status).toBe(404);
    expect(await steal.text()).not.toContain("Asha");

    // 4. Own grant: wrong name, stale terms, then success, then idempotent.
    const devHash = dev.view!.acceptance[devGrant.id]!.termsHash;
    const url = `http://localhost/api/portal/${SLUG}/grants/${devGrant.id}/accept`;
    const post = (body: unknown) => acceptGrant(engg(url, { method: "POST", headers: json, body: JSON.stringify(body) }), pg(SLUG, devGrant.id));
    expect((await post({ typedName: "Somebody Else", agree: true, termsHash: devHash })).status).toBe(400);
    expect((await post({ typedName: "Dev Patil", agree: false, termsHash: devHash })).status).toBe(400);
    expect((await post({ typedName: "Dev Patil", agree: true, termsHash: "0".repeat(64) })).status).toBe(409);
    expect((await post({ typedName: "Dev Patil", agree: true, termsHash: devHash })).status).toBe(201);
    expect((await post({ typedName: "dev  patil", agree: true, termsHash: devHash })).status).toBe(200);

    const after = (await (await portalGet(engg(`http://localhost/api/portal/${SLUG}`), p(SLUG))).json()) as PortalBody;
    expect(after.view!.acceptance[devGrant.id]!.state).toBe("accepted");
    const ashaAfter = (await (await portalGet(asha(`http://localhost/api/portal/${SLUG}`), p(SLUG))).json()) as PortalBody;
    expect(ashaAfter.view!.acceptance[ashaGrant.id]!.state).toBe("pending");

    // 5. Employees can't read the admin list or another company; the owner can.
    expect((await acceptancesGet(engg(`http://localhost/api/portal/${SLUG}/acceptances`), p(SLUG))).status).toBe(403);
    expect((await portalGet(engg("http://localhost/api/portal/nilgiri-health-labs"), p("nilgiri-health-labs"))).status).toBe(404);
    const admin = (await (await acceptancesGet(owner(`http://localhost/api/portal/${SLUG}/acceptances`), p(SLUG))).json()) as {
      grants: { holder: string; state: string; hasPortalUser: boolean }[];
    };
    const byHolder = Object.fromEntries(admin.grants.map((g) => [g.holder, g]));
    expect(byHolder["Core Engineering ESOPs"]).toMatchObject({ state: "accepted", hasPortalUser: true });
    expect(byHolder["Asha Iyer"]).toMatchObject({ state: "pending", hasPortalUser: true });
  }, 120_000);

  it("shows an investor only their own holdings and lets only admins publish updates", async () => {
    const owner = requester(await signIn());
    const company = (await (await startupGet(owner(`http://localhost/api/startups/${SLUG}`), p(SLUG))).json()) as { startup: { id: string } };
    const investor = await inviteAndRegister(owner, company.startup.id, "lp@malnad.example", "Lata Prabhu", "investor", "Malnad Seed Syndicate");
    const employee = await inviteAndRegister(owner, company.startup.id, "emp2@kaveri.example", "Emp Two", "employee", "Core Engineering ESOPs");

    const res = await portalGet(investor(`http://localhost/api/portal/${SLUG}`), p(SLUG));
    const text = await res.text();
    const body = JSON.parse(text) as PortalBody;
    expect(body.view?.holder).toBe("Malnad Seed Syndicate");
    expect(body.view?.equity.grants).toHaveLength(0);
    expect(body.view?.equity.shares.length).toBeGreaterThan(0);
    for (const other of ["Rohan Deshmukh", "Core Engineering", "Vikramaditya Rao"]) expect(text).not.toContain(other);

    const update = { period: "November 2026", title: "First enterprise customer", highlights: "Signed Agro Co.", asks: "", metrics: [{ label: "MRR", value: "₹12 L" }] };
    const post = (who: ReturnType<typeof requester>) =>
      updatesPost(who(`http://localhost/api/portal/${SLUG}/updates`, { method: "POST", headers: json, body: JSON.stringify(update) }), p(SLUG));
    expect((await post(investor)).status).toBe(403);
    expect((await post(employee)).status).toBe(403);
    const created = await post(owner);
    expect(created.status).toBe(201);
    const { update: saved } = (await created.json()) as { update: { id: string } };

    const list = (await (await updatesGet(investor(`http://localhost/api/portal/${SLUG}/updates`), p(SLUG))).json()) as { updates: { title: string }[] };
    expect(list.updates.map((u) => u.title)).toContain("First enterprise customer");
    // Employees see their own grants only, not the investor updates.
    expect((await updatesGet(employee(`http://localhost/api/portal/${SLUG}/updates`), p(SLUG))).status).toBe(403);
    // Another company's updates are not reachable.
    expect((await updatesGet(investor("http://localhost/api/portal/nilgiri-health-labs/updates"), p("nilgiri-health-labs"))).status).toBe(404);
    // Only admins can remove one.
    const del = (who: ReturnType<typeof requester>) =>
      updatesDelete(who(`http://localhost/api/portal/${SLUG}/updates?id=${saved.id}`, { method: "DELETE" }), p(SLUG));
    expect((await del(investor)).status).toBe(403);
    expect((await del(owner)).status).toBe(200);
  }, 120_000);

  it("lets holders send exercise, transfer and KYC requests about their own holdings only", async () => {
    const owner = requester(await signIn());
    const company = (await (await startupGet(owner(`http://localhost/api/startups/${SLUG}`), p(SLUG))).json()) as { startup: { id: string } };
    const emp = await inviteAndRegister(owner, company.startup.id, "emp3@kaveri.example", "Emp Three", "employee", "Core Engineering ESOPs");
    const inv = await inviteAndRegister(owner, company.startup.id, "lp2@malnad.example", "Lata Two", "investor", "Malnad Seed Syndicate");
    const url = `http://localhost/api/portal/${SLUG}/requests`;
    const post = (who: ReturnType<typeof requester>, body: unknown) => requestsPost(who(url, { method: "POST", headers: json, body: JSON.stringify(body) }), p(SLUG));
    const patch = (who: ReturnType<typeof requester>, body: unknown) => requestsPatch(who(url, { method: "PATCH", headers: json, body: JSON.stringify(body) }), p(SLUG));

    const empView = (await (await portalGet(emp(`http://localhost/api/portal/${SLUG}`), p(SLUG))).json()) as {
      view: { equity: { grants: { id: string; exercisable: number }[] } };
    };
    const grant = empView.view.equity.grants[0]!;
    const invView = (await (await portalGet(inv(`http://localhost/api/portal/${SLUG}`), p(SLUG))).json()) as {
      view: { equity: { shares: { id: string; shares: number }[] } };
    };
    const holding = invView.view.equity.shares[0]!;

    // Exercise: limits, and nobody can exercise someone else's grant.
    expect((await post(emp, { kind: "exercise", grantId: grant.id, options: grant.exercisable + 1 })).status).toBe(400);
    expect((await post(inv, { kind: "exercise", grantId: grant.id, options: 1 })).status).toBe(404);
    const ex = await post(emp, { kind: "exercise", grantId: grant.id, options: 1000 });
    expect(ex.status).toBe(201);
    const exId = ((await ex.json()) as { request: { id: string } }).request.id;

    // Transfer: only own holding, only up to what is held.
    expect((await post(emp, { kind: "transfer", holdingId: holding.id, shares: 1, transferee: "Buyer", pricePerShareInr: 30 })).status).toBe(404);
    expect((await post(inv, { kind: "transfer", holdingId: holding.id, shares: holding.shares + 1, transferee: "Buyer", pricePerShareInr: 30 })).status).toBe(400);
    expect((await post(inv, { kind: "transfer", holdingId: holding.id, shares: 100, transferee: "Buyer LLP", pricePerShareInr: 30 })).status).toBe(201);

    // KYC: validated, stored sealed, shown masked.
    expect((await post(inv, { kind: "kyc", pan: "BAD", address: "12 MG Road, Bengaluru 560001", residentStatus: "resident" })).status).toBe(400);
    const kyc = await post(inv, { kind: "kyc", pan: "abcde1234f", address: "12 MG Road, Bengaluru 560001", residentStatus: "resident", fatherOrSpouseName: "R Prabhu" });
    expect(kyc.status).toBe(201);
    const kycId = ((await kyc.json()) as { request: { id: string } }).request.id;
    const invList = await (await requestsGet(inv(url), p(SLUG))).text();
    expect(invList).not.toContain("ABCDE1234F");
    expect(invList).not.toContain("Core Engineering");

    // Holders see only their own; only admins see all or decide; others can't cancel.
    const empList = (await (await requestsGet(emp(url), p(SLUG))).json()) as { requests: { id: string }[] };
    expect(empList.requests.map((r) => r.id)).toEqual([exId]);
    expect((await requestsGet(emp(`${url}?scope=all`), p(SLUG))).status).toBe(403);
    expect((await patch(emp, { id: kycId, action: "approve" })).status).toBe(403);
    expect((await patch(inv, { id: exId, action: "cancel" })).status).toBe(404);
    const all = (await (await requestsGet(owner(`${url}?scope=all`), p(SLUG))).json()) as { requests: unknown[] };
    expect(all.requests.length).toBeGreaterThanOrEqual(3);

    // Approving KYC fills the register of members; deciding twice is refused.
    expect((await patch(owner, { id: kycId, action: "approve", note: "Thanks" })).status).toBe(200);
    expect((await patch(owner, { id: kycId, action: "reject" })).status).toBe(409);
    const ledger = await (await startupGet(owner(`http://localhost/api/startups/${SLUG}`), p(SLUG))).json() as {
      stakeholders: { name: string; pan: string | null; fatherOrSpouseName: string | null }[];
    };
    const sh = ledger.stakeholders.find((x) => x.name === "Malnad Seed Syndicate");
    expect(sh?.pan).toBe("ABCDE1234F");
    expect(sh?.fatherOrSpouseName).toBe("R Prabhu");

    // The holder can cancel their own waiting request.
    expect((await patch(emp, { id: exId, action: "cancel" })).status).toBe(200);
  }, 120_000);
});
