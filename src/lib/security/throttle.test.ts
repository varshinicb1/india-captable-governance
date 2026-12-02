import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { checkLockoutShared, clearLockoutShared, consumeRateLimit, recordFailureShared } from "./throttle";
import { POST as loginPost } from "@/app/api/auth/login/route";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-throttle-test-"));

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Database-backed throttling", () => {
  it("limits per window and reports a retry time", async () => {
    for (let i = 0; i < 3; i++) expect((await consumeRateLimit("t:window", 3, 60_000)).allowed).toBe(true);
    const blocked = await consumeRateLimit("t:window", 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect((await consumeRateLimit("t:other", 3, 60_000)).allowed).toBe(true);
  });

  it("locks after five failures and clears on success", async () => {
    for (let i = 0; i < 4; i++) expect((await recordFailureShared("t:lock")).locked).toBe(false);
    expect((await recordFailureShared("t:lock")).locked).toBe(true);
    expect((await checkLockoutShared("t:lock")).locked).toBe(true);
    await clearLockoutShared("t:lock");
    expect((await checkLockoutShared("t:lock")).locked).toBe(false);
  });

  it("locks out repeated wrong passwords at the login route", async () => {
    const attempt = () =>
      loginPost(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" },
          body: JSON.stringify({ email: "cs.lead@sutraledger.demo", password: "WrongPassword#1" }),
        }),
      );
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await attempt()).status);
    expect(statuses.slice(0, 4).every((s) => s === 401)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});
