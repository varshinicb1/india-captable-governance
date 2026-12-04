import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { eq } from "drizzle-orm";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { GET as auditGet } from "@/app/api/audit/route";
import { classifyNetwork } from "./network";
import { buildTrailMeta, readTrail, recordAudit, recordSensitiveView, sha256Hex } from "./trail";
import { verifyAuditChain } from "@/lib/security/audit-chain";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-audit-trail-"));
const h = (init: Record<string, string>) => new Headers(init);

describe("classifyNetwork (VPN detection)", () => {
  it("flags Tor from Cloudflare's T1 country code", () => {
    const n = classifyNetwork(h({ "cf-connecting-ip": "185.220.101.1" }), { country: "T1", asn: 4224, asOrganization: "Calyx" });
    expect(n.kind).toBe("tor");
    expect(n.vpnSuspected).toBe(true);
  });
  it("flags a known VPN network by ASN", () => {
    const n = classifyNetwork(h({ "cf-connecting-ip": "89.187.1.1" }), { country: "NL", asn: 9009, asOrganization: "M247 Europe SRL" });
    expect(n.kind).toBe("vpn");
    expect(n.reasons[0]).toMatch(/AS9009/);
  });
  it("flags a VPN by the network owner's name", () => {
    const n = classifyNetwork(h({ "cf-connecting-ip": "10.1.1.1" }), { asn: 999999, asOrganization: "Example VPN Services Ltd" });
    expect(n.kind).toBe("vpn");
  });
  it("flags data-centre networks and privacy relays", () => {
    expect(classifyNetwork(h({ "cf-connecting-ip": "1.1.1.1" }), { asn: 14061, asOrganization: "DIGITALOCEAN-ASN" }).kind).toBe("hosting");
    expect(classifyNetwork(h({ "cf-connecting-ip": "1.1.1.1" }), { asn: 36183, asOrganization: "Akamai Technologies" }).kind).toBe("relay");
  });
  it("leaves an Indian home broadband connection unflagged", () => {
    const n = classifyNetwork(h({ "cf-connecting-ip": "49.36.1.1", "user-agent": "Mozilla/5.0" }), { country: "IN", asn: 55836, asOrganization: "Reliance Jio Infocomm Limited" });
    expect(n).toMatchObject({ kind: "direct", vpnSuspected: false, country: "IN", asn: 55836, ip: "49.36.1.1", ipVersion: 4 });
  });
  it("flags proxy headers that disagree with Cloudflare, and trusts CF-Connecting-IP over a forged X-Forwarded-For", () => {
    const n = classifyNetwork(h({ "cf-connecting-ip": "49.36.1.1", "x-forwarded-for": "8.8.8.8" }), { asn: 55836, asOrganization: "Reliance Jio" });
    expect(n.ip).toBe("49.36.1.1");
    expect(n.kind).toBe("proxy");
  });
  it("says 'unknown' off Cloudflare instead of claiming no VPN", () => {
    const n = classifyNetwork(h({ "x-forwarded-for": "203.0.113.9" }), null);
    expect(n.kind).toBe("unknown");
    expect(n.vpnSuspected).toBe(false);
  });
});

describe("audit trail entries", () => {
  let ownerCookie: string;
  let outsiderCookie: string;
  let ownerId: string;
  let ownerFirmId: string;

  beforeAll(async () => {
    process.env.PGLITE_DIR = tmpDir;
    delete process.env.DATABASE_URL;
    process.env.WEBHOOKS_DISABLED = "1";
    const g = globalThis as unknown as { __db?: unknown };
    delete g.__db;
    await getDb();
    ownerCookie = await signIn();
    const reg = await registerPost(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.71" },
        body: JSON.stringify({ email: "trail-outsider@example.com", name: "Tara Outsider", password: "Trail-Test-Passphrase-1234", acceptTerms: true, organisationName: "Outsider Org" }),
      }),
    );
    expect(reg.status).toBe(201);
    outsiderCookie = readCookie(reg, "stakethread_session")!;
    const me = (await (await meGet(requester(ownerCookie)("http://localhost/api/auth/me"))).json()) as { user: { id: string } };
    ownerId = me.user.id;
    const db = await getDb();
    const [m] = await db.select().from(schema.orgMemberships).where(eq(schema.orgMemberships.userId, ownerId)).limit(1);
    ownerFirmId = m!.firmId;
  }, 90_000);

  afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  it("records who, whose account, IP, VPN verdict and a document hash, inside the hash chain", async () => {
    const db = await getDb();
    const [startup] = await db.select().from(schema.startups).where(eq(schema.startups.firmId, ownerFirmId)).limit(1);
    const req = new Request("http://localhost/x", { headers: { "cf-connecting-ip": "89.187.1.1", "user-agent": "vitest" } });
    (req as unknown as { cf: unknown }).cf = { asn: 9009, asOrganization: "M247", country: "NL" };
    const entry = await recordAudit(
      req,
      {
        userId: ownerId,
        name: "CS Lead",
        email: "cs.lead@sutraledger.demo",
        firmId: ownerFirmId,
        orgRole: "owner",
        startup: { id: startup!.id, slug: startup!.slug, name: startup!.name, firmId: ownerFirmId },
        memberships: { orgs: [{ firmId: ownerFirmId, firmName: "Seed firm", role: "owner" }] },
      },
      {
        action: "document.generated",
        resourceType: "shareholding_pattern",
        resourceId: "test-1",
        summary: "Shareholding pattern exported",
        document: { kind: "shareholding_pattern", title: "Shareholding pattern", asOf: "2026-12-04", content: "pdf-bytes" },
      },
    );
    expect(entry).not.toBeNull();
    expect(entry!.startupId).toBe(startup!.id);
    expect(entry!.summary).toMatch(/VPN\/proxy likely/);
    const trail = readTrail(entry!.metadata)!;
    expect(trail.actor).toMatchObject({ userId: ownerId, email: "cs.lead@sutraledger.demo", role: "owner" });
    expect(trail.account).toMatchObject({ firmId: ownerFirmId, startupId: startup!.id, via: "organisation" });
    expect(trail.network).toMatchObject({ ip: "89.187.1.1", kind: "vpn", vpnSuspected: true, country: "NL" });
    expect(trail.document?.sha256).toBe(sha256Hex("pdf-bytes"));
    // The trail is part of the hashed payload: the chain still verifies.
    expect((await verifyAuditChain()).valid).toBe(true);
  });

  it("names the acting person's own organisation when they work on another account", async () => {
    const t = await buildTrailMeta(new Request("http://x/", { headers: { "cf-connecting-ip": "49.36.1.1" } }), {
      userId: "u1",
      name: "Firm Staff",
      email: "staff@firm.example",
      firmId: "client-firm",
      companyRole: "client_user",
      memberships: { orgs: [{ firmId: "ca-firm", firmName: "Mehta & Co", role: "professional" }] },
    }, { action: "x", resourceType: "y", resourceId: "z", summary: "s" });
    expect(t.account).toMatchObject({ firmId: "client-firm", actorFirmId: "ca-firm", actorFirmName: "Mehta & Co", via: "company" });
  });

  it("records guests (link signers) without a user id", async () => {
    const t = await buildTrailMeta(new Request("http://x/"), { guest: true, label: "Asha Rao", email: "asha@example.com", via: "esign_link" }, {
      action: "esign.viewed",
      resourceType: "esign_envelope",
      resourceId: "env1",
      summary: "Opened",
      startupId: null,
    });
    expect(t.actor).toMatchObject({ userId: null, guestVia: "esign_link", email: "asha@example.com" });
    expect(t.account.via).toBe("guest");
  });

  it("collapses repeat views within a minute", async () => {
    const who = { userId: ownerId, name: "CS Lead", email: "cs.lead@sutraledger.demo", firmId: ownerFirmId };
    const input = { action: "captable.viewed", resourceType: "captable", resourceId: `ct-${Date.now()}`, summary: "Viewed cap table", firmId: ownerFirmId, startupId: null };
    expect(await recordSensitiveView(null, who, input)).not.toBeNull();
    expect(await recordSensitiveView(null, who, input)).toBeNull();
  });

  it("shows organisation-level entries to that organisation's admins only", async () => {
    await recordAudit(null, { userId: ownerId, name: "CS Lead", email: "cs.lead@sutraledger.demo", firmId: ownerFirmId, orgRole: "owner" }, {
      action: "export.generated",
      category: "export",
      resourceType: "org_report",
      resourceId: "org-report-1",
      summary: "Organisation report SECRET-ORG-MARKER",
      firmId: ownerFirmId,
      startupId: null,
    });
    const own = await (await auditGet(requester(ownerCookie)("http://localhost/api/audit?limit=250"))).text();
    expect(own).toContain("SECRET-ORG-MARKER");
    const other = await (await auditGet(requester(outsiderCookie)("http://localhost/api/audit?limit=250"))).text();
    expect(other).not.toContain("SECRET-ORG-MARKER");
    expect(other).not.toContain("89.187.1.1");
    expect(other).not.toContain("Shareholding pattern exported");
  });

  it("logout revokes the session, clears the cookie and logs IP", async () => {
    const cookie = await signIn();
    const res = await logoutPost(requester(cookie)("http://localhost/api/auth/logout", { method: "POST", headers: { "cf-connecting-ip": "49.36.7.7" } }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    const after = await meGet(requester(cookie)("http://localhost/api/auth/me"));
    const body = (await after.json()) as { user?: unknown };
    expect(after.status === 401 || !body.user).toBe(true);
    const db = await getDb();
    const rows = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, "auth.logout"));
    expect(rows.some((r) => readTrail(r.metadata)?.network.ip === "49.36.7.7")).toBe(true);
  });

  it("a form post to logout redirects to sign-in", async () => {
    const cookie = await signIn();
    const res = await logoutPost(
      requester(cookie)("http://localhost/api/auth/logout", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "" }),
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toMatch(/\/auth\?signedOut=1$/);
  });
});
