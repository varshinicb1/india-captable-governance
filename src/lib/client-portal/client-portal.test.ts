import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { MemoryStore, setObjectStoreForTests } from "@/lib/files/storage";

const sent: Array<{ to: string; code?: string; kind: string }> = [];
vi.mock("@/lib/email/mailer", async (orig) => {
  const real = await orig<typeof import("@/lib/email/mailer")>();
  return {
    ...real,
    sendEmail: vi.fn(async (m: { to: string; code?: string; kind: string }) => {
      sent.push({ to: m.to, code: m.code, kind: m.kind });
      return { delivered: true };
    }),
  };
});

import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as listGet, POST as listPost } from "@/app/api/firm/portal/route";
import { GET as detailGet, POST as detailPost, PUT as detailPut } from "@/app/api/firm/portal/[id]/route";
import { GET as portalGet, POST as portalPost } from "@/app/api/client-portal/[firm]/[client]/route";
import { POST as filesPost, PUT as filesPut } from "@/app/api/client-portal/[firm]/[client]/files/route";
import { GET as downloadGet } from "@/app/api/client-portal/download/route";
import { isPublicApi } from "@/proxy";
import { openPortalBytes, sealPortalBytes, signDownload, verifyDownload } from "./files";
import { PORTAL_COOKIE } from "./auth";
import { isClientPortalPath, isValidFirmSlug, normalizePhone, RESERVED_FIRM_SLUGS, slugify, storageQuotaBytes } from "./rules";

describe("Client portal rules", () => {
  it("normalises Indian and international mobile numbers", () => {
    expect(normalizePhone("98123 45678")).toBe("+919812345678");
    expect(normalizePhone("098123-45678")).toBe("+919812345678");
    expect(normalizePhone("+91 98123 45678")).toBe("+919812345678");
    expect(normalizePhone("+44 7700 900123")).toBe("+447700900123");
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("+91 12345 67890")).toBeNull();
  });
  it("never lets a firm address shadow an app route", () => {
    const appDir = path.join(process.cwd(), "src/app");
    const dirs = fs.readdirSync(appDir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith("[")).map((e) => e.name);
    const pub = fs.readdirSync(path.join(process.cwd(), "public"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    for (const d of [...dirs, ...pub]) expect(RESERVED_FIRM_SLUGS.has(d), d).toBe(true);
    expect(isValidFirmSlug("practice")).toBe(false);
    expect(isValidFirmSlug(slugify("Sharma & Co., Chartered Accountants"))).toBe(true);
    expect(isClientPortalPath("/sharma-co/ravi-kumar")).toBe(true);
    expect(isClientPortalPath("/portal/abc")).toBe(false);
    expect(isClientPortalPath("/sharma-co")).toBe(false);
  });
  it("gives storage only to plans with the client portal", () => {
    expect(storageQuotaBytes("practice")).toBe(0);
    expect(storageQuotaBytes("practice_pro")).toBeGreaterThan(0);
    expect(storageQuotaBytes("practice_scale")).toBeGreaterThan(storageQuotaBytes("practice_pro"));
  });
  it("binds encrypted files to their client and file", () => {
    const a = { firmId: crypto.randomUUID(), id: crypto.randomUUID() };
    const fileId = crypto.randomUUID();
    const sealed = sealPortalBytes(new TextEncoder().encode("ITR-V FY 2025-26"), a, fileId);
    expect(new TextDecoder().decode(openPortalBytes(sealed, a, fileId))).toBe("ITR-V FY 2025-26");
    expect(() => openPortalBytes(sealed, { ...a, id: crypto.randomUUID() }, fileId)).toThrow();
    expect(() => openPortalBytes(sealed, a, crypto.randomUUID())).toThrow();
  });
  it("signs download links that expire and can't be altered", () => {
    const claim = { f: crypto.randomUUID(), c: crypto.randomUUID(), s: crypto.randomUUID() };
    const t = signDownload(claim, 300, 1_000_000);
    expect(verifyDownload(t, 1_000_000)?.f).toBe(claim.f);
    expect(verifyDownload(t, 1_000_000 + 301_000)).toBeNull();
    const [data, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...claim, s: "staff:x", exp: 9e9 })).toString("base64url");
    expect(verifyDownload(`${forged}.${sig}`)).toBeNull();
    expect(verifyDownload(`${data}.${sig}x`)).toBeNull();
  });
  it("keeps portal APIs reachable signed out (each route checks its own session)", () => {
    expect(isPublicApi("/api/client-portal/a/b")).toBe(true);
    expect(isPublicApi("/api/firm/portal")).toBe(false);
  });
});

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-portal-"));
const PASS = `Portal-Test-${crypto.randomUUID()}`;
const json = { "content-type": "application/json" };
const noParams = { params: Promise.resolve({}) };
const idP = (id: string) => ({ params: Promise.resolve({ id }) });
const addrP = (firm: string, client: string) => ({ params: Promise.resolve({ firm, client }) });
let ipN = 10;
const ip = () => ({ "cf-connecting-ip": `203.0.113.${(ipN++ % 200) + 20}` });

async function register(email: string, organisationName: string) {
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, ...ip() },
      body: JSON.stringify({ email, name: "Partner", password: PASS, acceptTerms: true, organisationName }),
    }),
  );
  expect(res.status).toBe(201);
  return requester(readCookie(res, "stakethread_session")!);
}

const portalReq = (url: string, cookie: string | null, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  headers.set("cf-connecting-ip", "198.51.100.7");
  if (cookie) headers.set("cookie", cookie);
  return new Request(url, { ...init, headers });
};

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.TWILIO_ACCOUNT_SID;
  delete process.env.MSG91_AUTH_KEY;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
  setObjectStoreForTests(new MemoryStore());
}, 60_000);

afterAll(() => {
  setObjectStoreForTests(undefined);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Client portal end to end", () => {
  it("lets only listed contacts in, keeps clients and firms apart, and logs access", async () => {
    const owner = requester(await signIn());
    const overview = await (await listGet(owner("http://localhost/api/firm/portal"))).json();
    expect(overview.firm.slug).toMatch(/^[a-z0-9-]+$/);
    const firmSlug = overview.firm.slug as string;

    // A non-company client (an individual) and a second client.
    const mk = async (name: string, kind: string, emails: string[]) => {
      const res = await listPost(owner("http://localhost/api/firm/portal", { method: "POST", headers: json, body: JSON.stringify({ action: "create_client", name, kind, emails }) }));
      expect(res.status, await res.clone().text()).toBe(201);
      return (await res.json()).client as { id: string; slug: string };
    };
    const ravi = await mk("Ravi Kumar", "individual", ["ravi@example.com"]);
    const trust = await mk("Kaveri Family Trust", "trust", ["trustee@example.com"]);
    expect(ravi.slug).toBe("ravi-kumar");

    // Firm uploads an ITR into Ravi's portal; an executable is refused.
    const fd = new FormData();
    fd.set("file", new File([new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], "ITR-V.pdf", { type: "application/pdf" }));
    fd.set("folder", "income_tax");
    fd.set("fy", "FY 2025-26");
    const up = await detailPut(owner(`http://localhost/api/firm/portal/${ravi.id}`, { method: "PUT", body: fd }), idP(ravi.id));
    expect(up.status, await up.clone().text()).toBe(201);
    const fileId = (await up.json()).file.id as string;
    const bad = new FormData();
    bad.set("file", new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3])], "invoice.pdf.exe"));
    expect((await detailPut(owner(`http://localhost/api/firm/portal/${ravi.id}`, { method: "PUT", body: bad }), idP(ravi.id))).status).toBe(422);

    // Signed out: the portal says nothing about the client.
    const anon = await portalGet(portalReq(`http://localhost/api/client-portal/${firmSlug}/ravi-kumar`, null), addrP(firmSlug, "ravi-kumar"));
    expect(anon.status).toBe(401);
    expect(await anon.text()).not.toMatch(/Ravi|ITR/);

    const post = (client: string, body: unknown, cookie: string | null = null) =>
      portalPost(portalReq(`http://localhost/api/client-portal/${firmSlug}/${client}`, cookie, { method: "POST", headers: json, body: JSON.stringify(body) }), addrP(firmSlug, client));

    // An unlisted email gets the same answer as a listed one, but no code is sent.
    sent.length = 0;
    const stranger = await post("ravi-kumar", { action: "code", identifier: "someone@else.example" });
    expect(stranger.status).toBe(200);
    expect(sent).toHaveLength(0);
    const ghost = await post("no-such-client", { action: "code", identifier: "ravi@example.com" });
    expect(ghost.status).toBe(200);
    expect(sent).toHaveLength(0);
    // The trustee is listed on another client, not on Ravi's.
    await post("ravi-kumar", { action: "code", identifier: "trustee@example.com" });
    expect(sent).toHaveLength(0);

    // The listed email gets a code; wrong codes fail; the right one opens the portal once.
    const r1 = await post("ravi-kumar", { action: "code", identifier: "RAVI@example.com" });
    expect(r1.status).toBe(200);
    expect(sent).toHaveLength(1);
    const code = sent[0]!.code!;
    expect(code).toMatch(/^\d{6}$/);
    expect((await post("ravi-kumar", { action: "verify", identifier: "ravi@example.com", code: code === "000000" ? "111111" : "000000" })).status).toBe(401);
    const ok = await post("ravi-kumar", { action: "verify", identifier: "ravi@example.com", code });
    expect(ok.status).toBe(200);
    const cookie = readCookie(ok, PORTAL_COOKIE)!;
    expect(cookie).toBeTruthy();
    expect((await post("ravi-kumar", { action: "verify", identifier: "ravi@example.com", code })).status).toBe(401);

    // Ravi sees his documents; the same session can't open the trust's portal.
    const mine = await portalGet(portalReq(`http://localhost/api/client-portal/${firmSlug}/ravi-kumar`, cookie), addrP(firmSlug, "ravi-kumar"));
    expect(mine.status).toBe(200);
    const body = await mine.json();
    expect(body.client.name).toBe("Ravi Kumar");
    expect(body.files.map((f: { id: string }) => f.id)).toEqual([fileId]);
    expect((await portalGet(portalReq(`http://localhost/api/client-portal/${firmSlug}/${trust.slug}`, cookie), addrP(firmSlug, trust.slug))).status).toBe(401);

    // Download: a short link bound to this session; useless without it.
    const link = await filesPost(portalReq(`http://localhost/x`, cookie, { method: "POST", headers: json, body: JSON.stringify({ fileId }) }), addrP(firmSlug, "ravi-kumar"));
    expect(link.status).toBe(200);
    const url = (await link.json()).url as string;
    const dl = await downloadGet(portalReq(`http://localhost${url}`, cookie));
    expect(dl.status).toBe(200);
    expect(dl.headers.get("content-disposition")).toMatch(/attachment/);
    expect(new TextDecoder().decode(new Uint8Array(await dl.arrayBuffer()))).toContain("%PDF-1.4");
    expect((await downloadGet(portalReq(`http://localhost${url}`, null))).status).toBe(403);
    expect((await downloadGet(owner(`http://localhost${url}`))).status).toBe(403);
    // A file of another client can't be linked from Ravi's session.
    const tfd = new FormData();
    tfd.set("file", new File(["Trust deed"], "deed.txt", { type: "text/plain" }));
    const tup = await detailPut(owner(`http://localhost/api/firm/portal/${trust.id}`, { method: "PUT", body: tfd }), idP(trust.id));
    const trustFile = (await tup.json()).file.id as string;
    const cross = await filesPost(portalReq(`http://localhost/x`, cookie, { method: "POST", headers: json, body: JSON.stringify({ fileId: trustFile }) }), addrP(firmSlug, "ravi-kumar"));
    expect(cross.status).toBe(404);
    const forged = signDownload({ f: trustFile, c: ravi.id, s: "nope" });
    expect((await downloadGet(portalReq(`http://localhost/api/client-portal/download?t=${forged}`, cookie))).status).toBe(403);

    // Ravi sends a document to the firm.
    const cfd = new FormData();
    cfd.set("file", new File(["Form 16 attached"], "form16.txt", { type: "text/plain" }));
    const cup = await filesPut(portalReq(`http://localhost/x`, cookie, { method: "PUT", body: cfd }), addrP(firmSlug, "ravi-kumar"));
    expect(cup.status, await cup.clone().text()).toBe(201);

    // Another firm can't see or touch any of it.
    const outsider = await register("partner@portal-outsider.example", "Outsider Associates");
    const theirs = await (await listGet(outsider("http://localhost/api/firm/portal"))).json();
    expect(theirs.clients).toEqual([]);
    expect((await detailGet(outsider(`http://localhost/api/firm/portal/${ravi.id}`), idP(ravi.id))).status).toBe(404);
    for (const b of [{ action: "link", fileId }, { action: "delete_file", fileId }, { action: "add_contact", kind: "email", value: "evil@x.example" }]) {
      expect((await detailPost(outsider(`http://localhost/api/firm/portal/${ravi.id}`, { method: "POST", headers: json, body: JSON.stringify(b) }), idP(ravi.id))).status).toBe(404);
    }

    // The firm's activity log has the denied attempts and the download, with IP.
    const detail = await (await detailGet(owner(`http://localhost/api/firm/portal/${ravi.id}`), idP(ravi.id))).json();
    const actions = detail.log.map((l: { action: string }) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["signin.denied", "signin.failed", "signin.ok", "file.downloaded", "file.uploaded"]));
    expect(detail.log.find((l: { action: string }) => l.action === "file.downloaded").ip).toBe("198.51.100.7");
    expect(detail.contacts[0].value).toBe("ravi@example.com");

    // Removing the contact ends the session at once.
    const contactId = detail.contacts[0].id as string;
    expect((await detailPost(owner(`http://localhost/api/firm/portal/${ravi.id}`, { method: "POST", headers: json, body: JSON.stringify({ action: "remove_contact", contactId }) }), idP(ravi.id))).status).toBe(200);
    expect((await portalGet(portalReq(`http://localhost/api/client-portal/${firmSlug}/ravi-kumar`, cookie), addrP(firmSlug, "ravi-kumar"))).status).toBe(401);

    // Contact values are not stored in plain text.
    const db = await getDb();
    const res = (await db.execute(sql`SELECT * FROM "cp_contacts"`)) as unknown as { rows?: unknown[] };
    expect(JSON.stringify(res.rows ?? res)).not.toMatch(/trustee@example\.com/);
    void noParams;
  }, 60_000);

  it("locks a code after too many wrong tries", async () => {
    const owner = requester(await signIn());
    const { firm } = await (await listGet(owner("http://localhost/api/firm/portal"))).json();
    const res = await listPost(owner("http://localhost/api/firm/portal", { method: "POST", headers: json, body: JSON.stringify({ action: "create_client", name: "Lock Test HUF", kind: "huf", emails: ["karta@example.com"] }) }));
    const c = (await res.json()).client as { slug: string };
    const post = (b: unknown) => portalPost(portalReq(`http://localhost/x`, null, { method: "POST", headers: { ...json, "cf-connecting-ip": "198.51.100.99" }, body: JSON.stringify(b) }), addrP(firm.slug, c.slug));
    sent.length = 0;
    await post({ action: "code", identifier: "karta@example.com" });
    const code = sent[0]!.code!;
    const wrong = code === "123456" ? "654321" : "123456";
    for (let i = 0; i < 5; i++) expect((await post({ action: "verify", identifier: "karta@example.com", code: wrong })).status).toBe(401);
    expect((await post({ action: "verify", identifier: "karta@example.com", code })).status).toBe(401);
  }, 30_000);
});
