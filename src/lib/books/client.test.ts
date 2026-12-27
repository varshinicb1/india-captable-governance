import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeMyca, newLinkKeyPem } from "@/test/fake-myca";
import many from "./contract/overview-many.json";
import { fetchNeedsCounts, fetchOverview, linkBooks, openSession, unlinkBooks } from "./client";
import { publicJwks } from "./pass";

const fake = new FakeMyca(publicJwks);
const COMPANY = "22222222-2222-4222-8222-222222222222";
const who = {
  person: { userId: "11111111-1111-4111-8111-111111111111", name: "Kavya Rao", email: "kavya@example.test", mfa: false },
  company: COMPANY,
  role: "owner" as const,
};
const setup = { name: "Acme", state: "36", entityType: "company", gstScheme: "regular", deductsTds: true, tan: "HYDA12345B", pf: true, esi: false } as const;

beforeAll(async () => {
  await fake.start();
  vi.stubEnv("MYCA_API_URL", fake.url);
  vi.stubEnv("MYCA_LINK_PRIVATE_KEY", newLinkKeyPem());
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.stop();
});
beforeEach(() => fake.reset());

describe("MyCA client", () => {
  it("links, reads the overview and unlinks, each with its own pass", async () => {
    const linked = await linkBooks(who, setup);
    expect(linked).toEqual({ ok: true, data: { businessId: fake.links.get(COMPANY), setupComplete: true } });
    expect(fake.linkBodies[0]).toMatchObject({ mode: "create", ...setup });
    fake.consented.add(who.person.userId);
    const r = await fetchOverview(who);
    expect(r.ok && r.data.gst?.toPay).toBe(151380);
    expect((await unlinkBooks(who)).ok).toBe(true);
    expect(new Set(fake.passes.map((p) => p.jti)).size).toBe(3);
  });

  it("reads the counts out of MyCA's own answer for many companies", async () => {
    const answer = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(many));
    const id = many.overviews[0]!.companyId;
    const counts = await fetchNeedsCounts(who.person, [{ id, role: "accountant" }]);
    answer.mockRestore();
    expect(counts.get(id)).toEqual({ drafts: 2, exceptions: 0, remindersDue: 0, oldestAt: "2026-12-26T23:23:35.541Z" });
  });

  it("maps each contract error", async () => {
    expect(await fetchOverview(who)).toEqual({ ok: false, error: "COMPANY_NOT_LINKED" });
    fake.links.set(COMPANY, "33333333-3333-4333-8333-333333333333");
    expect(await fetchOverview(who)).toEqual({ ok: false, error: "CONSENT_REQUIRED" });
    expect(await linkBooks(who, { ...setup, gstin: "36TAKEN0000D1ZJ" })).toEqual({ ok: false, error: "ALREADY_LINKED" });
    fake.mode = "busy";
    expect(await fetchOverview(who)).toEqual({ ok: false, error: "BUSY" });
    fake.mode = "down";
    expect(await fetchOverview(who)).toEqual({ ok: false, error: "UNAVAILABLE" });
  });

  it("passes on what MyCA says is wrong with the answers", async () => {
    expect(await linkBooks(who, { ...setup, state: "Telangana" })).toEqual({ ok: false, error: "REFUSED", code: "INVALID_STATE_CODE" });
    expect(await linkBooks(who, { ...setup, gstin: "36AAACD0000D1ZA" })).toEqual({ ok: false, error: "REFUSED", code: "INVALID_GSTIN" });
  });

  it("passes on why setup isn't finished", async () => {
    await linkBooks(who, { ...setup, gstin: "36AAACD0000D1ZQ" });
    const r = await linkBooks(who, { ...setup, gstScheme: "none" });
    expect(r.ok && [r.data.setupComplete, r.data.setupError]).toEqual([false, "GST_SCHEME_CONFLICT"]);
  });

  it("signs a new pass once after BAD_PASS, and only once", async () => {
    fake.links.set(COMPANY, "33333333-3333-4333-8333-333333333333");
    fake.consented.add(who.person.userId);
    fake.mode = "bad-pass-once";
    expect((await fetchOverview(who)).ok).toBe(true);
    fake.calls = [];
    fake.mode = "bad-pass";
    expect(await fetchOverview(who)).toEqual({ ok: false, error: "DENIED" });
    expect(fake.calls).toHaveLength(2);
  });

  it("tells two-step sign-in, a refusal and no answer apart, on the overview, link and session", async () => {
    fake.links.set(COMPANY, "33333333-3333-4333-8333-333333333333");
    const all = async () => [(await fetchOverview(who, { timeoutMs: 200 })), (await linkBooks(who, setup, { timeoutMs: 200 })), (await openSession(who, { timeoutMs: 200 }))].map((r) => (r.ok ? "ok" : r.error));
    fake.mode = "two-step";
    expect(await all()).toEqual(["NEEDS_TWO_STEP", "NEEDS_TWO_STEP", "NEEDS_TWO_STEP"]);
    fake.mode = "forbidden";
    expect(await all()).toEqual(["DENIED", "DENIED", "DENIED"]);
    fake.mode = "slow";
    expect(await all()).toEqual(["UNAVAILABLE", "UNAVAILABLE", "UNAVAILABLE"]);
  });

  it("gives up when MyCA doesn't answer in time", async () => {
    fake.mode = "slow";
    const t = Date.now();
    expect(await fetchOverview(who, { timeoutMs: 200 })).toEqual({ ok: false, error: "UNAVAILABLE" });
    expect(Date.now() - t).toBeLessThan(2000);
  });

  it("gives a page 4 seconds in all, and a save 8", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    fake.mode = "bad-pass";
    await fetchOverview(who);
    await openSession(who);
    const waits = spy.mock.calls.map(([ms]) => ms);
    spy.mockRestore();
    expect(waits).toHaveLength(4);
    expect(Math.max(...waits.slice(0, 2))).toBeLessThanOrEqual(4000);
    expect(waits[2]).toBeGreaterThan(4000);
    expect(waits[2]).toBeLessThanOrEqual(8000);
  });

  it("treats an unreadable company, a wrong company or an unexpected answer as unavailable", async () => {
    fake.links.set(COMPANY, "33333333-3333-4333-8333-333333333333");
    fake.consented.add(who.person.userId);
    fake.overview = { error: "engine" };
    expect(await fetchOverview(who)).toEqual({ ok: false, error: "UNAVAILABLE" });
    fake.overview = { deadlines: "soon" };
    expect(await fetchOverview(who)).toEqual({ ok: false, error: "UNAVAILABLE" });
  });

  it("never writes a pass or a token to the logs", async () => {
    const lines: string[] = [];
    const spies = (["log", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation((...a) => void lines.push(a.join(" "))));
    vi.stubEnv("NODE_ENV", "production");
    fake.links.set(COMPANY, "33333333-3333-4333-8333-333333333333");
    const s = await openSession(who);
    fake.mode = "down";
    await fetchOverview(who);
    vi.stubEnv("NODE_ENV", "test");
    spies.forEach((x) => x.mockRestore());
    expect(lines.length).toBeGreaterThan(0);
    expect(s.ok && lines.join("\n").includes(s.data.accessToken)).toBe(false);
    expect(lines.join("\n")).not.toMatch(/eyJ|kavya/i);
  });

  it("does nothing when MyCA isn't set up", async () => {
    vi.stubEnv("MYCA_API_URL", "http://example.test");
    expect(await fetchOverview(who)).toEqual({ ok: false, error: "UNAVAILABLE" });
    vi.stubEnv("MYCA_API_URL", fake.url);
    expect(fake.calls).toEqual([]);
  });
});
