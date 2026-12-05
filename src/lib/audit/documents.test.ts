import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { POST as documentPost } from "@/app/api/audit/document/route";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { auditWhereFields } from "./view";
import { readTrail } from "./trail";
import { DOCUMENT_KINDS } from "./documents";

/**
 * Every document the browser builds is recorded before it is saved: who, whose account, from where.
 * The route must never let someone write entries for a company they can't see, or for a kind their role
 * doesn't cover (an investor can't log a full cap table export).
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-doc-audit-"));
const json = { "content-type": "application/json" };
const SHA = "a".repeat(64);

let owner: ReturnType<typeof requester>;
let outsider: ReturnType<typeof requester>;
let investor: ReturnType<typeof requester>;
let slug: string;
let startupId: string;

async function register(email: string, org?: string) {
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "cf-connecting-ip": `198.51.100.${Math.floor(Math.random() * 200) + 1}` },
      body: JSON.stringify({ email, name: email.split("@")[0], password: "Str0ngPassphrase!", acceptTerms: true, ...(org ? { organisationName: org } : { accountType: "investor" }) }),
    }),
  );
  expect(res.status, await res.clone().text()).toBe(201);
  return requester(readCookie(res, "stakethread_session")!);
}

const post = (who: ReturnType<typeof requester>, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  documentPost(who("http://localhost/api/audit/document", { method: "POST", headers: { ...json, ...headers }, body: JSON.stringify(body) }));

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  process.env.WEBHOOKS_DISABLED = "1";
  delete (globalThis as { __db?: unknown }).__db;
  await getDb();
  owner = requester(await signIn());
  outsider = await register("doc-outsider@example.com", "Outsider Org");
  investor = await register("doc-investor@example.com");
  const db = await getDb();
  const me = (await (await meGet(owner("http://localhost/api/auth/me"))).json()) as { user: { id: string } };
  const [m] = await db.select().from(schema.orgMemberships).where(eq(schema.orgMemberships.userId, me.user.id)).limit(1);
  const [s] = await db.select().from(schema.startups).where(eq(schema.startups.firmId, m!.firmId)).limit(1);
  slug = s!.slug;
  startupId = s!.id;
  const invMe = (await (await meGet(investor("http://localhost/api/auth/me"))).json()) as { user: { id: string } };
  await db.insert(schema.companyMemberships).values({ startupId, userId: invMe.user.id, role: "investor", holderName: "Doc Investor" });
}, 90_000);

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe("POST /api/audit/document", () => {
  it("records a company document with actor, company, network and file hash", async () => {
    const res = await post(owner, { kind: "board_pack", title: "Q3 board pack", format: "pdf", startupSlug: slug, asOf: "2026-12-05", sha256: SHA }, { "cf-connecting-ip": "49.36.1.1" });
    expect(res.status, await res.clone().text()).toBe(201);
    const { ref } = (await res.json()) as { ref: string };
    const db = await getDb();
    const [row] = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.id, ref)).limit(1);
    expect(row!.startupId).toBe(startupId);
    expect(row!.action).toBe("document.generated");
    const trail = readTrail(row!.metadata)!;
    expect(trail.network.ip).toBe("49.36.1.1");
    expect(trail.document).toMatchObject({ kind: "board_pack", format: "pdf", sha256: SHA, asOf: "2026-12-05" });
    expect(trail.actor.userId).toBeTruthy();
  });

  it("records organisation documents (letterhead) without a company", async () => {
    const res = await post(owner, { kind: "letterhead", title: "Acme letterhead", format: "docx" });
    expect(res.status).toBe(201);
    const db = await getDb();
    const [row] = await db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.seq)).limit(1);
    expect(row!.startupId).toBeNull();
    expect(readTrail(row!.metadata)!.account.firmId).toBeTruthy();
  });

  it("hides other companies: an outsider gets 404 and nothing is written", async () => {
    const db = await getDb();
    const before = (await db.select().from(schema.auditLogs)).length;
    const res = await post(outsider, { kind: "cap_table_csv", title: "x", format: "csv", startupSlug: slug });
    expect(res.status).toBe(404);
    expect((await db.select().from(schema.auditLogs)).length).toBe(before);
  });

  it("lets an investor log only their own certificates, not a full cap table export", async () => {
    expect((await post(investor, { kind: "cap_table_xlsx", title: "x", format: "xlsx", startupSlug: slug })).status).toBe(403);
    expect((await post(investor, { kind: "own_share_certificates", title: "My SH-1", format: "print", startupSlug: slug })).status).toBe(201);
  });

  it("rejects unknown kinds, formats, bad hashes and company kinds without a company", async () => {
    expect((await post(owner, { kind: "anything", title: "x", format: "pdf", startupSlug: slug })).status).toBe(400);
    expect((await post(owner, { kind: "board_pack", title: "x", format: "exe", startupSlug: slug })).status).toBe(400);
    expect((await post(owner, { kind: "board_pack", title: "x", format: "pdf", startupSlug: slug, sha256: "nothex" })).status).toBe(400);
    expect((await post(owner, { kind: "board_pack", title: "x", format: "pdf" })).status).toBe(400);
  });

  it("needs a session", async () => {
    const res = await documentPost(new Request("http://localhost/api/audit/document", { method: "POST", headers: json, body: JSON.stringify({ kind: "letterhead", title: "x", format: "pdf" }) }));
    expect(res.status).toBe(401);
  });

  it("every kind names a real permission and scope", () => {
    for (const k of Object.values(DOCUMENT_KINDS)) {
      expect(["company", "organisation"]).toContain(k.scope);
      expect(k.permission).toMatch(/^[a-z_]+:[a-z_]+$/);
    }
  });
});

describe("network on older-style audit entries", () => {
  it("shows IP and VPN verdict from the network block when there is no full trail", () => {
    const w = auditWhereFields({ network: { ip: "89.187.1.1", ipVersion: 4, country: "NL", region: null, city: null, asn: 9009, asOrg: "M247", kind: "vpn", vpnSuspected: true, reasons: ["AS9009 M247"], userAgent: "x" } });
    expect(w).toMatchObject({ ip: "89.187.1.1", country: "NL", vpnSuspected: true, network: "AS9009 · M247" });
  });

  it("appendAuditEntry still works outside a request (scripts, cron) and adds no network", async () => {
    const row = await appendAuditEntry({ actor: "script", action: "test.run", resourceType: "t", resourceId: "1", summary: "s", silentRealtime: true });
    expect(row.metadata).toEqual({});
  });
});
