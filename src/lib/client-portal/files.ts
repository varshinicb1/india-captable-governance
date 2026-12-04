import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { inspectUpload, maxUploadBytes, sanitizeFilename } from "@/lib/files/policy";
import { scanBytes, scanFailOpen } from "@/lib/files/scan";
import { getObjectStore, StorageNotConfiguredError } from "@/lib/files/storage";
import { logger } from "@/lib/logger";
import { resolveServerSecret } from "@/lib/security/auth";
import { deriveStartupKey, getEncryptionPosture } from "@/lib/security/crypto";
import { DOWNLOAD_LINK_TTL_SEC, FOLDER_LABELS, isPortalFolder, type PortalFolder } from "./rules";
import { ensurePortalTables, PortalError, rowsOf, UUID_RE, type PortalClient } from "./store";

/**
 * Client documents on Cloudflare R2 (the FILES bucket, never public). Each file is encrypted before it leaves
 * the Worker with AES-256-GCM under a key derived for that client and file, with firm, client and file ids
 * bound in as associated data: an object copied to another client's path fails to decrypt. Uploads pass the
 * same content rules as the company vault (type sniffing, no executables, macros or PDF scripts, size cap)
 * and ClamAV when one is configured.
 */

const MAGIC = Buffer.from("CPF1", "ascii");

function fileKey(clientId: string, fileId: string): Buffer {
  const base = deriveStartupKey(`client-portal:${clientId}`);
  return Buffer.from(crypto.hkdfSync("sha256", base, Buffer.from(fileId, "utf8"), Buffer.from("stakethread:client-portal-file:v1", "utf8"), 32));
}

const aad = (c: Pick<PortalClient, "firmId" | "id">, fileId: string) => Buffer.from(`cpfile|${c.firmId}|${c.id}|${fileId}`, "utf8");

export function sealPortalBytes(plain: Uint8Array, client: Pick<PortalClient, "firmId" | "id">, fileId: string): Uint8Array {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", fileKey(client.id, fileId), iv, { authTagLength: 16 });
  cipher.setAAD(aad(client, fileId));
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return new Uint8Array(Buffer.concat([MAGIC, iv, cipher.getAuthTag(), ct]));
}

export function openPortalBytes(sealed: Uint8Array, client: Pick<PortalClient, "firmId" | "id">, fileId: string): Uint8Array {
  const buf = Buffer.from(sealed.buffer, sealed.byteOffset, sealed.byteLength);
  if (buf.length < 32 || !buf.subarray(0, 4).equals(MAGIC)) throw new PortalError("The stored file is damaged.", 422);
  const decipher = crypto.createDecipheriv("aes-256-gcm", fileKey(client.id, fileId), buf.subarray(4, 16), { authTagLength: 16 });
  decipher.setAAD(aad(client, fileId));
  decipher.setAuthTag(buf.subarray(16, 32));
  return new Uint8Array(Buffer.concat([decipher.update(buf.subarray(32)), decipher.final()]));
}

export interface PortalFile {
  id: string;
  name: string;
  folder: PortalFolder;
  folderLabel: string;
  fy: string;
  note: string;
  mime: string;
  sizeBytes: number;
  uploadedVia: "firm" | "client";
  createdAt: string;
}

function toFile(r: Record<string, unknown>): PortalFile {
  const folder = isPortalFolder(r.folder) ? r.folder : "other";
  return {
    id: String(r.id),
    name: String(r.name),
    folder,
    folderLabel: FOLDER_LABELS[folder],
    fy: String(r.fy ?? ""),
    note: String(r.note ?? ""),
    mime: String(r.mime),
    sizeBytes: Number(r.size_bytes),
    uploadedVia: String(r.uploaded_via) === "client" ? "client" : "firm",
    createdAt: (r.created_at instanceof Date ? r.created_at : new Date(String(r.created_at))).toISOString(),
  };
}

export async function listPortalFiles(clientId: string): Promise<PortalFile[]> {
  await ensurePortalTables();
  const d = await getDb();
  const rows = rowsOf(await d.execute(sql`SELECT * FROM "cp_files" WHERE "client_id" = ${clientId}::uuid AND "deleted_at" IS NULL ORDER BY "created_at" DESC`));
  return rows.map(toFile);
}

/** A live file of this client, with its storage key, or null. */
export async function getPortalFile(client: Pick<PortalClient, "id">, fileId: string) {
  if (!UUID_RE.test(fileId)) return null;
  await ensurePortalTables();
  const d = await getDb();
  const [r] = rowsOf(await d.execute(sql`SELECT * FROM "cp_files" WHERE "id" = ${fileId}::uuid AND "client_id" = ${client.id}::uuid AND "deleted_at" IS NULL`));
  return r ? { file: toFile(r), storageKey: String(r.storage_key), sha256: String(r.sha256) } : null;
}

export async function firmStorageUsed(firmId: string): Promise<number> {
  await ensurePortalTables();
  const d = await getDb();
  const [r] = rowsOf(await d.execute(sql`SELECT coalesce(sum("size_bytes"), 0) AS "n" FROM "cp_files" WHERE "firm_id" = ${firmId}::uuid AND "deleted_at" IS NULL`));
  return Number(r?.n ?? 0);
}

/** Files a client may send per day through their portal, so a portal can't be used to fill the firm's quota. */
export const CLIENT_UPLOADS_PER_DAY = 25;

export async function uploadPortalFile(input: {
  client: PortalClient;
  filename: string;
  bytes: Uint8Array;
  folder: PortalFolder;
  fy?: string;
  note?: string;
  via: "firm" | "client";
  by: string;
  quotaBytes: number;
}): Promise<PortalFile> {
  if (process.env.NODE_ENV === "production" && getEncryptionPosture().source !== "env-configured") {
    throw new PortalError("Document storage isn't set up: the encryption key is missing.", 503);
  }
  const name = sanitizeFilename(input.filename);
  const check = inspectUpload(name, input.bytes, maxUploadBytes());
  if (!check.ok) throw new PortalError(check.reason, 422);
  const used = await firmStorageUsed(input.client.firmId);
  if (used + input.bytes.length > input.quotaBytes) {
    throw new PortalError(
      input.via === "client"
        ? "Your CA/CS firm's document storage is full. Ask them to make room, then try again."
        : "Your document storage is full. Delete old files or move to a plan with more storage.",
      402,
    );
  }
  const scan = await scanBytes(input.bytes);
  if (scan.status === "infected") throw new PortalError("The malware scanner flagged this file, so it wasn't stored.", 422);
  if (scan.status === "error" && !scanFailOpen()) throw new PortalError("File scanning is down for a moment. Try again in a few minutes.", 503);

  let store;
  try {
    store = getObjectStore();
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) throw new PortalError(err.message, 503);
    throw err;
  }
  const id = crypto.randomUUID();
  const storageKey = `cp1/${input.client.firmId}/${input.client.id}/${id}`;
  const sha256 = crypto.createHash("sha256").update(input.bytes).digest("hex");
  await store.put(storageKey, sealPortalBytes(input.bytes, input.client, id));
  try {
    await ensurePortalTables();
    const d = await getDb();
    const [r] = rowsOf(
      await d.execute(sql`
        INSERT INTO "cp_files" ("id", "client_id", "firm_id", "name", "folder", "fy", "note", "mime", "size_bytes", "sha256", "storage_key", "scan", "uploaded_by", "uploaded_via")
        VALUES (${id}::uuid, ${input.client.id}::uuid, ${input.client.firmId}::uuid, ${name}, ${input.folder}, ${(input.fy ?? "").slice(0, 12)},
          ${(input.note ?? "").trim().slice(0, 300)}, ${check.mime}, ${input.bytes.length}, ${sha256}, ${storageKey},
          ${scan.status === "error" ? `Scan unavailable: ${scan.detail}` : scan.detail}, ${input.by.slice(0, 200)}, ${input.via})
        RETURNING *`),
    );
    return toFile(r!);
  } catch (err) {
    await store.delete(storageKey).catch(() => {});
    throw err;
  }
}

export async function readPortalFile(client: PortalClient, fileId: string): Promise<{ file: PortalFile; bytes: Uint8Array }> {
  const found = await getPortalFile(client, fileId);
  if (!found) throw new PortalError("File not found.", 404);
  const sealed = await getObjectStore().get(found.storageKey);
  if (!sealed) throw new PortalError("The stored file could not be found.", 404);
  const bytes = openPortalBytes(sealed, client, fileId);
  if (crypto.createHash("sha256").update(bytes).digest("hex") !== found.sha256) {
    logger.error("Portal file integrity check failed", { fileId });
    throw new PortalError("The stored file failed its integrity check.", 422);
  }
  return { file: found.file, bytes };
}

/** Removes a file from the portal and deletes its bytes from storage. */
export async function deletePortalFile(client: PortalClient, fileId: string, by: string): Promise<PortalFile> {
  const found = await getPortalFile(client, fileId);
  if (!found) throw new PortalError("File not found.", 404);
  await ensurePortalTables();
  const d = await getDb();
  await d.execute(sql`UPDATE "cp_files" SET "deleted_at" = now(), "deleted_by" = ${by.slice(0, 200)} WHERE "id" = ${fileId}::uuid AND "client_id" = ${client.id}::uuid`);
  await getObjectStore()
    .delete(found.storageKey)
    .catch((err: unknown) => logger.error("Portal file delete from storage failed", { fileId, error: err instanceof Error ? err.message : String(err) }));
  return found.file;
}

/** Deletes every stored object of a client (used when a firm removes a client for good). */
export async function purgeClientFiles(client: PortalClient): Promise<number> {
  await ensurePortalTables();
  const d = await getDb();
  const rows = rowsOf(await d.execute(sql`SELECT "storage_key" FROM "cp_files" WHERE "client_id" = ${client.id}::uuid`));
  const store = getObjectStore();
  for (const r of rows) await store.delete(String(r.storage_key)).catch(() => {});
  return rows.length;
}

// ---------- Short-lived download links ----------

export interface DownloadClaim {
  /** File id. */
  f: string;
  /** Client id. */
  c: string;
  /** Who it was issued to: a portal session id, or "staff:<userId>". */
  s: string;
  exp: number;
}

const linkKey = () => resolveServerSecret("client-portal-download");

export function signDownload(claim: Omit<DownloadClaim, "exp">, ttlSec = DOWNLOAD_LINK_TTL_SEC, nowMs = Date.now()): string {
  const full: DownloadClaim = { ...claim, exp: Math.floor(nowMs / 1000) + ttlSec };
  const data = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", linkKey()).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyDownload(token: string | null | undefined, nowMs = Date.now()): DownloadClaim | null {
  if (!token || token.length > 1024) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = Buffer.from(token.slice(dot + 1), "utf8");
  const want = Buffer.from(crypto.createHmac("sha256", linkKey()).update(data).digest("base64url"), "utf8");
  if (sig.length !== want.length || !crypto.timingSafeEqual(sig, want)) return null;
  try {
    const c = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as DownloadClaim;
    if (!UUID_RE.test(c.f) || !UUID_RE.test(c.c) || typeof c.s !== "string" || typeof c.exp !== "number") return null;
    return c.exp >= Math.floor(nowMs / 1000) ? c : null;
  } catch {
    return null;
  }
}

/** Headers for serving a decrypted file from our own origin without letting it run as a page. */
export function portalDownloadHeaders(name: string, mime: string, size: number, inline: boolean): Record<string, string> {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const viewable = inline && (mime === "application/pdf" || mime.startsWith("image/"));
  return {
    "Content-Type": mime,
    "Content-Length": String(size),
    "Content-Disposition": `${viewable ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    // Chrome won't render a PDF under a sandbox policy; inline is only ever a sniffed PDF or raster image.
    "Content-Security-Policy": viewable ? "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'none'" : "default-src 'none'; sandbox",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store, max-age=0",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
  };
}
