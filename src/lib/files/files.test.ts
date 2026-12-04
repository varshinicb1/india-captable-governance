import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { createUserSession, SESSION_COOKIE_NAME } from "@/lib/security/auth";
import { inspectUpload, listZipEntries, retentionUntil, sanitizeFilename } from "./policy";
import { decryptFileBytes, encryptFileBytes } from "./envelope";
import { signFileClaim, verifyFileClaim } from "./signed-url";
import { MemoryStore, setObjectStoreForTests } from "./storage";
import { purgeExpiredFiles } from "./vault";
import { GET as listRoute, POST as uploadRoute } from "@/app/api/startups/[slug]/files/route";
import { DELETE as deleteRoute, GET as fileRoute, PATCH as patchRoute } from "@/app/api/files/[id]/route";
import { GET as downloadRoute } from "@/app/api/files/[id]/download/route";
import { POST as linkRoute } from "@/app/api/files/[id]/link/route";
import { GET as signedRoute } from "@/app/api/files/signed/route";

const enc = (s: string) => new Uint8Array(Buffer.from(s, "utf8"));
const PDF = enc("%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\ntrailer\n%%EOF\n");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

/** Builds a minimal stored (uncompressed) ZIP with the given entry names. */
function zip(names: string[]): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const n of names) {
    const name = Buffer.from(n);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, eocd]));
}

describe("upload policy", () => {
  it("accepts real files of allowed types", () => {
    expect(inspectUpload("board-minutes.pdf", PDF)).toMatchObject({ ok: true, kind: "pdf" });
    expect(inspectUpload("logo.png", PNG)).toMatchObject({ ok: true, kind: "png" });
    expect(inspectUpload("cap.xlsx", zip(["[Content_Types].xml", "xl/workbook.xml"]))).toMatchObject({ ok: true, kind: "xlsx" });
    expect(inspectUpload("holders.csv", enc("name,shares\nAsha,-500\n"))).toMatchObject({ ok: true });
  });

  it("rejects disallowed extensions and spoofed contents", () => {
    expect(inspectUpload("run.exe", enc("MZ...")).ok).toBe(false);
    expect(inspectUpload("page.html", enc("<html>")).ok).toBe(false);
    expect(inspectUpload("image.svg", enc("<svg/>")).ok).toBe(false);
    expect(inspectUpload("fake.pdf", PNG).ok).toBe(false);
    expect(inspectUpload("fake.png", PDF).ok).toBe(false);
    expect(inspectUpload("payload.pdf", enc("MZ\x90\x00%PDF-1.4")).ok).toBe(false);
  });

  it("blocks active content", () => {
    const jsPdf = enc("%PDF-1.4\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>");
    expect(inspectUpload("a.pdf", jsPdf)).toMatchObject({ ok: false });
    const macro = zip(["[Content_Types].xml", "word/document.xml", "word/vbaProject.bin"]);
    expect(inspectUpload("a.docx", macro)).toMatchObject({ ok: false, reason: expect.stringContaining("macros") });
    expect(inspectUpload("a.csv", enc("name,total\nx,=HYPERLINK(\"http://evil\")\n")).ok).toBe(false);
    expect(inspectUpload("a.csv", enc("@SUM(A1)\n")).ok).toBe(false);
    expect(inspectUpload("a.txt", enc("hello <script>alert(1)</script>")).ok).toBe(false);
  });

  it("enforces size limits and empty files", () => {
    expect(inspectUpload("a.pdf", new Uint8Array()).ok).toBe(false);
    expect(inspectUpload("a.pdf", PDF, 10).ok).toBe(false);
  });

  it("reads zip central directories", () => {
    expect(listZipEntries(zip(["a", "b/c"]))).toEqual(["a", "b/c"]);
    expect(listZipEntries(enc("not a zip"))).toBeNull();
  });

  it("sanitizes file names", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("C:\\Users\\x\\Board Minutes.pdf")).toBe("Board Minutes.pdf");
    expect(sanitizeFilename("a<b>|c\u0000.pdf")).toBe("abc.pdf");
    expect(sanitizeFilename("...")).toBe("file");
    expect(sanitizeFilename(`${"x".repeat(300)}.pdf`)).toMatch(/^x{146}\.pdf$/);
  });

  it("sets eight-year retention for statutory categories only", () => {
    const from = new Date("2026-01-15T00:00:00Z");
    expect(retentionUntil("board", from)?.toISOString()).toBe("2034-01-15T00:00:00.000Z");
    expect(retentionUntil("kyc", from)).toBeNull();
  });
});

describe("file encryption", () => {
  it("round-trips and binds ciphertext to company and version", () => {
    const sealed = encryptFileBytes(PDF, "company-a", "version-1");
    expect(Buffer.from(sealed).includes(Buffer.from("%PDF"))).toBe(false);
    expect(Buffer.from(decryptFileBytes(sealed, "company-a", "version-1")).equals(Buffer.from(PDF))).toBe(true);
    expect(() => decryptFileBytes(sealed, "company-b", "version-1")).toThrow();
    expect(() => decryptFileBytes(sealed, "company-a", "version-2")).toThrow();
    const tampered = new Uint8Array(sealed);
    tampered[tampered.length - 1]! ^= 1;
    expect(() => decryptFileBytes(tampered, "company-a", "version-1")).toThrow();
  });
});

describe("signed links", () => {
  it("verifies, expires and rejects tampering", () => {
    const now = Date.now();
    const t = signFileClaim({ fileId: "f", versionId: "v", issuedBy: "u" }, 600, now);
    expect(verifyFileClaim(t, now)).toMatchObject({ fileId: "f", versionId: "v" });
    expect(verifyFileClaim(t, now + 601_000)).toBeNull();
    const [data, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ fileId: "other", versionId: "v", issuedBy: "u", exp: 9e9 })).toString("base64url");
    expect(verifyFileClaim(`${forged}.${sig}`, now)).toBeNull();
    expect(verifyFileClaim(`${data}.AAAA`, now)).toBeNull();
  });
});

describe("file vault API", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-files-test-"));
  const store = new MemoryStore();
  let editorCookie = "";
  let investorCookie = "";
  let strangerCookie = "";
  const slug = "kaveri-agritech";

  beforeAll(async () => {
    process.env.PGLITE_DIR = tmpDir;
    delete process.env.DATABASE_URL;
    delete process.env.CLAMAV_HOST;
    delete (globalThis as { __db?: unknown }).__db;
    setObjectStoreForTests(store);
    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).limit(1);
    // Sessions are server-side now: create real session rows rather than bare signed tokens.
    const session = async (role: string) =>
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(
        (await createUserSession({ user: { ...user!, role }, mfaVerified: true, authMethod: "test" })).token,
      )}`;
    editorCookie = await session("ca_cs");
    // Roles are read from the account, so the read-only case needs its own investor user.
    const [inv] = await db
      .insert(schema.workspaceUsers)
      .values({ email: "investor.files@example.com", name: "Files Investor", role: "investor", passwordHash: "x", mfaEnabled: false, sessionVersion: 1 })
      .returning();
    // Investors only see a company they've been given a company-level role on.
    const [kaveri] = await db.select().from(schema.startups).where(eq(schema.startups.slug, slug)).limit(1);
    await db.insert(schema.companyMemberships).values({ startupId: kaveri!.id, userId: inv!.id, role: "investor" });
    investorCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      (await createUserSession({ user: inv!, mfaVerified: true, authMethod: "test" })).token,
    )}`;
    // A signed-in user with no link to the company at all.
    const [stranger] = await db
      .insert(schema.workspaceUsers)
      .values({ email: "stranger.files@example.com", name: "Files Stranger", role: "ca_cs", passwordHash: "x", mfaEnabled: false, sessionVersion: 1 })
      .returning();
    strangerCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      (await createUserSession({ user: stranger!, mfaVerified: true, authMethod: "test" })).token,
    )}`;
  }, 60_000);

  afterAll(() => {
    setObjectStoreForTests(undefined);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const params = <T,>(v: T) => ({ params: Promise.resolve(v) });

  function uploadReq(cookie: string, name: string, bytes: Uint8Array, fields: Record<string, string> = { category: "board" }) {
    const form = new FormData();
    form.set("file", new File([Buffer.from(bytes)], name));
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    const body = new Response(form);
    return body.arrayBuffer().then(
      (buf) =>
        new Request(`http://localhost/api/startups/${slug}/files`, {
          method: "POST",
          headers: { cookie, "content-type": body.headers.get("content-type")!, "content-length": String(buf.byteLength) },
          body: buf,
        }),
    );
  }

  it("requires a session", async () => {
    const res = await listRoute(new Request(`http://localhost/api/startups/${slug}/files`), params({ slug }));
    expect(res.status).toBe(401);
  });

  it("uploads, versions, downloads, links, deletes and restores", async () => {
    const res = await uploadRoute(await uploadReq(editorCookie, "Board Minutes.pdf", PDF), params({ slug }));
    expect(res.status).toBe(201);
    const { file } = (await res.json()) as { file: { id: string; currentVersion: number; retentionUntil: string } };
    expect(file.currentVersion).toBe(1);
    expect(file.retentionUntil).toBeTruthy();

    // Stored bytes are encrypted.
    const [stored] = [...store.objects.values()];
    expect(Buffer.from(stored!).includes(Buffer.from("%PDF"))).toBe(false);

    // Another organisation's user can neither list nor upload (cross-tenant IDOR regression).
    expect((await listRoute(new Request(`http://localhost/api/startups/${slug}/files`, { headers: { cookie: strangerCookie } }), params({ slug }))).status).toBe(404);
    expect((await uploadRoute(await uploadReq(strangerCookie, "x.pdf", PDF), params({ slug }))).status).toBe(404);

    // Investors neither upload nor browse the vault: they get only files the company shares with investors (src/lib/investor).
    expect((await uploadRoute(await uploadReq(investorCookie, "x.pdf", PDF), params({ slug }))).status).toBe(403);
    const list = await listRoute(new Request(`http://localhost/api/startups/${slug}/files`, { headers: { cookie: investorCookie } }), params({ slug }));
    expect(list.status).toBe(403);

    // Spoofed file is rejected.
    const bad = await uploadRoute(await uploadReq(editorCookie, "evil.pdf", enc("MZ")), params({ slug }));
    expect(bad.status).toBe(422);

    // New version.
    const v2 = enc("%PDF-1.7\n% version two\n%%EOF\n");
    const res2 = await uploadRoute(await uploadReq(editorCookie, "Board Minutes v2.pdf", v2, { fileId: file.id }), params({ slug }));
    expect(res2.status).toBe(201);
    const meta = await fileRoute(new Request(`http://localhost/api/files/${file.id}`, { headers: { cookie: editorCookie } }), params({ id: file.id }));
    const metaJson = (await meta.json()) as { versions: { version: number }[] };
    expect(metaJson.versions.map((v) => v.version)).toEqual([2, 1]);

    // Download latest and a specific version.
    // Knowing a file id is not enough for someone outside the company.
    expect((await downloadRoute(new Request(`http://localhost/api/files/${file.id}/download`, { headers: { cookie: strangerCookie } }), params({ id: file.id }))).status).toBe(404);
    expect((await deleteRoute(new Request(`http://localhost/api/files/${file.id}`, { method: "DELETE", headers: { cookie: strangerCookie } }), params({ id: file.id }))).status).toBe(404);
    // Investors can't pull arbitrary vault files by id; they download only what is shared with investors.
    expect((await downloadRoute(new Request(`http://localhost/api/files/${file.id}/download`, { headers: { cookie: investorCookie } }), params({ id: file.id }))).status).toBe(403);
    const dl = await downloadRoute(new Request(`http://localhost/api/files/${file.id}/download`, { headers: { cookie: editorCookie } }), params({ id: file.id }));
    expect(dl.status).toBe(200);
    expect(dl.headers.get("content-disposition")).toContain("attachment");
    expect(dl.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await dl.arrayBuffer()).equals(Buffer.from(v2))).toBe(true);
    const dl1 = await downloadRoute(
      new Request(`http://localhost/api/files/${file.id}/download?version=1`, { headers: { cookie: editorCookie } }),
      params({ id: file.id }),
    );
    expect(Buffer.from(await dl1.arrayBuffer()).equals(Buffer.from(PDF))).toBe(true);

    // Signed link: investors cannot issue; editors can; it works without a session.
    const linkReq = (cookie: string) =>
      new Request(`http://localhost/api/files/${file.id}/link`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: "{}" });
    expect((await linkRoute(linkReq(investorCookie), params({ id: file.id }))).status).toBe(403);
    const link = (await (await linkRoute(linkReq(editorCookie), params({ id: file.id }))).json()) as { url: string };
    const signed = await signedRoute(new Request(`http://localhost${link.url}`));
    expect(signed.status).toBe(200);

    // Investors cannot delete; editors can; deleted files disappear and the signed link stops working.
    expect((await deleteRoute(new Request(`http://localhost/api/files/${file.id}`, { method: "DELETE", headers: { cookie: investorCookie } }), params({ id: file.id }))).status).toBe(403);
    expect((await deleteRoute(new Request(`http://localhost/api/files/${file.id}`, { method: "DELETE", headers: { cookie: editorCookie } }), params({ id: file.id }))).status).toBe(200);
    expect((await signedRoute(new Request(`http://localhost${link.url}`))).status).toBe(404);
    const after = await listRoute(new Request(`http://localhost/api/startups/${slug}/files`, { headers: { cookie: editorCookie } }), params({ slug }));
    expect(((await after.json()) as { files: unknown[] }).files).toHaveLength(0);

    // Statutory file is not purged even long after deletion.
    expect(await purgeExpiredFiles(new Date(Date.now() + 365 * 86_400_000))).toBe(0);

    // Restore.
    const restore = await patchRoute(
      new Request(`http://localhost/api/files/${file.id}`, { method: "PATCH", headers: { cookie: editorCookie }, body: JSON.stringify({ restore: true }) }),
      params({ id: file.id }),
    );
    expect(restore.status).toBe(200);
  });

  it("purges non-statutory deleted files after the recovery window and respects legal hold", async () => {
    const up = async (name: string) =>
      ((await (await uploadRoute(await uploadReq(editorCookie, name, PNG, { category: "kyc" }), params({ slug }))).json()) as { file: { id: string } }).file.id;
    const a = await up("pan.png");
    const b = await up("aadhaar.png");
    const hold = await patchRoute(
      new Request(`http://localhost/api/files/${b}`, { method: "PATCH", headers: { cookie: editorCookie }, body: JSON.stringify({ legalHold: true }) }),
      params({ id: b }),
    );
    expect(hold.status).toBe(200);
    expect((await deleteRoute(new Request(`http://localhost/api/files/${b}`, { method: "DELETE", headers: { cookie: editorCookie } }), params({ id: b }))).status).toBe(409);
    await deleteRoute(new Request(`http://localhost/api/files/${a}`, { method: "DELETE", headers: { cookie: editorCookie } }), params({ id: a }));
    const before = store.objects.size;
    expect(await purgeExpiredFiles(new Date())).toBe(0);
    expect(await purgeExpiredFiles(new Date(Date.now() + 31 * 86_400_000))).toBe(1);
    expect(store.objects.size).toBe(before - 1);

    const db = await getDb();
    const audit = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, "file.purged"));
    expect(audit).toHaveLength(1);
  });
});

describe("sample share links", () => {
  it("never resolve predictable sample tokens in production", async () => {
    const { isGuessableShareToken } = await import("@/lib/queries");
    const env = process.env as Record<string, string | undefined>;
    const prev = env.NODE_ENV;
    env.NODE_ENV = "production";
    expect(isGuessableShareToken("demo-kaveri-agritech-investor")).toBe(true);
    expect(isGuessableShareToken("Xk3n9QpZ0cJvR2mT8yL5wA7bF1dE4gH6")).toBe(false);
    env.NODE_ENV = prev;
    expect(isGuessableShareToken("demo-kaveri-agritech-investor")).toBe(false);
  });
});
