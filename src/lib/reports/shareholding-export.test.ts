import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as reportsPost } from "@/app/api/startups/[slug]/reports/route";
import { readTrail } from "@/lib/audit/trail";
import { verifyAuditChain } from "@/lib/security/audit-chain";
import { indiaDate, type ShareholdingExport } from "./shareholding-export";
import { buildShareholdingPatternPdf } from "./shareholding-pdf";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-shp-export-"));
const SLUG = "kaveri-agritech";
const p = { params: Promise.resolve({ slug: SLUG }) };
const post = (who: ReturnType<typeof requester>, body: unknown, ip = "49.36.10.10") =>
  reportsPost(who(`http://localhost/api/startups/${SLUG}/reports`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) }), p);

let owner: ReturnType<typeof requester>;
let outsider: ReturnType<typeof requester>;

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  process.env.WEBHOOKS_DISABLED = "1";
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
  owner = requester(await signIn());
  const reg = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.90" },
      body: JSON.stringify({ email: "shp-outsider@example.com", name: "Sam Outsider", password: "Shp-Test-Passphrase-1234", acceptTerms: true, organisationName: "Elsewhere" }),
    }),
  );
  outsider = requester(readCookie(reg, "stakethread_session")!);
}, 90_000);

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe("indiaDate", () => {
  it("uses the Indian calendar date, not UTC", () => {
    // 20:00 UTC on 3 Dec is 01:30 on 4 Dec in India.
    expect(indiaDate(new Date("2026-12-03T20:00:00Z"))).toEqual({ iso: "2026-12-04", label: "4 December 2026" });
  });
});

describe("one-click shareholding pattern export", () => {
  let exp: ShareholdingExport;

  it("returns the pattern dated today with signatories, and logs the export with IP before returning", async () => {
    const res = await post(owner, { action: "exportShareholding" });
    expect(res.status).toBe(200);
    exp = ((await res.json()) as { export: ShareholdingExport }).export;
    expect(exp.asOf).toBe(indiaDate().iso);
    expect(exp.exportRef).toMatch(/^SHP-\d{8}-[0-9A-F]{8}$/);
    expect(exp.pattern.totalIssued).toBeGreaterThan(0);
    expect(exp.signatories.length).toBeGreaterThanOrEqual(2);
    // Names and holdings only: nothing like a PAN in the payload.
    expect(JSON.stringify(exp)).not.toMatch(/[A-Z]{5}\d{4}[A-Z]/);

    const db = await getDb();
    const [entry] = await db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.resourceId, exp.exportRef), eq(schema.auditLogs.action, "document.generated")));
    expect(entry).toBeTruthy();
    const t = readTrail(entry!.metadata)!;
    expect(t.network.ip).toBe("49.36.10.10");
    expect(t.category).toBe("export");
    expect(t.document?.asOf).toBe(exp.asOf);
    expect(t.actor.email).toBe("cs.lead@sutraledger.demo");
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it("draws a PDF and records its fingerprint for this export only", async () => {
    const blob = await buildShareholdingPatternPdf(exp);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(2000);

    const sha = "a".repeat(64);
    expect((await post(owner, { action: "exportShareholdingHash", exportRef: exp.exportRef, sha256: sha })).status).toBe(200);
    expect((await post(owner, { action: "exportShareholdingHash", exportRef: "SHP-20261204-00000000", sha256: sha })).status).toBe(404);
  });

  it("another organisation can neither export nor attach a fingerprint", async () => {
    expect((await post(outsider, { action: "exportShareholding" })).status).toBe(404);
    expect((await post(outsider, { action: "exportShareholdingHash", exportRef: exp.exportRef, sha256: "b".repeat(64) })).status).toBe(404);
  });
});
