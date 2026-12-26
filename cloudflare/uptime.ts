// Outside uptime check: a small Worker of its own, so it still runs when the app's Worker is down.
// Every 10 minutes it opens the live site the way a visitor does and emails on a change: once when it
// goes down (again every 6 hours while it stays down) and once when it is back. It replaces the GitHub
// workflow, which stops whenever GitHub Actions does. Email goes through Cloudflare's own binding, so it
// doesn't depend on Resend or hold a key. It leaves the database to the hourly watchdog: asking every 10
// minutes would keep the free Neon database awake. It can't report an outage of Cloudflare itself.
//
// Set up and deploy: docs/RUNBOOK.md, section 2.

import { decide } from "./watchdog";

export interface UptimeEnv {
  SITE: string;
  /** Verified Cloudflare destination addresses, comma separated. A secret, because the repository is public. */
  ALERT_TO?: string;
  ALERT_FROM: string;
  STATE: { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void> };
  EMAIL: { send(mail: { to: string[]; from: string; subject: string; text: string }): Promise<unknown> };
}

const PATHS = ["/api/health/live", "/auth"];
const STATE_KEY = "uptime-state";
const RETRY_MS = 30_000;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function checkOnce(site: string): Promise<string[]> {
  const answers = await Promise.all(
    PATHS.map(async (path) => {
      try {
        const res = await fetch(`${site}${path}`, { headers: { "user-agent": "stakethread-uptime" }, signal: AbortSignal.timeout(15_000) });
        await res.body?.cancel();
        return res.ok ? null : `${path} answered HTTP ${res.status}.`;
      } catch {
        return `${path} did not answer.`;
      }
    }),
  );
  return answers.filter((a) => a !== null);
}

/** What is wrong, or an empty list. Looks twice, so one slow start emails nobody. */
export async function checkSite(site: string, pause = wait): Promise<string[]> {
  const first = await checkOnce(site);
  if (first.length === 0) return first;
  await pause(RETRY_MS);
  return checkOnce(site);
}

export async function runUptime(env: UptimeEnv, now = new Date(), pause = wait): Promise<{ problems: string[]; action: string; sent: boolean }> {
  const problems = await checkSite(env.SITE, pause);
  const saved = await env.STATE.get(STATE_KEY);
  const prev = saved ? (JSON.parse(saved) as { problems: string[]; alertedAt: string | null }) : { problems: [], alertedAt: null };
  const action = decide(prev, problems, now);
  if (action === "quiet") return { problems, action, sent: false };
  const down = action === "alert";
  const to = (env.ALERT_TO ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  try {
    if (to.length === 0) throw new Error("ALERT_TO is not set");
    await env.EMAIL.send({
      to,
      from: env.ALERT_FROM,
      subject: down ? "Stakethread is down" : "Stakethread is back up",
      text: [...(down ? problems : ["The site answers again. Before that:", ...prev.problems]), "", `${env.SITE}, checked ${now.toISOString()}.`, "What to do: docs/RUNBOOK.md, section 2."].join("\n"),
    });
  } catch (err) {
    // Nothing is saved, so the next run tries the email again.
    console.error("uptime email failed", err instanceof Error ? err.message : String(err));
    return { problems, action, sent: false };
  }
  await env.STATE.put(STATE_KEY, JSON.stringify({ problems, alertedAt: down ? now.toISOString() : null }));
  return { problems, action, sent: true };
}

const worker = {
  async scheduled(_event: unknown, env: UptimeEnv, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(runUptime(env).then((r) => console.log("uptime", JSON.stringify(r))));
  },
};
export default worker;
