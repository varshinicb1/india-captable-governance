import { describe, expect, it, vi, afterEach } from "vitest";
import { decide, findProblems, runWatchdog, type WatchdogEnv } from "./watchdog";

function r2(files: Record<string, string>) {
  return {
    files,
    async get(key: string) {
      return key in files ? { text: async () => files[key]! } : null;
    },
    async put(key: string, value: unknown) {
      files[key] = String(value);
    },
  };
}
const now = new Date("2026-12-05T12:00:00Z");
const healthy = (status = 200) => ({ fetch: async () => new Response("{}", { status }) });

afterEach(() => vi.unstubAllGlobals());

describe("watchdog", () => {
  it("finds nothing wrong when the database answers, the backup is fresh and email is set", async () => {
    const env: WatchdogEnv = { RESEND_API_KEY: "k", WORKER_SELF_REFERENCE: healthy(), FILES: r2({ "backups/latest.json": JSON.stringify({ createdAt: "2026-12-04T21:00:00Z" }) }) };
    expect(await findProblems(env, now)).toEqual([]);
  });

  it("reports a failed database check, a stale backup and missing email", async () => {
    const env: WatchdogEnv = { WORKER_SELF_REFERENCE: healthy(503), FILES: r2({ "backups/latest.json": JSON.stringify({ createdAt: "2026-12-03T21:00:00Z" }) }) };
    const problems = await findProblems(env, now);
    expect(problems).toHaveLength(3);
    expect(problems[0]).toContain("HTTP 503");
    expect(problems[1]).toContain("39 hours");
    expect(problems[2]).toContain("RESEND_API_KEY");
  });

  it("alerts once, stays quiet for 6 hours, repeats, then sends one all-clear", () => {
    const p = ["db down"];
    expect(decide({ problems: [], alertedAt: null }, p, now)).toBe("alert");
    expect(decide({ problems: p, alertedAt: "2026-12-05T09:00:00Z" }, p, now)).toBe("quiet");
    expect(decide({ problems: p, alertedAt: "2026-12-05T05:00:00Z" }, p, now)).toBe("alert");
    expect(decide({ problems: p, alertedAt: "2026-12-05T11:00:00Z" }, ["db down", "backup old"], now)).toBe("alert");
    expect(decide({ problems: p, alertedAt: "2026-12-05T11:00:00Z" }, [], now)).toBe("recovered");
    expect(decide({ problems: [], alertedAt: null }, [], now)).toBe("quiet");
  });

  it("emails the ops address through Resend and remembers it", async () => {
    const sent: { to: string[]; subject: string }[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response("{}", { status: 200 });
    });
    const files = r2({});
    const env: WatchdogEnv = { RESEND_API_KEY: "k", OPS_ALERT_EMAIL: "ops@example.com", WORKER_SELF_REFERENCE: healthy(500), FILES: files };
    const r = await runWatchdog(env, now);
    expect(r.action).toBe("alert");
    expect(sent[0]!.to).toEqual(["ops@example.com"]);
    expect(sent[0]!.subject).toContain("needs attention");
    expect(JSON.parse(files.files["ops/watchdog-state.json"]!).alertedAt).toBe(now.toISOString());
    expect((await runWatchdog(env, new Date(now.getTime() + 3_600_000))).action).toBe("quiet");
  });
});
