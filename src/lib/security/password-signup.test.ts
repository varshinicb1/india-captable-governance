import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as forgotPost } from "@/app/api/auth/password/forgot/route";
import { POST as resetPost } from "@/app/api/auth/password/reset/route";
import { hashPassword, verifyPassword } from "./auth";
import { passwordLength, passwordPolicyErrors, passwordRules } from "./password-policy";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-password-test-"));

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

const json = { "content-type": "application/json" };

function register(body: Record<string, unknown>, ip: string) {
  return registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "x-forwarded-for": ip },
      body: JSON.stringify({ accountType: "company", organisationName: "Probe Pvt Ltd", acceptTerms: true, ...body }),
    }),
  );
}

function login(email: string, password: string, ip: string) {
  return loginPost(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { ...json, "x-forwarded-for": ip },
      body: JSON.stringify({ email, password }),
    }),
  );
}

describe("password policy", () => {
  it("accepts a long passphrase without capitals or numbers", () => {
    expect(passwordPolicyErrors("correct horse battery staple")).toEqual([]);
  });

  it("still asks short passwords for mixed case and a number", () => {
    expect(passwordPolicyErrors("abcdefghijkl")).toHaveLength(2);
  });

  it("names the common word it found, so the person knows what to change", () => {
    expect(passwordPolicyErrors("Welcome2Stakethread!")[0]).toMatch(/"welcome"/);
  });

  it("rejects passwords containing the email's name part", () => {
    expect(passwordPolicyErrors("Ravikumar2026x", { email: "ravikumar@firm.in" })).toContain("Don't include your email address.");
  });

  it("checklist rules match the server's errors one for one", () => {
    for (const pw of ["short", "Welcome2Stakethread!", "Ravikumar2026x", "Tr1cky-Sunflower-88", "x".repeat(130)]) {
      const failed = passwordRules(pw, { email: "ravikumar@firm.in" }).filter((r) => !r.ok).map((r) => r.error);
      expect(failed).toEqual(passwordPolicyErrors(pw, { email: "ravikumar@firm.in" }));
    }
  });

  it("counts emoji and accents as one character each", () => {
    expect(passwordLength("🔐🔐🔐")).toBe(3);
    expect(passwordLength("é")).toBe(1);
    expect(passwordPolicyErrors("Ñandú-Ök-7💡💡")).toEqual([]);
  });
});

describe("password hashing and Unicode", () => {
  it("verifies a password typed with composed or decomposed accents", () => {
    const composed = "CaféSunrise2026";
    const decomposed = "CaféSunrise2026";
    const stored = hashPassword(composed);
    expect(verifyPassword(decomposed, stored)).toBe(true);
    expect(verifyPassword(composed, stored)).toBe(true);
    expect(verifyPassword("CafeSunrise2026", stored)).toBe(false);
  });

  it("still verifies hashes created before normalisation (raw text hashed)", () => {
    const raw = "CaféSunrise2026";
    const salt = crypto.randomBytes(16);
    const derived = crypto.scryptSync(raw, salt, 64, { N: 4096, r: 8, p: 1 });
    const legacy = `scrypt:4096:8:1:${salt.toString("hex")}:${derived.toString("hex")}`;
    expect(verifyPassword(raw, legacy)).toBe(true);
    expect(verifyPassword("WronǵPassword1", legacy)).toBe(false);
  });
});

describe("sign-up with a password", () => {
  it("doesn't use up the hourly sign-up limit on rejected passwords", async () => {
    const ip = "10.77.0.1";
    for (let i = 0; i < 12; i++) {
      const res = await register({ name: "Retry Person", email: "retry@probe.example", password: "short" }, ip);
      expect(res.status).toBe(400);
    }
    const ok = await register({ name: "Retry Person", email: "retry@probe.example", password: "Tr1cky-Sunflower-88" }, ip);
    expect(ok.status).toBe(201);
  });

  it("gives a clear message for a password over 128 characters", async () => {
    const res = await register({ name: "Long Person", email: "long@probe.example", password: `Aa1${"x".repeat(200)}` }, "10.77.0.2");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Use at most 128 characters.");
  });

  it("signs in straight after sign-up with symbols, spaces and Unicode in the password", async () => {
    const pw = "  Ünïcødé pass phrase with spaces & symbols #42  ";
    const res = await register({ name: "Uni Person", email: "uni@probe.example", password: pw }, "10.77.0.3");
    expect(res.status).toBe(201);
    expect((await login("uni@probe.example", pw, "10.77.0.4")).status).toBe(200);
    // The same password typed on a keyboard that sends decomposed accents.
    expect((await login("uni@probe.example", pw.normalize("NFD"), "10.77.0.5")).status).toBe(200);
    expect((await login("uni@probe.example", pw.trim(), "10.77.0.6")).status).toBe(401);
  });
});

describe("reset password", () => {
  it("rejects a password containing the email without using up the reset link", async () => {
    const email = "resetter@probe.example";
    expect((await register({ name: "Re Setter", email, password: "Tr1cky-Sunflower-88" }, "10.77.0.7")).status).toBe(201);

    const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await forgotPost(new Request("http://localhost/api/auth/password/forgot", { method: "POST", headers: json, body: JSON.stringify({ email }) }));
    const printed = spy.mock.calls.map((c) => String(c[0])).join("\n");
    spy.mockRestore();
    const link = printed.match(/https?:\/\/\S+/g)!.pop()!;
    const token = new URL(link).searchParams.get("token")!;

    const reset = (password: string) =>
      resetPost(new Request("http://localhost/api/auth/password/reset", { method: "POST", headers: json, body: JSON.stringify({ token, password }) }));

    const bad = await reset("Resetter-Rocks-2026");
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("Don't include your email address.");

    const good = await reset("Brand-New-Lantern-77");
    expect(good.status).toBe(200);
    expect((await login(email, "Brand-New-Lantern-77", "10.77.0.8")).status).toBe(200);
  });
});
