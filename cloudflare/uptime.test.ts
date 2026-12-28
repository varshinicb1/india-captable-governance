import { afterEach, describe, expect, it, vi } from "vitest";
import { checkSite, runUptime, type UptimeEnv } from "./uptime";

const now = new Date("2026-12-26T21:00:00Z");
const noWait = async () => {};
type Mail = { to: string[]; from: string; subject: string; text: string };

function setup(over: Partial<UptimeEnv> = {}) {
  const kv = new Map<string, string>();
  const mails: Mail[] = [];
  const env: UptimeEnv = {
    SITE: "https://site.test",
    ALERT_TO: "a@example.test, b@example.test",
    ALERT_FROM: "alerts@example.test",
    STATE: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v) },
    EMAIL: { send: async (m) => void mails.push(m as Mail) },
    ...over,
  };
  return { env, kv, mails };
}
const site = (answer: (path: string, call: number) => Response) => {
  let calls = 0;
  const f = vi.fn(async (url: string) => answer(new URL(url).pathname, ++calls));
  vi.stubGlobal("fetch", f);
  return f;
};
const up = () => new Response("ok");
const down = () => new Response("no", { status: 522 });

afterEach(() => vi.unstubAllGlobals());

describe("outside uptime check", () => {
  it("asks for the app and the sign-in page, not the database", async () => {
    const f = site(up);
    expect(await checkSite("https://site.test", noWait)).toEqual([]);
    expect(f.mock.calls.map((c) => new URL(c[0]).pathname)).toEqual(["/api/health/live", "/auth"]);
  });
  it("tries once more before calling the site down", async () => {
    site((_p, n) => (n <= 2 ? down() : up()));
    expect(await checkSite("https://site.test", noWait)).toEqual([]);
    site(down);
    expect(await checkSite("https://site.test", noWait)).toEqual(["/api/health/live answered HTTP 522.", "/auth answered HTTP 522."]);
  });
  it("reports no answer at all", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("connection refused"); });
    expect(await checkSite("https://site.test", noWait)).toEqual(["/api/health/live did not answer.", "/auth did not answer."]);
  });
  it("emails once when down, stays quiet, then emails once when back", async () => {
    const { env, mails } = setup();
    site(down);
    await runUptime(env, now, noWait);
    await runUptime(env, new Date(now.getTime() + 600_000), noWait);
    expect(mails.map((m) => m.subject)).toEqual(["Stakethread is down"]);
    expect(mails[0]).toMatchObject({ to: ["a@example.test", "b@example.test"], from: "alerts@example.test" });
    site(up);
    await runUptime(env, now, noWait);
    await runUptime(env, now, noWait);
    expect(mails.map((m) => m.subject)).toEqual(["Stakethread is down", "Stakethread is back up"]);
  });
  it("tries the email again on the next run if it could not be sent", async () => {
    const { env, kv } = setup({ EMAIL: { send: async () => { throw new Error("E_RECIPIENT_NOT_ALLOWED"); } } });
    site(down);
    expect((await runUptime(env, now, noWait)).sent).toBe(false);
    expect(kv.size).toBe(0);
    const good = setup({ STATE: env.STATE });
    await runUptime(good.env, now, noWait);
    expect(good.mails).toHaveLength(1);
  });
  it("writes nothing while the site is healthy", async () => {
    const { env, kv, mails } = setup();
    site(up);
    await runUptime(env, now, noWait);
    expect([kv.size, mails.length]).toEqual([0, 0]);
  });
});
