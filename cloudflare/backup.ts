// Nightly encrypted backup of every database table into R2 (free plan friendly).
//
// How it works
//  - The cron handler lists the tables and fans the work out to small batches. Each batch runs as
//    its own invocation through the WORKER_SELF_REFERENCE service binding, so it gets its own
//    10 ms CPU budget. Postgres builds the JSON (json_agg), so the Worker only gzips and encrypts.
//  - Every table is written as backups/<date>/<table>.json.gz.enc, encrypted with a fresh AES-256-GCM
//    key that is wrapped with BACKUP_PUBLIC_KEY (RSA-OAEP, SHA-256). The Worker holds only the
//    public key: nobody who gets into Cloudflare or the Worker can read a backup. The private key
//    stays offline with the owner and is only needed to restore (scripts/backup-restore.ts).
//  - backups/<date>/manifest.json and backups/latest.json record row counts and checksums.
//    Old backups are removed by an R2 lifecycle rule on the "backups/" prefix (30 days).
//  - GET /__internal/backup-status says how old the last good backup is (no data, no table names).
//    The uptime check fails when it is older than 36 hours, so a silent backup failure emails the owner.

import { neon } from "@neondatabase/serverless";
import { cronToken, timingSafeEqual } from "../src/lib/notifications/cron-token";

export interface R2Like {
  put(key: string, value: ArrayBuffer | Uint8Array | string, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
}

export interface BackupEnv {
  DATABASE_URL?: string;
  SESSION_SECRET?: string;
  BACKUP_PUBLIC_KEY?: string;
  APP_BASE_URL?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  FILES?: R2Like;
  WORKER_SELF_REFERENCE?: { fetch(req: Request): Promise<Response> };
}

export const BACKUP_PREFIX = "backups/";
const BATCH = 6; // tables per invocation: 6 queries + 6 R2 writes, well under 50 subrequests
const MAGIC = new TextEncoder().encode("STKBAK1\n");

export interface TableResult {
  table: string;
  rows: number;
  bytes: number; // encrypted object size
  sha256: string; // of the plaintext JSON
  error?: string;
}

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Accepts a PEM ("-----BEGIN PUBLIC KEY-----") or bare base64 SPKI RSA public key. */
export async function importBackupPublicKey(pem: string): Promise<CryptoKey> {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  return crypto.subtle.importKey("spki", unb64(body), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
}

async function gzip(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * File layout: "STKBAK1\n" + 4-byte big-endian header length + header JSON + AES-GCM ciphertext.
 * Header: { v, table, alg, key (RSA-wrapped AES key, base64), iv (base64), sha256 }.
 */
export async function sealTable(table: string, json: string, publicKey: CryptoKey): Promise<{ blob: Uint8Array; sha256: string }> {
  const plain = new TextEncoder().encode(json);
  const sha256 = hex(await crypto.subtle.digest("SHA-256", plain));
  const aes = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, (await gzip(plain)) as BufferSource));
  const wrapped = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, publicKey, await crypto.subtle.exportKey("raw", aes));
  const header = new TextEncoder().encode(
    JSON.stringify({ v: 1, table, alg: "RSA-OAEP-256+A256GCM+gzip", key: b64(wrapped), iv: b64(iv), sha256 }),
  );
  const out = new Uint8Array(MAGIC.length + 4 + header.length + ct.length);
  out.set(MAGIC, 0);
  new DataView(out.buffer).setUint32(MAGIC.length, header.length);
  out.set(header, MAGIC.length + 4);
  out.set(ct, MAGIC.length + 4 + header.length);
  return { blob: out, sha256 };
}

const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

async function listTables(databaseUrl: string): Promise<string[]> {
  const sql = neon(databaseUrl);
  const rows = (await sql.query(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1",
  )) as { table_name: string }[];
  return rows.map((r) => r.table_name);
}

/** Backs up a few tables. Runs inside its own invocation (see runBackup). */
export async function backupTables(env: BackupEnv, date: string, tables: string[]): Promise<TableResult[]> {
  if (!env.DATABASE_URL || !env.FILES || !env.BACKUP_PUBLIC_KEY) throw new Error("backup is not configured");
  const sql = neon(env.DATABASE_URL);
  const key = await importBackupPublicKey(env.BACKUP_PUBLIC_KEY);
  const results: TableResult[] = [];
  for (const table of tables) {
    try {
      const [row] = (await sql.query(
        `select count(*)::int as n, coalesce(json_agg(t), '[]'::json)::text as data from ${quoteIdent(table)} t`,
      )) as { n: number; data: string }[];
      const { blob, sha256 } = await sealTable(table, row.data, key);
      await env.FILES.put(`${BACKUP_PREFIX}${date}/${table}.json.gz.enc`, blob, {
        httpMetadata: { contentType: "application/octet-stream" },
      });
      results.push({ table, rows: row.n, bytes: blob.length, sha256 });
    } catch (err) {
      results.push({ table, rows: 0, bytes: 0, sha256: "", error: String((err as Error)?.message ?? err).slice(0, 200) });
    }
  }
  return results;
}

function origin(env: BackupEnv) {
  return (env.APP_BASE_URL || env.NEXT_PUBLIC_SITE_URL || "https://localhost").replace(/\/+$/, "");
}

/** Cron entry point: plans the run, fans out batches, then writes the manifest. */
export async function runBackup(env: BackupEnv, now = new Date()): Promise<{ ok: boolean; tables: number; failed: string[] }> {
  if (!env.DATABASE_URL || !env.FILES || !env.BACKUP_PUBLIC_KEY) {
    console.warn("backup skipped: DATABASE_URL, FILES or BACKUP_PUBLIC_KEY missing");
    return { ok: false, tables: 0, failed: ["not-configured"] };
  }
  const token = await cronToken(env.SESSION_SECRET);
  if (!token) return { ok: false, tables: 0, failed: ["no-session-secret"] };
  const date = now.toISOString().slice(0, 10);
  const started = Date.now();
  const tables = await listTables(env.DATABASE_URL);
  const results: TableResult[] = [];
  for (let i = 0; i < tables.length; i += BATCH) {
    const batch = tables.slice(i, i + BATCH);
    const req = new Request(`${origin(env)}/__internal/backup`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ date, tables: batch }),
    });
    try {
      const res = env.WORKER_SELF_REFERENCE ? await env.WORKER_SELF_REFERENCE.fetch(req) : await fetch(req);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      results.push(...((await res.json()) as TableResult[]));
    } catch (err) {
      for (const table of batch) results.push({ table, rows: 0, bytes: 0, sha256: "", error: String((err as Error)?.message ?? err) });
    }
  }
  const failed = results.filter((r) => r.error).map((r) => r.table);
  const manifest = {
    v: 1,
    date,
    createdAt: now.toISOString(),
    durationMs: Date.now() - started,
    ok: failed.length === 0,
    tables: results,
    totalRows: results.reduce((s, r) => s + r.rows, 0),
    totalBytes: results.reduce((s, r) => s + r.bytes, 0),
  };
  const text = JSON.stringify(manifest, null, 1);
  await env.FILES.put(`${BACKUP_PREFIX}${date}/manifest.json`, text, { httpMetadata: { contentType: "application/json" } });
  if (manifest.ok) {
    await env.FILES.put(`${BACKUP_PREFIX}latest.json`, JSON.stringify({ date, createdAt: manifest.createdAt, tables: results.length, totalRows: manifest.totalRows }), {
      httpMetadata: { contentType: "application/json" },
    });
  }
  if (failed.length) console.error("backup finished with failures", failed);
  return { ok: manifest.ok, tables: results.length, failed };
}

/** Handles /__internal/backup (batch worker) and /__internal/backup-status. Returns null for other paths. */
export async function handleBackupRequest(request: Request, env: BackupEnv): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname === "/__internal/backup-status" && request.method === "GET") {
    const latest = env.FILES ? await env.FILES.get(`${BACKUP_PREFIX}latest.json`).catch(() => null) : null;
    const info = latest ? (JSON.parse(await latest.text()) as { createdAt?: string }) : null;
    const ageHours = info?.createdAt ? (Date.now() - Date.parse(info.createdAt)) / 3_600_000 : null;
    return Response.json(
      { lastBackupAt: info?.createdAt ?? null, ageHours: ageHours === null ? null : Math.round(ageHours * 10) / 10, ok: ageHours !== null && ageHours < 36 },
      { headers: { "cache-control": "no-store" } },
    );
  }
  if (url.pathname === "/__internal/backup" && request.method === "POST") {
    const token = await cronToken(env.SESSION_SECRET);
    const auth = request.headers.get("authorization") ?? "";
    if (!token || !timingSafeEqual(auth, `Bearer ${token}`)) return new Response("Not found", { status: 404 });
    const body = (await request.json().catch(() => null)) as { date?: string; tables?: string[] } | null;
    if (!body?.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || !Array.isArray(body.tables) || body.tables.length > BATCH) {
      return new Response("Bad request", { status: 400 });
    }
    return Response.json(await backupTables(env, body.date, body.tables.map(String)));
  }
  if (url.pathname.startsWith("/__internal/")) return new Response("Not found", { status: 404 });
  return null;
}
