import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./crypto";
import { computeEntryHash, GENESIS_HASH, verifyAuditRows } from "./audit-chain";
import { buildOtpAuthUri, generateTotpCode, generateTotpSecret, verifyTotpCode } from "./totp";
import { checkLockout, clearLockout, recordFailedAttempt, resetAllLockouts } from "./lockout";
import { hashPassword, runDummyPasswordWork, signSessionToken, verifyPassword, verifySessionToken } from "./auth";
import { verifyCsrfOrigin } from "./csrf";
import { checkRateLimit, rateLimitHeaders, resetRateLimits } from "./rate-limit";
import { CircuitBreaker } from "@/lib/resilience/circuit-breaker";
import { getDb } from "@/db";
import { requester, signIn } from "@/test/session";
import { GET as liveGet } from "@/app/api/health/live/route";
import { GET as readyGet } from "@/app/api/health/ready/route";
import { GET as metricsGet } from "@/app/api/metrics/route";
import { GET as complianceStatusGet } from "@/app/api/compliance/status/route";
import { GET as complianceReportGet } from "@/app/api/compliance/report/route";
import { POST as complianceErasurePost } from "@/app/api/compliance/erasure/route";
import { POST as auditVerifyPost } from "@/app/api/audit/verify/route";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-hardening-test-"));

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

describe("Envelope AES-256-GCM + HKDF-SHA256 + AAD binding", () => {
  it("encrypts and decrypts cleanly with matching startupId|recordId AAD", () => {
    const ct = encryptSecret("Confidential CS review remark — confirm AoA clause 14", "startup-1", "draft-99");
    expect(ct.startsWith("enc:v1:")).toBe(true);
    expect(ct).not.toContain("Confidential");
    expect(decryptSecret(ct, "startup-1", "draft-99")).toBe("Confidential CS review remark — confirm AoA clause 14");
  });

  it("rejects decryption on AAD startupId mismatch, recordId mismatch, or ciphertext tampering", () => {
    const ct = encryptSecret("Top secret board remark", "startup-A", "rec-1");
    // Cross-startup transplant must fail (different HKDF DEK + different AAD)
    expect(() => decryptSecret(ct, "startup-B", "rec-1")).toThrow();
    // Same startup, different recordId must fail (AAD mismatch)
    expect(() => decryptSecret(ct, "startup-A", "rec-2")).toThrow();
    // Flip one bit of the ciphertext payload. (Editing a base64 character directly can land in
    // the padding bits, which decoders ignore, so it would sometimes not change the bytes at all.)
    const parts = ct.split(":");
    const bytes = Buffer.from(parts[4]!, "base64");
    bytes[bytes.length - 1]! ^= 0x01;
    const tampered = `${parts.slice(0, 4).join(":")}:${bytes.toString("base64")}`;
    expect(() => decryptSecret(tampered, "startup-A", "rec-1")).toThrow();
  });
});

describe("Tamper-evident SHA-256 corporate audit hash chain", () => {
  it("verifies an intact chain and pinpoints exact sequence on tampering", () => {
    const t1 = new Date("2026-11-26T10:00:00.000Z");
    const t2 = new Date("2026-11-26T10:05:00.000Z");
    const h1 = computeEntryHash(GENESIS_HASH, {
      seq: 1,
      startupId: "s1",
      actor: "CS",
      action: "instrument.created",
      resourceType: "instrument",
      resourceId: "i1",
      summary: "Issued 100k shares",
      metadata: { shares: 100_000 },
      createdAtIso: t1.toISOString(),
    });
    const h2 = computeEntryHash(h1, {
      seq: 2,
      startupId: "s1",
      actor: "CS",
      action: "draft.human_reviewed",
      resourceType: "draft",
      resourceId: "d1",
      summary: "Reviewed PAS-3 draft",
      metadata: { status: "reviewed_by_human" },
      createdAtIso: t2.toISOString(),
    });

    const rows = [
      {
        id: "a1",
        seq: 1,
        startupId: "s1",
        actor: "CS",
        action: "instrument.created",
        resourceType: "instrument",
        resourceId: "i1",
        summary: "Issued 100k shares",
        metadata: { shares: 100_000 },
        prevHash: GENESIS_HASH,
        entryHash: h1,
        createdAt: t1,
      },
      {
        id: "a2",
        seq: 2,
        startupId: "s1",
        actor: "CS",
        action: "draft.human_reviewed",
        resourceType: "draft",
        resourceId: "d1",
        summary: "Reviewed PAS-3 draft",
        metadata: { status: "reviewed_by_human" },
        prevHash: h1,
        entryHash: h2,
        createdAt: t2,
      },
    ];

    expect(verifyAuditRows(rows).valid).toBe(true);

    // Tamper with row 1 summary without updating hashes
    const tamperedRows = [{ ...rows[0]!, summary: "Issued 999k shares" }, rows[1]!];
    const check = verifyAuditRows(tamperedRows);
    expect(check.valid).toBe(false);
    expect(check.brokenAtSeq).toBe(1);
    expect(check.brokenEntryId).toBe("a1");
  });
});

describe("Hardened Auth: scrypt, RFC 6238 TOTP MFA, progressive lockout, HMAC sessions", () => {
  it("hashes and verifies passwords with random salt and supports dummy anti-enumeration work", () => {
    const h1 = hashPassword("StrongPass#2026");
    const h2 = hashPassword("StrongPass#2026");
    expect(h1).not.toBe(h2); // Unique 128-bit salts
    expect(verifyPassword("StrongPass#2026", h1)).toBe(true);
    expect(verifyPassword("WrongPass#2026", h1)).toBe(false);
    expect(() => runDummyPasswordWork("probe-pass")).not.toThrow();
  });

  it("generates and validates RFC 6238 6-digit TOTP tokens within ±1 step", () => {
    const secret = generateTotpSecret();
    expect(secret.length).toBe(32); // 160-bit Base32
    expect(buildOtpAuthUri("cs@demo.in", secret)).toContain("otpauth://totp/");
    const now = 1_760_000_000_000;
    const code = generateTotpCode(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, now)).toBe(true);
    expect(verifyTotpCode(secret, code, now + 30_000)).toBe(true);
    expect(verifyTotpCode(secret, code, now + 120_000)).toBe(false);
    expect(verifyTotpCode(secret, "000000", now)).toBe(code === "000000");
  });

  it("enforces progressive exponential lockout after 5 failed attempts and clears on success", () => {
    resetAllLockouts();
    const key = "victim@demo.in|10.0.0.1";
    const t0 = 1_760_000_000_000;
    for (let i = 0; i < 4; i++) {
      expect(recordFailedAttempt(key, t0 + i * 1000).locked).toBe(false);
    }
    const fifth = recordFailedAttempt(key, t0 + 4000);
    expect(fifth.locked).toBe(true);
    expect(fifth.retryAfterSec).toBe(30);
    const sixth = recordFailedAttempt(key, t0 + 40_000);
    expect(sixth.locked).toBe(true);
    expect(sixth.retryAfterSec).toBe(60);

    clearLockout(key);
    expect(checkLockout(key, t0 + 41_000).locked).toBe(false);
  });

  it("signs and verifies HMAC-SHA256 session tokens and rejects tampered tokens", () => {
    const token = signSessionToken({
      userId: "u1",
      email: "cs@demo.in",
      name: "CS Lead",
      role: "ca_cs",
      mfaVerified: true,
      sessionVersion: 1,
    });
    const verified = verifySessionToken(token);
    expect(verified?.userId).toBe("u1");
    expect(verifySessionToken(`${token}x`)).toBeNull();
  });
});

describe("CSRF Origin Enforcement & Sliding-Window Rate Limiter", () => {
  it("blocks cross-origin mutating requests while allowing same-origin and GET requests", () => {
    const badPost = new Request("http://localhost:3012/api/startups/kaveri-agritech/drafts", {
      method: "POST",
      headers: { host: "localhost:3012", origin: "https://evil.example.com" },
    });
    expect(verifyCsrfOrigin(badPost).allowed).toBe(false);

    const goodPost = new Request("http://localhost:3012/api/startups/kaveri-agritech/drafts", {
      method: "POST",
      headers: { host: "localhost:3012", origin: "http://localhost:3012" },
    });
    expect(verifyCsrfOrigin(goodPost).allowed).toBe(true);

    const crossSiteGet = new Request("http://localhost:3012/api/startups", {
      method: "GET",
      headers: { host: "localhost:3012", origin: "https://evil.example.com" },
    });
    expect(verifyCsrfOrigin(crossSiteGet).allowed).toBe(true);
  });

  it("enforces sliding-window rate limits with standard X-RateLimit and Retry-After headers", () => {
    resetRateLimits();
    const t0 = 1_760_000_000_000;
    const r1 = checkRateLimit("ip-1", { limit: 2, windowMs: 60_000 }, t0);
    const r2 = checkRateLimit("ip-1", { limit: 2, windowMs: 60_000 }, t0 + 100);
    const r3 = checkRateLimit("ip-1", { limit: 2, windowMs: 60_000 }, t0 + 200);
    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    const headers = rateLimitHeaders(r3);
    expect(headers["X-RateLimit-Remaining"]).toBe("0");
    expect(Number(headers["Retry-After"])).toBeGreaterThan(0);

    // Recovers after window slides past
    const r4 = checkRateLimit("ip-1", { limit: 2, windowMs: 60_000 }, t0 + 61_000);
    expect(r4.allowed).toBe(true);
  });
});

describe("3-State Circuit Breaker Failover", () => {
  it("transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED with automatic fallback", async () => {
    const cb = new CircuitBreaker({ name: "test-replica", failureThreshold: 2, cooldownMs: 1000, halfOpenSuccesses: 1 });
    const t0 = 1_760_000_000_000;

    const fail = async () => {
      throw new Error("replica timeout");
    };
    expect(await cb.execute(fail, () => "primary-fallback", t0)).toBe("primary-fallback");
    expect(cb.getState(t0)).toBe("CLOSED");
    expect(await cb.execute(fail, () => "primary-fallback", t0 + 10)).toBe("primary-fallback");
    expect(cb.getState(t0 + 20)).toBe("OPEN");

    // Fast-fail while OPEN without invoking action
    let invoked = false;
    const res = await cb.execute(
      async () => {
        invoked = true;
        return "ok";
      },
      () => "fast-fallback",
      t0 + 200,
    );
    expect(invoked).toBe(false);
    expect(res).toBe("fast-fallback");

    // Cooldown elapsed -> HALF_OPEN -> probe succeeds -> CLOSED
    expect(cb.getState(t0 + 1200)).toBe("HALF_OPEN");
    expect(await cb.execute(async () => "recovered", () => "fallback", t0 + 1200)).toBe("recovered");
    expect(cb.getState(t0 + 1200)).toBe("CLOSED");
  });
});

describe("Observability, Audit & Compliance API Endpoints", () => {
  it("serves live/ready probes, Prometheus metrics, verified audit chain, and downloadable DPDP compliance pack", async () => {
    const authed = requester(await signIn());
    const live = await liveGet();
    expect(live.status).toBe(200);

    // Without the operator token the probe is the light database check (no platform-wide audit chain).
    const light = await readyGet(new Request("http://localhost/api/health/ready"));
    expect(light.status).toBe(200);
    expect(((await light.json()) as { auditChain?: unknown }).auditChain).toBeUndefined();
    process.env.METRICS_TOKEN = "operator-token-for-tests-123";
    const ready = await readyGet(new Request("http://localhost/api/health/ready", { headers: { authorization: "Bearer operator-token-for-tests-123" } }));
    delete process.env.METRICS_TOKEN;
    expect(ready.status).toBe(200);
    const readyJson = (await ready.json()) as { ok: boolean; auditChain: { valid: boolean } };
    expect(readyJson.ok).toBe(true);
    expect(readyJson.auditChain.valid).toBe(true);

    const prom = await metricsGet(new Request("http://localhost/api/metrics"));
    expect(prom.status).toBe(200);
    const promText = await prom.text();
    expect(promText).toContain("stakethread_uptime_seconds");
    expect(promText).toContain("stakethread_audit_chain_length");

    expect((await complianceStatusGet(new Request("http://localhost/api/compliance/status"))).status).toBe(401);
    const compStatus = await complianceStatusGet(authed("http://localhost/api/compliance/status"));
    expect(compStatus.status).toBe(200);
    const compJson = (await compStatus.json()) as {
      frameworks: unknown[];
      encryption: { algorithm: string; encryptedReviewNotes: number };
    };
    expect(compJson.frameworks).toHaveLength(4);
    expect(compJson.encryption.algorithm).toBe("AES-256-GCM");
    expect(compJson.encryption.encryptedReviewNotes).toBeGreaterThan(0);

    const mdReport = await complianceReportGet(authed("http://localhost/api/compliance/report?format=markdown"));
    expect(mdReport.status).toBe(200);
    const mdText = await mdReport.text();
    expect(mdText).toContain("DPDP Readiness Pack");
    expect(mdText).toContain("not legal");

    const erasure = await complianceErasurePost(
      authed("http://localhost/api/compliance/erasure", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          startupSlug: "kaveri-agritech",
          subjectLabel: "Former Prospective Investor",
          reason: "Unit test synthetic DPDP drill",
        }),
      }),
    );
    expect(erasure.status).toBe(200);
    const erasureJson = (await erasure.json()) as { ok: boolean; anonymizedLinks: number };
    expect(erasureJson.ok).toBe(true);
    expect(erasureJson.anonymizedLinks).toBeGreaterThanOrEqual(1);

    const verifyRes = await auditVerifyPost(authed("http://localhost/api/audit/verify", { method: "POST" }));
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as { verification: { valid: boolean; totalEntries: number } };
    expect(verifyJson.verification.valid).toBe(true);
    // Only the caller's companies' entries are verified (sign-ins and other tenants are not counted).
    expect(verifyJson.verification.totalEntries).toBeGreaterThanOrEqual(1);
  });
});
