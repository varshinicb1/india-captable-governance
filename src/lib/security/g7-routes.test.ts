import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import * as SEC from "@/app/api/security/[...path]/route";
import { GET as V1 } from "@/app/api/v1/[...path]/route";
import { GET as privacyGet, POST as privacyPost, PATCH as privacyPatch } from "@/app/api/startups/[slug]/privacy/route";
import { GET as auditGet } from "@/app/api/audit/route";
import { GET as startupGet } from "@/app/api/startups/[slug]/route";

const pp = (path: string[]) => ({ params: Promise.resolve({ path }) });
const seg = (url: string, base: string) => new URL(url).pathname.replace(base, "").split("/").filter(Boolean);
const sec = (m: "GET" | "POST" | "PUT" | "DELETE") => (req: Request) => SEC[m](req, pp(seg(req.url, "/api/security/")));
const v1 = (req: Request) => V1(req, pp(seg(req.url, "/api/v1/")));
const keysGet = sec("GET"), keysPost = sec("POST"), keyDelete = sec("DELETE"), policyGet = sec("GET"), policyPut = sec("PUT");
const feedPost = sec("POST"), feedDelete = sec("DELETE"), webhooksPost = sec("POST");
const companiesGet = v1, deadlinesGet = v1;
const capTableGet = (req: Request, _p?: unknown) => v1(req);
const feedGet = (req: Request, _p?: unknown) => v1(req);
const exportGet = (req: Request, c: { params: Promise<{ slug: string }> }) => privacyGet(new Request(`${req.url}${req.url.includes("?") ? "&" : "?"}export=zip`, req), c);
const auditExportGet = (req: Request) => auditGet(new Request(req.url.replace("/api/audit/export", "/api/audit").replace("?format=json", "?export=json").replace(/\/api\/audit$/, "/api/audit?export=csv"), req));
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-g7-"));
const SLUG = "kaveri-agritech";
const p = <T extends Record<string, string>>(v: T) => ({ params: Promise.resolve(v) });
const bearer = (token: string, url: string, ip = "198.51.100.20") => new Request(url, { headers: { authorization: `Bearer ${token}`, "cf-connecting-ip": ip } });
const json = (method: string, body: unknown, ip = "198.51.100.20"): RequestInit => ({
  method,
  body: JSON.stringify(body),
  headers: { "content-type": "application/json", "cf-connecting-ip": ip },
});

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
      headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.78" },
      body: JSON.stringify({ email: "g7-outsider@example.com", name: "Omar Outsider", password: "G7-Test-Passphrase-1234", acceptTerms: true, organisationName: "Other Org" }),
    }),
  );
  expect(reg.status).toBe(201);
  outsider = requester(readCookie(reg, "stakethread_session")!);
  // Keys need a proven email address.
  await (await getDb()).update(schema.workspaceUsers).set({ emailVerifiedAt: new Date() }).where(eq(schema.workspaceUsers.email, "g7-outsider@example.com"));
}, 90_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Public API keys", () => {
  it("reads only its own organisation, honours scopes, and stops when revoked", async () => {
    const created = await keysPost(owner("http://localhost/api/security/api-keys", json("POST", { name: "BI export", scopes: ["companies:read", "captable:read"] })));
    expect(created.status).toBe(201);
    const { token, key } = (await created.json()) as { token: string; key: { id: string; prefix: string } };
    expect(token.startsWith(key.prefix)).toBe(true);

    // The list never shows the full key.
    const list = await (await keysGet(owner("http://localhost/api/security/api-keys"))).text();
    expect(list).not.toContain(token);

    const companies = await companiesGet(bearer(token, "http://localhost/api/v1/companies"));
    expect(companies.status).toBe(200);
    const body = (await companies.json()) as { data: Array<{ slug: string }> };
    expect(body.data.map((c) => c.slug)).toContain(SLUG);

    const cap = await capTableGet(bearer(token, `http://localhost/api/v1/companies/${SLUG}/cap-table`), p({ slug: SLUG }));
    expect(cap.status).toBe(200);
    expect(((await cap.json()) as { data: unknown[] }).data.length).toBeGreaterThan(0);

    // No compliance scope on this key.
    expect((await deadlinesGet(bearer(token, "http://localhost/api/v1/deadlines"))).status).toBe(403);
    // Missing or bad keys.
    expect((await companiesGet(new Request("http://localhost/api/v1/companies"))).status).toBe(401);
    expect((await companiesGet(bearer(`${token.slice(0, -2)}xx`, "http://localhost/api/v1/companies"))).status).toBe(401);

    // Another organisation's key cannot see this company.
    const other = await keysPost(outsider("http://localhost/api/security/api-keys", json("POST", { name: "Theirs", scopes: ["companies:read", "captable:read"] })));
    expect(other.status).toBe(201);
    const otherToken = ((await other.json()) as { token: string }).token;
    const otherCap = await capTableGet(bearer(otherToken, `http://localhost/api/v1/companies/${SLUG}/cap-table`), p({ slug: SLUG }));
    expect(otherCap.status).toBe(404);
    const otherList = await (await companiesGet(bearer(otherToken, "http://localhost/api/v1/companies"))).text();
    expect(otherList).not.toMatch(/kaveri/i);

    // The outsider can't revoke the owner's key.
    expect((await keyDelete(outsider(`http://localhost/api/security/api-keys/${key.id}`, { method: "DELETE" }))).status).toBe(404);

    expect((await keyDelete(owner(`http://localhost/api/security/api-keys/${key.id}`, { method: "DELETE" }))).status).toBe(200);
    expect((await companiesGet(bearer(token, "http://localhost/api/v1/companies"))).status).toBe(401);
  });
});

describe("Organisation sign-in rules", () => {
  it("refuses rules that would lock out the admin, then enforces the IP allowlist", async () => {
    // The seeded owner has no two-step verification, so requiring it is refused.
    const mfa = await policyPut(owner("http://localhost/api/security/policy", json("PUT", { requireMfa: true, ipAllowlist: [] })));
    expect(mfa.status).toBe(400);

    const lockout = await policyPut(owner("http://localhost/api/security/policy", json("PUT", { requireMfa: false, ipAllowlist: ["203.0.113.0/24"] })));
    expect(lockout.status).toBe(400);

    const bad = await policyPut(owner("http://localhost/api/security/policy", json("PUT", { requireMfa: false, ipAllowlist: ["office wifi"] })));
    expect(bad.status).toBe(400);

    const ok = await policyPut(owner("http://localhost/api/security/policy", json("PUT", { requireMfa: false, ipAllowlist: ["198.51.100.0/24"] })));
    expect(ok.status).toBe(200);

    const inside = await startupGet(owner(`http://localhost/api/startups/${SLUG}`, { headers: { "cf-connecting-ip": "198.51.100.7" } }), p({ slug: SLUG }));
    expect(inside.status).toBe(200);
    const outsideNet = await startupGet(owner(`http://localhost/api/startups/${SLUG}`, { headers: { "cf-connecting-ip": "203.0.113.9" } }), p({ slug: SLUG }));
    expect(outsideNet.status).toBe(403);
    expect(((await outsideNet.json()) as { code: string }).code).toBe("org_ip_not_allowed");

    // API keys obey the allowlist too.
    const k = await keysPost(owner("http://localhost/api/security/api-keys", json("POST", { name: "Net test", scopes: ["companies:read"] }, "198.51.100.7")));
    const t = ((await k.json()) as { token: string }).token;
    expect((await companiesGet(bearer(t, "http://localhost/api/v1/companies", "198.51.100.7"))).status).toBe(200);
    expect((await companiesGet(bearer(t, "http://localhost/api/v1/companies", "203.0.113.9"))).status).toBe(403);

    // The outsider's organisation is unaffected, and they can't read this policy.
    const theirs = (await (await policyGet(outsider("http://localhost/api/security/policy"))).json()) as { policy: { ipAllowlist: string[] } };
    expect(theirs.policy.ipAllowlist).toEqual([]);

    // Clear it again for the other tests.
    expect((await policyPut(owner("http://localhost/api/security/policy", json("PUT", { requireMfa: false, ipAllowlist: [] }, "198.51.100.7")))).status).toBe(200);
  });
});

describe("Calendar feed", () => {
  it("serves an .ics for the right token only, and stops when turned off", async () => {
    const res = await feedPost(owner("http://localhost/api/security/calendar-feed", { method: "POST" }));
    const { url } = (await res.json()) as { url: string };
    const token = url.split("/").pop()!;
    expect(token.endsWith(".ics")).toBe(true);
    const ics = await feedGet(new Request(url), p({ token }));
    expect(ics.status).toBe(200);
    expect(ics.headers.get("content-type")).toContain("text/calendar");
    expect(await ics.text()).toContain("BEGIN:VCALENDAR");
    expect((await feedGet(new Request(url.replace(/.(\.ics)$/, (m) => (m[0] === "x" ? "y.ics" : "x.ics"))))).status).toBe(404);

    // A new link retires the old one.
    const again = (await (await feedPost(owner("http://localhost/api/security/calendar-feed", { method: "POST" }))).json()) as { url: string };
    expect((await feedGet(new Request(url), p({ token }))).status).toBe(404);
    const token2 = again.url.split("/").pop()!;
    await feedDelete(owner("http://localhost/api/security/calendar-feed", { method: "DELETE" }));
    expect((await feedGet(new Request(again.url), p({ token: token2 }))).status).toBe(404);
  });
});

describe("DPDP privacy records", () => {
  it("records consent and requests per company, with a 90-day due date", async () => {
    const c = await privacyPost(
      owner(`http://localhost/api/startups/${SLUG}/privacy`, json("POST", { type: "consent", subjectName: "Asha Rao", subjectEmail: "asha@example.com", purposes: ["statutory_registers"], method: "signed_form", givenOn: "2026-12-01" })),
      p({ slug: SLUG }),
    );
    expect(c.status).toBe(201);
    const r = await privacyPost(
      owner(`http://localhost/api/startups/${SLUG}/privacy`, json("POST", { type: "request", kind: "correction", subjectName: "Asha Rao", details: "Address changed", receivedOn: "2026-12-03" })),
      p({ slug: SLUG }),
    );
    const rid = ((await r.json()) as { id: string }).id;
    const list = (await (await privacyGet(owner(`http://localhost/api/startups/${SLUG}/privacy`), p({ slug: SLUG }))).json()) as {
      consents: Array<{ subjectName: string }>;
      requests: Array<{ id: string; dueOn: string }>;
    };
    expect(list.consents[0]!.subjectName).toBe("Asha Rao");
    expect(list.requests.find((x) => x.id === rid)!.dueOn).toBe("2027-03-03");

    // Outsiders can neither read nor change it.
    expect((await privacyGet(outsider(`http://localhost/api/startups/${SLUG}/privacy`), p({ slug: SLUG }))).status).toBe(404);
    expect((await privacyPatch(outsider(`http://localhost/api/startups/${SLUG}/privacy`, json("PATCH", { type: "request", id: rid, status: "done" })), p({ slug: SLUG }))).status).toBe(404);
    const done = await privacyPatch(owner(`http://localhost/api/startups/${SLUG}/privacy`, json("PATCH", { type: "request", id: rid, status: "done", resolution: "Updated" })), p({ slug: SLUG }));
    expect(done.status).toBe(200);
  });
});

describe("Exports", () => {
  it("downloads a company ZIP for the owner only", async () => {
    const res = await exportGet(owner(`http://localhost/api/startups/${SLUG}/privacy`), p({ slug: SLUG }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(new TextDecoder().decode(bytes)).toContain(`${SLUG}/cap-table.csv`);
    expect((await exportGet(outsider(`http://localhost/api/startups/${SLUG}/privacy`), p({ slug: SLUG }))).status).toBe(404);
  });

  it("exports the audit trail with hashes and the chain check", async () => {
    const csv = await (await auditExportGet(owner("http://localhost/api/audit/export"))).text();
    expect(csv).toMatch(/Chain check at .*intact/);
    expect(csv).toContain("entryHash");
    const theirs = await (await auditExportGet(outsider("http://localhost/api/audit/export?format=json"))).text();
    expect(theirs).not.toMatch(/kaveri/i);
  });
});

describe("Webhook setup", () => {
  it("rejects private addresses", async () => {
    const res = await webhooksPost(owner("http://localhost/api/security/webhooks", json("POST", { url: "https://169.254.169.254/latest" })));
    expect(res.status).toBe(400);
  });
});
