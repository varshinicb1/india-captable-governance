import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

/** Runs the script with stand-ins for wrangler and curl, so nothing leaves this machine. */
function rollback(wranglerExit: number, ...args: string[]) {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "rollback-"));
  const stub = (name: string, body: string) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  stub("npx", `echo "npx $*" >> "${bin}/calls"; case "$*" in *"wrangler rollback"*) exit ${wranglerExit};; esac`);
  stub("curl", "exit 0");
  stub("sleep", "exit 0");
  const r = spawnSync("bash", ["scripts/rollback.sh", ...args], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8" });
  return { status: r.status, err: r.stderr, out: r.stdout, calls: fs.readFileSync(path.join(bin, "calls"), "utf8") };
}

it("rolls back to the version asked for, or the one before", () => {
  const named = rollback(0, "abc-123");
  expect(named).toMatchObject({ status: 0 });
  expect(named.calls).toContain("wrangler rollback abc-123 --yes");
  expect(rollback(0).calls).toContain("wrangler rollback --yes");
});

it("says what to do instead when Cloudflare refuses a version from before Books", () => {
  const r = rollback(1, "old-version");
  expect(r.status).toBe(1);
  expect(r.err).toContain("NOT ROLLED BACK");
  expect(r.err).toContain("books-switch.ts off");
  expect(r.err).toContain("migrations");
  expect(r.out).not.toContain("OK:");
});
