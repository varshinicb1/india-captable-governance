// Hourly self-check, run by the Worker's own cron (free, unlike GitHub's scheduled Actions, which
// in practice ran the uptime check only every 6 to 9 hours). It catches the failures that leave the
// Worker up but the product broken: database unreachable, nightly backup missing, email not set.
// Problems are emailed to OPS_ALERT_EMAIL (default info@mldynamic.com) through Resend, at most once
// every 6 hours for the same problem, plus one "all clear" email when it recovers.
// It cannot report the whole Worker being down; the GitHub uptime check and docs/RUNBOOK.md cover that.

import { BACKUP_PREFIX, type R2Like } from "./backup";

export interface WatchdogEnv {
  APP_BASE_URL?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  RESEND_API_KEY?: string;
  OPS_ALERT_EMAIL?: string;
  EMAIL_FROM?: string;
  FILES?: R2Like;
  WORKER_SELF_REFERENCE?: { fetch(req: Request): Promise<Response> };
}

export const WATCHDOG_CRON = "41 * * * *";
const STATE_KEY = "ops/watchdog-state.json";
const REPEAT_MS = 6 * 3_600_000;
const BACKUP_MAX_HOURS = 36;

interface State {
  problems: string[];
  alertedAt: string | null;
}

function origin(env: WatchdogEnv) {
  return (env.APP_BASE_URL || env.NEXT_PUBLIC_SITE_URL || "https://localhost").replace(/\/+$/, "");
}

/** Runs every check and returns plain-language problems (empty when all is well). */
export async function findProblems(env: WatchdogEnv, now = new Date()): Promise<string[]> {
  const problems: string[] = [];
  try {
    const req = new Request(`${origin(env)}/api/health/ready?light=1`, { headers: { "user-agent": "stakethread-watchdog" } });
    const res = env.WORKER_SELF_REFERENCE ? await env.WORKER_SELF_REFERENCE.fetch(req) : await fetch(req);
    if (!res.ok) problems.push(`The app's database check failed (HTTP ${res.status}). Sign-in and every page that reads data are likely down.`);
  } catch (err) {
    problems.push(`The app's database check could not run: ${err instanceof Error ? err.message : String(err)}.`);
  }
  if (env.FILES) {
    try {
      const latest = await env.FILES.get(`${BACKUP_PREFIX}latest.json`);
      const info = latest ? (JSON.parse(await latest.text()) as { createdAt?: string }) : null;
      const ageHours = info?.createdAt ? (now.getTime() - Date.parse(info.createdAt)) / 3_600_000 : null;
      if (ageHours === null) problems.push("No nightly database backup has been recorded.");
      else if (ageHours > BACKUP_MAX_HOURS) problems.push(`The last good database backup is ${Math.round(ageHours)} hours old (limit ${BACKUP_MAX_HOURS}).`);
    } catch (err) {
      problems.push(`Could not read the backup status from R2: ${err instanceof Error ? err.message : String(err)}.`);
    }
  }
  if (!env.RESEND_API_KEY) problems.push("RESEND_API_KEY is not set, so sign-up confirmations and password resets are not being sent.");
  return problems;
}

async function readState(env: WatchdogEnv): Promise<State> {
  try {
    const obj = await env.FILES?.get(STATE_KEY);
    if (obj) return JSON.parse(await obj.text()) as State;
  } catch {
    // A missing or unreadable state file just means "no alert sent yet".
  }
  return { problems: [], alertedAt: null };
}

async function sendAlert(env: WatchdogEnv, subject: string, lines: string[]): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;
  const to = (env.OPS_ALERT_EMAIL || "info@mldynamic.com").split(",").map((s) => s.trim()).filter(Boolean);
  const text = [...lines, "", `Checked ${new Date().toISOString()} by the hourly watchdog. Runbook: docs/RUNBOOK.md in the repository.`].join("\n");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM || "Stakethread watchdog <no-reply@mldynamic.com>", to, subject, text }),
  });
  if (!res.ok) console.warn("watchdog alert email failed", res.status);
  return res.ok;
}

/** Decides whether to email: new or changed problems now, the same problems again after 6 hours, and once on recovery. */
export function decide(prev: State, problems: string[], now: Date): "alert" | "recovered" | "quiet" {
  const same = prev.problems.length === problems.length && prev.problems.every((p, i) => p === problems[i]);
  if (problems.length === 0) return prev.problems.length > 0 ? "recovered" : "quiet";
  if (!same || !prev.alertedAt) return "alert";
  return now.getTime() - Date.parse(prev.alertedAt) >= REPEAT_MS ? "alert" : "quiet";
}

export async function runWatchdog(env: WatchdogEnv, now = new Date()): Promise<{ problems: string[]; action: string }> {
  const problems = await findProblems(env, now);
  const prev = await readState(env);
  const action = decide(prev, problems, now);
  let alertedAt = prev.alertedAt;
  if (action === "alert") {
    const sent = await sendAlert(env, `Stakethread needs attention: ${problems.length} problem${problems.length === 1 ? "" : "s"}`, problems.map((p) => `- ${p}`));
    if (sent) alertedAt = now.toISOString();
  } else if (action === "recovered") {
    await sendAlert(env, "Stakethread is healthy again", ["Every hourly check passed. Earlier problems:", ...prev.problems.map((p) => `- ${p}`)]);
    alertedAt = null;
  }
  if (action !== "quiet") await env.FILES?.put(STATE_KEY, JSON.stringify({ problems, alertedAt } satisfies State), { httpMetadata: { contentType: "application/json" } });
  return { problems, action };
}
