#!/usr/bin/env node
/**
 * Worker bundle budget. Cloudflare's free plan rejects Workers over 3 MiB gzipped, and every
 * feature adds server code, so CI fails well before that line.
 *
 * Run after `npm run cf:build`:
 *   npm run check:worker-size
 * Env: WORKER_BUDGET_KIB (default 2990) fails above it; WORKER_WARN_KIB (default 2930) warns.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LIMIT = 3072;
const BUDGET = Number(process.env.WORKER_BUDGET_KIB || 2990);
const WARN = Number(process.env.WORKER_WARN_KIB || 2930);

if (!existsSync(".open-next/worker.js")) {
  console.error("No .open-next/worker.js. Run `npm run cf:build` first.");
  process.exit(2);
}
const out = mkdtempSync(join(tmpdir(), "worker-size-"));
const res = spawnSync("npx", ["wrangler", "deploy", "--dry-run", "--outdir", out], { encoding: "utf8" });
rmSync(out, { recursive: true, force: true });
const text = `${res.stdout}\n${res.stderr}`;
const m = text.match(/gzip:\s*([\d.]+)\s*KiB/);
if (!m) {
  console.error(text);
  console.error("Could not read the Worker size from wrangler.");
  process.exit(2);
}
const kib = Number(m[1]);
const line = `Worker size: ${kib.toFixed(0)} KiB gzip (budget ${BUDGET}, Cloudflare free limit ${LIMIT}, headroom ${(BUDGET - kib).toFixed(0)} KiB)`;
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFileSync } = await import("node:fs");
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${line}\n`);
}
if (kib > BUDGET) {
  console.error(`::error::${line}. Lazy-load the new library in the browser or alias it to a server stub in next.config.ts.`);
  process.exit(1);
}
if (kib > WARN) console.warn(`::warning::${line}`);
else console.log(line);
