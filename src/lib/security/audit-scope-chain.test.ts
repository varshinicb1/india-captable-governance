import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { readCookie, requester } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as complianceStatus } from "@/app/api/compliance/status/route";
import { GET as auditGet } from "@/app/api/audit/route";
import { GET as ready } from "@/app/api/health/ready/route";
import { appendAuditEntry, verifyAuditChain, verifyAuditRows, verifyScopedAuditChain, dropAuditStartupForeignKey } from "./audit-chain";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-audit-scope-"));

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  delete process.env.METRICS_TOKEN;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

async function newCompanyUser(email: string, ip: string) {
  const reg = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": ip },
      body: JSON.stringify({ email, name: "New Founder", password: "Str0ngPassphrase!", acceptTerms: true, accountType: "company", organisationName: "Fresh Co" }),
    }),
  );
  expect(reg.status).toBe(201);
  return requester(readCookie(reg, "stakethread_session")!);
}

describe("Audit chain per tenant", () => {
  it("a new customer never sees other tenants' companies, users or platform audit chain", async () => {
    const platform = await verifyAuditChain();
    expect(platform.totalEntries).toBeGreaterThan(5);
    const me = await newCompanyUser("fresh@audit-scope.example", "192.0.2.90");

    const res = await complianceStatus(me("http://localhost/api/compliance/status"));
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toMatch(/kaveri|nilgiri/i);
    expect(body).not.toContain(platform.headHash);
    const snap = JSON.parse(body) as { auditChain: { totalEntries: number; valid: boolean }; authPosture: { usersCount: number } };
    expect(snap.auditChain.totalEntries).toBeLessThan(platform.totalEntries);
    expect(snap.auditChain.valid).toBe(true);
    expect(snap.authPosture.usersCount).toBe(1);

    const audit = await auditGet(me("http://localhost/api/audit"));
    const a = await audit.text();
    const v = (JSON.parse(a) as { verification: { totalEntries: number } }).verification;
    expect(v.totalEntries).toBeLessThan(platform.totalEntries);
    expect(a).not.toMatch(/kaveri|nilgiri/i);
  }, 120_000);

  it("the public readiness probe does not walk or reveal the platform chain", async () => {
    const res = await ready(new Request("http://localhost/api/health/ready"));
    const body = await res.text();
    expect(body).not.toContain("auditChain");
    expect(body).not.toContain("headHash");
  });

  it("deleting a company no longer reads as tampering, while a real edit still does", async () => {
    const db = await getDb();
    const [victim] = await db.select().from(schema.startups).where(eq(schema.startups.slug, "nilgiri-health-labs")).limit(1);
    const id = victim?.id ?? (await db.select().from(schema.startups).limit(1))[0]!.id;
    await appendAuditEntry({ startupId: id, actor: "t", action: "test.entry", resourceType: "startup", resourceId: id, summary: "s", silentRealtime: true });

    // What the old foreign key did on delete: startup_id set to NULL on the company's entries.
    await db.execute(sql`UPDATE "audit_logs" SET "startup_id" = NULL WHERE "startup_id" = ${id}`);
    const after = await verifyAuditChain();
    expect(after.valid).toBe(true);
    expect(after.detachedEntries).toBeGreaterThan(0);

    // A real edit is still caught.
    const rows = await db.select().from(schema.auditLogs).orderBy(schema.auditLogs.seq);
    const tampered = rows.map((r, i) => (i === 3 ? { ...r, summary: `${r.summary} (edited)` } : r));
    expect(verifyAuditRows(tampered).valid).toBe(false);
  });

  it("the foreign key that rewrote history is dropped", async () => {
    const db = await getDb();
    await dropAuditStartupForeignKey(db);
    const res = (await db.execute(sql`SELECT 1 FROM pg_constraint WHERE conname = 'audit_logs_startup_id_startups_id_fk'`)) as unknown as { rows: unknown[] };
    expect(res.rows.length).toBe(0);
  });

  it("scoped verification catches an edited entry in that tenant's own trail", async () => {
    const db = await getDb();
    const [s] = await db.select().from(schema.startups).where(eq(schema.startups.slug, "kaveri-agritech")).limit(1);
    expect((await verifyScopedAuditChain([s!.id])).valid).toBe(true);
    const [row] = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.startupId, s!.id)).limit(1);
    await db.update(schema.auditLogs).set({ summary: "rewritten" }).where(eq(schema.auditLogs.id, row!.id));
    const v = await verifyScopedAuditChain([s!.id]);
    expect(v.valid).toBe(false);
    expect(v.brokenEntryId).toBe(row!.id);
  });
});
