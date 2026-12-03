/**
 * Restores a nightly encrypted backup (cloudflare/backup.ts) into a Postgres database.
 *
 * Always restore into a NEW database first (a Neon branch), check it, and only then point the app
 * at it or copy rows back. See docs/RUNBOOK.md, "Restore data".
 *
 *   BACKUP_PRIVATE_KEY_FILE=./stakethread-backup-private.pem \
 *   TARGET_DATABASE_URL=postgres://...scratch-branch... \
 *   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... \
 *   npm run backup:restore -- [--date 2026-12-04] [--dir ./downloaded-backup] [--verify-only]
 *
 * --dir reads <dir>/manifest.json and <dir>/<table>.json.gz.enc instead of downloading from R2.
 * --verify-only decrypts and checks every file without writing anything.
 * The target must already have the schema (create the Neon branch from the live branch, or run
 * `npm run cf:migrate` against it). Every table in the backup is emptied in the target first.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createPrivateKey, privateDecrypt, createDecipheriv, createHash, constants } from "node:crypto";
import { gunzipSync } from "node:zlib";

const BUCKET = process.env.BACKUP_BUCKET ?? "sutraledger-files";
const MAGIC = "STKBAK1\n";
const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const verifyOnly = args.includes("--verify-only");

interface Manifest {
  date: string;
  ok: boolean;
  tables: { table: string; rows: number; sha256: string; error?: string }[];
}

async function r2Get(key: string): Promise<Buffer> {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
  if (!token || !account) throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed to download from R2 (or pass --dir)");
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${BUCKET}/objects/${encodeURIComponent(key)}`;
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`R2 ${key}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function load(date: string | undefined, name: string): Promise<Buffer> {
  const dir = arg("dir");
  if (dir) return readFileSync(join(dir, name));
  return r2Get(`backups/${date}/${name}`);
}

export function openTable(blob: Buffer, privateKeyPem: string): { table: string; json: string } {
  if (blob.subarray(0, MAGIC.length).toString() !== MAGIC) throw new Error("not a Stakethread backup file");
  const len = blob.readUInt32BE(MAGIC.length);
  const header = JSON.parse(blob.subarray(MAGIC.length + 4, MAGIC.length + 4 + len).toString()) as {
    table: string; key: string; iv: string; sha256: string;
  };
  const ct = blob.subarray(MAGIC.length + 4 + len);
  const aesKey = privateDecrypt(
    { key: createPrivateKey(privateKeyPem), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
    Buffer.from(header.key, "base64"),
  );
  const decipher = createDecipheriv("aes-256-gcm", aesKey, Buffer.from(header.iv, "base64"));
  decipher.setAuthTag(ct.subarray(ct.length - 16));
  const gz = Buffer.concat([decipher.update(ct.subarray(0, ct.length - 16)), decipher.final()]);
  const plain = gunzipSync(gz);
  const sha = createHash("sha256").update(plain).digest("hex");
  if (sha !== header.sha256) throw new Error(`${header.table}: checksum mismatch`);
  return { table: header.table, json: plain.toString("utf8") };
}

async function main() {
  const keyFile = process.env.BACKUP_PRIVATE_KEY_FILE;
  if (!keyFile || !existsSync(keyFile)) throw new Error("BACKUP_PRIVATE_KEY_FILE must point to the backup private key (.pem)");
  const privateKeyPem = readFileSync(keyFile, "utf8");
  const t0 = Date.now();

  let date = arg("date");
  if (!date && !arg("dir")) date = (JSON.parse((await r2Get("backups/latest.json")).toString()) as { date: string }).date;
  const manifest = JSON.parse((await load(date, "manifest.json")).toString()) as Manifest;
  console.log(`Backup ${manifest.date}: ${manifest.tables.length} tables${manifest.ok ? "" : " (some tables FAILED at backup time)"}`);

  const tables: { table: string; rows: Record<string, unknown>[] }[] = [];
  for (const t of manifest.tables) {
    if (t.error) {
      console.warn(`  skip ${t.table}: failed at backup time (${t.error})`);
      continue;
    }
    const { json } = openTable(await load(date, `${t.table}.json.gz.enc`), privateKeyPem);
    const rows = JSON.parse(json) as Record<string, unknown>[];
    if (rows.length !== t.rows) throw new Error(`${t.table}: manifest says ${t.rows} rows, file has ${rows.length}`);
    tables.push({ table: t.table, rows });
  }
  const total = tables.reduce((s, t) => s + t.rows.length, 0);
  console.log(`Decrypted and checked ${tables.length} tables, ${total} rows in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (verifyOnly) return;

  const target = process.env.TARGET_DATABASE_URL;
  if (!target) throw new Error("TARGET_DATABASE_URL is required (a scratch Neon branch, never the live database by accident)");
  if (process.env.DATABASE_URL && target === process.env.DATABASE_URL && !args.includes("--overwrite-live")) {
    throw new Error("TARGET_DATABASE_URL is the live DATABASE_URL. Restore into a new branch first, or pass --overwrite-live.");
  }
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(target);
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;

  const existing = new Set(
    ((await sql.query("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")) as { table_name: string }[]).map((r) => r.table_name),
  );
  const missing = tables.filter((t) => !existing.has(t.table)).map((t) => t.table);
  if (missing.length) console.warn(`  target has no table for: ${missing.join(", ")} (run npm run cf:migrate on it first; these are skipped)`);
  const todo = tables.filter((t) => existing.has(t.table));

  await sql.query(`truncate ${todo.map((t) => q(t.table)).join(", ")} cascade`);
  // Insert in passes so foreign keys resolve without knowing the dependency order.
  let pending = todo.filter((t) => t.rows.length);
  for (let pass = 1; pending.length && pass <= 10; pass++) {
    const failed: typeof pending = [];
    for (const t of pending) {
      try {
        for (let i = 0; i < t.rows.length; i += 500) {
          await sql.query(`insert into ${q(t.table)} select * from json_populate_recordset(null::${q(t.table)}, $1::json)`, [
            JSON.stringify(t.rows.slice(i, i + 500)),
          ]);
        }
      } catch (err) {
        await sql.query(`truncate ${q(t.table)} cascade`);
        failed.push(t);
        if (pass === 10) console.error(`  ${t.table}: ${(err as Error).message}`);
      }
    }
    pending = failed;
  }
  if (pending.length) throw new Error(`could not restore: ${pending.map((t) => t.table).join(", ")}`);

  // Move id sequences past the restored rows.
  const seqs = (await sql.query(
    `select table_name, column_name, pg_get_serial_sequence(quote_ident(table_name), column_name) as seq
       from information_schema.columns where table_schema='public' and column_default like 'nextval(%'`,
  )) as { table_name: string; column_name: string; seq: string | null }[];
  for (const s of seqs) {
    if (!s.seq) continue;
    await sql.query(`select setval($1, coalesce((select max(${q(s.column_name)}) from ${q(s.table_name)}), 0) + 1, false)`, [s.seq]);
  }

  let mismatches = 0;
  for (const t of todo) {
    const n = ((await sql.query(`select count(*)::int n from ${q(t.table)}`)) as { n: number }[])[0]?.n ?? -1;
    if (n !== t.rows.length) {
      mismatches++;
      console.error(`  ${t.table}: expected ${t.rows.length}, found ${n}`);
    }
  }
  console.log(`Restored ${todo.length} tables, ${total} rows in ${((Date.now() - t0) / 1000).toFixed(1)} s. Row counts ${mismatches ? `DIFFER in ${mismatches} tables` : "match the backup"}.`);
  if (mismatches) process.exit(1);
}

if (process.argv[1]?.endsWith("backup-restore.ts")) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
