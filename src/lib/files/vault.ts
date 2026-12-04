import crypto from "node:crypto";
import { and, asc, desc, eq, isNotNull, isNull, like, lt, or } from "drizzle-orm";
import { getDb, type Db } from "@/db";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { logger } from "@/lib/logger";
import { getEncryptionPosture } from "@/lib/security/crypto";
import { decryptFileBytes, encryptFileBytes, sha256Hex } from "./envelope";
import {
  CATEGORY_LABELS,
  deletedRetentionDays,
  FILE_CATEGORIES,
  inspectUpload,
  retentionUntil,
  sanitizeFilename,
  type FileCategory,
} from "./policy";
import { scanBytes, scanFailOpen } from "./scan";
import { ensureFileTables, fileVersions, storedFiles, type FileVersionRow, type StoredFileRow } from "./schema";
import { getObjectStore, StorageNotConfiguredError } from "./storage";

export class VaultError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 | 413 | 422 | 503,
  ) {
    super(message);
  }
}

export interface Actor {
  userId: string | null;
  actor: string;
}

export interface StartupRef {
  id: string;
  slug: string;
  name: string;
}

export interface FileSummary {
  id: string;
  name: string;
  category: FileCategory;
  categoryLabel: string;
  description: string | null;
  currentVersion: number;
  sizeBytes: number;
  mimeType: string;
  sha256: string;
  legalHold: boolean;
  retentionUntil: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  purgeAfter: string | null;
}

async function db(): Promise<Db> {
  const d = await getDb();
  await ensureFileTables(d);
  return d;
}

export function isFileCategory(v: unknown): v is FileCategory {
  return typeof v === "string" && (FILE_CATEGORIES as readonly string[]).includes(v);
}

function purgeAfter(file: StoredFileRow): Date | null {
  if (!file.deletedAt) return null;
  const afterDelete = new Date(file.deletedAt.getTime() + deletedRetentionDays() * 86_400_000);
  const statutory = file.retentionUntil;
  return statutory && statutory > afterDelete ? statutory : afterDelete;
}

function summarize(file: StoredFileRow, latest: FileVersionRow | undefined): FileSummary {
  const category = isFileCategory(file.category) ? file.category : "other";
  const pa = purgeAfter(file);
  return {
    id: file.id,
    name: file.name,
    category,
    categoryLabel: CATEGORY_LABELS[category],
    description: file.description,
    currentVersion: file.currentVersion,
    sizeBytes: latest?.sizeBytes ?? 0,
    mimeType: latest?.mimeType ?? "application/octet-stream",
    sha256: latest?.sha256 ?? "",
    legalHold: file.legalHold,
    retentionUntil: file.retentionUntil?.toISOString() ?? null,
    createdBy: file.createdBy,
    createdAt: file.createdAt.toISOString(),
    updatedAt: file.updatedAt.toISOString(),
    deletedAt: file.deletedAt?.toISOString() ?? null,
    purgeAfter: pa?.toISOString() ?? null,
  };
}

export async function listFiles(startupId: string, opts: { deleted?: boolean } = {}): Promise<FileSummary[]> {
  const d = await db();
  const files = await d
    .select()
    .from(storedFiles)
    .where(
      and(
        eq(storedFiles.startupId, startupId),
        isNull(storedFiles.purgedAt),
        opts.deleted ? isNotNull(storedFiles.deletedAt) : isNull(storedFiles.deletedAt),
      ),
    )
    .orderBy(desc(storedFiles.updatedAt));
  if (files.length === 0) return [];
  const versions = await d.select().from(fileVersions).where(or(...files.map((f) => eq(fileVersions.fileId, f.id))));
  const latest = new Map<string, FileVersionRow>();
  for (const v of versions) {
    const cur = latest.get(v.fileId);
    if (!cur || v.version > cur.version) latest.set(v.fileId, v);
  }
  return files.map((f) => summarize(f, latest.get(f.id)));
}

export async function getFile(fileId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) return null;
  const d = await db();
  const [file] = await d.select().from(storedFiles).where(eq(storedFiles.id, fileId)).limit(1);
  if (!file || file.purgedAt) return null;
  const versions = await d.select().from(fileVersions).where(eq(fileVersions.fileId, fileId)).orderBy(desc(fileVersions.version));
  return { file, versions, summary: summarize(file, versions[0]) };
}

export function publicVersion(v: FileVersionRow) {
  return {
    id: v.id,
    version: v.version,
    originalName: v.originalName,
    mimeType: v.mimeType,
    sizeBytes: v.sizeBytes,
    sha256: v.sha256,
    scan: v.scanDetail,
    uploadedBy: v.uploadedBy,
    createdAt: v.createdAt.toISOString(),
  };
}

/**
 * Files must never be encrypted under the public development key. In production,
 * uploads are refused until ENCRYPTION_MASTER_KEY is configured.
 */
function assertEncryptionConfigured() {
  if (process.env.NODE_ENV === "production" && getEncryptionPosture().source !== "env-configured") {
    throw new VaultError("File storage is not set up yet: the encryption key is missing. Ask your administrator to set ENCRYPTION_MASTER_KEY.", 503);
  }
}

export async function uploadFile(input: {
  startup: StartupRef;
  filename: string;
  bytes: Uint8Array;
  category: FileCategory;
  description?: string | null;
  /** Upload as a new version of this existing file. */
  fileId?: string | null;
  by: Actor;
}) {
  assertEncryptionConfigured();
  const name = sanitizeFilename(input.filename);
  const check = inspectUpload(name, input.bytes);
  if (!check.ok) throw new VaultError(check.reason, 422);

  const scan = await scanBytes(input.bytes);
  if (scan.status === "infected") {
    await appendAuditEntry({
      startupId: input.startup.id,
      startupSlug: input.startup.slug,
      actor: input.by.actor,
      action: "file.upload_blocked",
      resourceType: "file",
      resourceId: "-",
      summary: `Blocked upload of "${name}": malware signature ${scan.detail}`,
      metadata: { engine: scan.engine, signature: scan.detail },
    }).catch(() => {});
    throw new VaultError("The file was flagged by the malware scanner and was not stored.", 422);
  }
  if (scan.status === "error" && !scanFailOpen()) {
    logger.error("Malware scan unavailable; rejecting upload", { detail: scan.detail });
    throw new VaultError("File scanning is temporarily unavailable. Try again in a few minutes.", 503);
  }

  const d = await db();
  let existing: StoredFileRow | undefined;
  if (input.fileId) {
    [existing] = await d.select().from(storedFiles).where(eq(storedFiles.id, input.fileId)).limit(1);
    if (!existing || existing.startupId !== input.startup.id || existing.purgedAt) throw new VaultError("File not found.", 404);
    if (existing.deletedAt) throw new VaultError("Restore this file before uploading a new version.", 409);
  }

  const fileId = existing?.id ?? crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const version = (existing?.currentVersion ?? 0) + 1;
  const storageKey = `v1/${input.startup.id}/${fileId}/${versionId}`;
  const sha256 = sha256Hex(input.bytes);
  const now = new Date();
  let store;
  try {
    store = getObjectStore();
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) throw new VaultError(err.message, 503);
    throw err;
  }

  await store.put(storageKey, encryptFileBytes(input.bytes, input.startup.id, versionId));

  try {
    await d.transaction(async (tx) => {
      if (existing) {
        const updated = await tx
          .update(storedFiles)
          .set({ currentVersion: version, updatedAt: now })
          .where(and(eq(storedFiles.id, fileId), eq(storedFiles.currentVersion, existing.currentVersion)))
          .returning({ id: storedFiles.id });
        if (updated.length === 0) throw new VaultError("Someone else uploaded a new version at the same time. Refresh and try again.", 409);
      } else {
        await tx.insert(storedFiles).values({
          id: fileId,
          startupId: input.startup.id,
          name,
          category: input.category,
          description: input.description?.trim().slice(0, 500) || null,
          currentVersion: 1,
          retentionUntil: retentionUntil(input.category, now),
          createdBy: input.by.actor,
          createdById: input.by.userId,
          createdAt: now,
          updatedAt: now,
        });
      }
      await tx.insert(fileVersions).values({
        id: versionId,
        fileId,
        version,
        storageKey,
        originalName: name,
        mimeType: check.mime,
        sizeBytes: input.bytes.length,
        sha256,
        scanEngine: scan.engine,
        scanDetail: scan.status === "error" ? `Scan unavailable (allowed by policy): ${scan.detail}` : scan.detail,
        uploadedBy: input.by.actor,
        uploadedById: input.by.userId,
        createdAt: now,
      });
    });
  } catch (err) {
    await store.delete(storageKey).catch(() => {});
    throw err;
  }

  await appendAuditEntry({
    startupId: input.startup.id,
    startupSlug: input.startup.slug,
    actor: input.by.actor,
    action: existing ? "file.version_uploaded" : "file.uploaded",
    resourceType: "file",
    resourceId: fileId,
    summary: existing
      ? `Uploaded version ${version} of "${existing.name}" for ${input.startup.name}`
      : `Uploaded "${name}" (${CATEGORY_LABELS[input.category]}) for ${input.startup.name}`,
    metadata: { version, sha256, sizeBytes: input.bytes.length, mimeType: check.mime, scan: scan.engine, warnings: check.warnings },
  });

  const result = await getFile(fileId);
  return { file: result!.summary, warnings: check.warnings };
}

/** Reads and decrypts a version, verifying its SHA-256 against the value recorded at upload. */
export async function readVersion(file: StoredFileRow, version: FileVersionRow): Promise<Uint8Array> {
  if (version.purgedAt) throw new VaultError("This version has been permanently deleted.", 404);
  const sealed = await getObjectStore().get(version.storageKey);
  if (!sealed) throw new VaultError("The stored file could not be found.", 404);
  const bytes = decryptFileBytes(sealed, file.startupId, version.id);
  if (sha256Hex(bytes) !== version.sha256) {
    logger.error("File integrity check failed", { fileId: file.id, versionId: version.id });
    throw new VaultError("The stored file failed its integrity check.", 422);
  }
  return bytes;
}

export function pickVersion(versions: FileVersionRow[], requested?: string | null): FileVersionRow | undefined {
  if (!requested) return versions[0];
  const n = Number(requested);
  return versions.find((v) => v.id === requested || (Number.isInteger(n) && v.version === n));
}

/** Headers that make a download safe to serve from the app's own origin. */
export function downloadHeaders(filename: string, mime: string, size: number): Record<string, string> {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return {
    "Content-Type": mime,
    "Content-Length": String(size),
    "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store, max-age=0",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
  };
}

export async function recordDownload(params: {
  file: StoredFileRow;
  version: FileVersionRow;
  startupSlug?: string;
  actor: string;
  via: "workspace" | "signed_link" | "share_link" | "investor_view";
  detail?: Record<string, unknown>;
}) {
  await appendAuditEntry({
    startupId: params.file.startupId,
    startupSlug: params.startupSlug,
    actor: params.actor,
    action: "file.downloaded",
    resourceType: "file",
    resourceId: params.file.id,
    summary: `Downloaded "${params.file.name}" version ${params.version.version}`,
    metadata: { via: params.via, version: params.version.version, ...params.detail },
    silentRealtime: true,
  }).catch(() => {});
}

export async function updateFile(
  file: StoredFileRow,
  patch: { name?: string; category?: FileCategory; description?: string | null; legalHold?: boolean; restore?: boolean },
  by: Actor,
  startupSlug?: string,
) {
  const d = await db();
  const set: Partial<typeof storedFiles.$inferInsert> = { updatedAt: new Date() };
  const changes: string[] = [];
  if (patch.name !== undefined) {
    const name = sanitizeFilename(patch.name);
    set.name = name;
    changes.push(`renamed to "${name}"`);
  }
  if (patch.category !== undefined && patch.category !== file.category) {
    set.category = patch.category;
    const statutory = retentionUntil(patch.category, file.createdAt);
    // Never shorten a retention period that already applies.
    if (statutory && (!file.retentionUntil || statutory > file.retentionUntil)) set.retentionUntil = statutory;
    changes.push(`moved to ${CATEGORY_LABELS[patch.category]}`);
  }
  if (patch.description !== undefined) set.description = patch.description?.trim().slice(0, 500) || null;
  if (patch.legalHold !== undefined && patch.legalHold !== file.legalHold) {
    set.legalHold = patch.legalHold;
    changes.push(patch.legalHold ? "legal hold placed" : "legal hold released");
  }
  if (patch.restore) {
    if (!file.deletedAt) throw new VaultError("This file is not deleted.", 409);
    set.deletedAt = null;
    set.deletedBy = null;
    changes.push("restored");
  }
  await d.update(storedFiles).set(set).where(eq(storedFiles.id, file.id));
  if (changes.length) {
    await appendAuditEntry({
      startupId: file.startupId,
      startupSlug,
      actor: by.actor,
      action: patch.restore ? "file.restored" : patch.legalHold !== undefined ? "file.legal_hold" : "file.updated",
      resourceType: "file",
      resourceId: file.id,
      summary: `"${file.name}": ${changes.join(", ")}`,
      metadata: { changes },
    });
  }
  return (await getFile(file.id))!.summary;
}

/** Moves a file to the deleted list. It stays recoverable until its purge date. */
export async function deleteFile(file: StoredFileRow, by: Actor, startupSlug?: string) {
  if (file.legalHold) throw new VaultError("This file is under legal hold and cannot be deleted.", 409);
  if (file.deletedAt) throw new VaultError("This file is already deleted.", 409);
  const d = await db();
  const now = new Date();
  await d.update(storedFiles).set({ deletedAt: now, deletedBy: by.actor, updatedAt: now }).where(eq(storedFiles.id, file.id));
  const after = purgeAfter({ ...file, deletedAt: now });
  await appendAuditEntry({
    startupId: file.startupId,
    startupSlug,
    actor: by.actor,
    action: "file.deleted",
    resourceType: "file",
    resourceId: file.id,
    summary: `Deleted "${file.name}"; recoverable until ${after?.toISOString().slice(0, 10)}`,
    metadata: { purgeAfter: after?.toISOString() ?? null, statutoryRetentionUntil: file.retentionUntil?.toISOString() ?? null },
  });
}

/**
 * Permanently removes the stored bytes of files whose recovery window and statutory
 * retention have both ended and that are not under legal hold. Database rows are kept
 * (marked purged) so the audit trail still resolves.
 */
export async function purgeExpiredFiles(now = new Date()): Promise<number> {
  const d = await db();
  const cutoff = new Date(now.getTime() - deletedRetentionDays() * 86_400_000);
  const candidates = await d
    .select()
    .from(storedFiles)
    .where(
      and(
        isNotNull(storedFiles.deletedAt),
        lt(storedFiles.deletedAt, cutoff),
        isNull(storedFiles.purgedAt),
        eq(storedFiles.legalHold, false),
        or(isNull(storedFiles.retentionUntil), lt(storedFiles.retentionUntil, now)),
      ),
    )
    .orderBy(asc(storedFiles.deletedAt))
    .limit(200);
  const store = getObjectStore();
  let purged = 0;
  for (const file of candidates) {
    const versions = await d.select().from(fileVersions).where(eq(fileVersions.fileId, file.id));
    for (const v of versions) {
      if (v.purgedAt) continue;
      await store.delete(v.storageKey);
      await d.update(fileVersions).set({ purgedAt: now }).where(eq(fileVersions.id, v.id));
    }
    await d.update(storedFiles).set({ purgedAt: now }).where(eq(storedFiles.id, file.id));
    await appendAuditEntry({
      startupId: file.startupId,
      actor: "system:retention",
      action: "file.purged",
      resourceType: "file",
      resourceId: file.id,
      summary: `Permanently deleted "${file.name}" after its retention period ended`,
      metadata: { versions: versions.length, deletedAt: file.deletedAt?.toISOString() },
    }).catch(() => {});
    purged++;
  }
  return purged;
}

const gp = globalThis as unknown as { __lastFilePurge?: number };

/** Runs the purge at most once an hour, piggybacking on normal traffic. */
export function maybePurgeExpiredFiles() {
  const now = Date.now();
  if (gp.__lastFilePurge && now - gp.__lastFilePurge < 3_600_000) return;
  gp.__lastFilePurge = now;
  purgeExpiredFiles().catch((err) => logger.error("File purge failed", { error: err instanceof Error ? err.message : String(err) }));
}

/** DPDP Act erasure support: permanently removes every non-statutory file for a company. */
export async function eraseCompanyFiles(startupId: string, by: Actor): Promise<{ erased: number; retained: number }> {
  const d = await db();
  const files = await d.select().from(storedFiles).where(and(eq(storedFiles.startupId, startupId), isNull(storedFiles.purgedAt)));
  const store = getObjectStore();
  const now = new Date();
  let erased = 0;
  let retained = 0;
  for (const file of files) {
    if (file.legalHold || (file.retentionUntil && file.retentionUntil > now)) {
      retained++;
      continue;
    }
    const versions = await d.select().from(fileVersions).where(eq(fileVersions.fileId, file.id));
    for (const v of versions) {
      if (!v.purgedAt) await store.delete(v.storageKey);
    }
    await d.update(fileVersions).set({ purgedAt: now }).where(eq(fileVersions.fileId, file.id));
    await d.update(storedFiles).set({ purgedAt: now, deletedAt: file.deletedAt ?? now, deletedBy: by.actor }).where(eq(storedFiles.id, file.id));
    erased++;
  }
  return { erased, retained };
}

/**
 * DPDP Act erasure for a person: files belong to the company, so they are kept, but the
 * person's name and email are removed from upload and deletion records.
 */
export async function eraseUserFiles(userId: string, email?: string): Promise<{ files: number; versions: number }> {
  const d = await db();
  const label = "Former user";
  const files = await d
    .update(storedFiles)
    .set({ createdBy: label })
    .where(eq(storedFiles.createdById, userId))
    .returning({ id: storedFiles.id });
  const versions = await d
    .update(fileVersions)
    .set({ uploadedBy: label })
    .where(eq(fileVersions.uploadedById, userId))
    .returning({ id: fileVersions.id });
  if (email) {
    await d
      .update(storedFiles)
      .set({ deletedBy: label })
      .where(like(storedFiles.deletedBy, `%<${email.replace(/[%_\\]/g, "\\$&")}>%`));
  }
  return { files: files.length, versions: versions.length };
}
