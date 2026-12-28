import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { resolveServerSecret } from "@/lib/security/auth";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import {
  isClientKind,
  isValidFirmSlug,
  isValidSlug,
  maskContact,
  normalizeContact,
  slugify,
  type ClientKind,
  type ContactKind,
} from "./rules";

/**
 * Client portal data. A CA/CS firm adds clients (companies or not: individuals, HUFs, trusts, LLPs...),
 * lists who may sign in to each client's portal (emails and phone numbers), and keeps the client's documents.
 *
 * Isolation: every query takes the firm id or the client id and filters on it. Firm staff reach a client only
 * through `getClientForFirm(firmId, clientId)`; a portal visitor only through the client id bound to their
 * portal session. Contact values are stored encrypted, with an HMAC for look-up, so the table never holds
 * a plain email or phone number.
 *
 * Tables are created lazily (cp_ prefix), like the firm workspace tables.
 */

let ready: Promise<void> | null = null;

export function ensurePortalTables(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "cp_firm_slugs" (
        "firm_id" uuid PRIMARY KEY,
        "slug" text NOT NULL UNIQUE,
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "cp_clients" (
        "id" uuid PRIMARY KEY,
        "firm_id" uuid NOT NULL,
        "slug" text NOT NULL,
        "name" text NOT NULL,
        "kind" text NOT NULL,
        "startup_id" uuid,
        "reference" text NOT NULL DEFAULT '',
        "status" text NOT NULL DEFAULT 'active',
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "cp_clients_firm_slug_uq" UNIQUE ("firm_id", "slug")
      )`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "cp_contacts" (
        "id" uuid PRIMARY KEY,
        "client_id" uuid NOT NULL REFERENCES "cp_clients"("id") ON DELETE CASCADE,
        "kind" text NOT NULL,
        "value_hash" text NOT NULL,
        "value_sealed" text NOT NULL,
        "label" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "cp_contacts_uq" UNIQUE ("client_id", "value_hash")
      )`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "cp_codes" (
        "id" uuid PRIMARY KEY,
        "client_id" uuid NOT NULL REFERENCES "cp_clients"("id") ON DELETE CASCADE,
        "contact_id" uuid NOT NULL REFERENCES "cp_contacts"("id") ON DELETE CASCADE,
        "code_hash" text NOT NULL,
        "provider" text NOT NULL DEFAULT 'local',
        "attempts" integer NOT NULL DEFAULT 0,
        "expires_at" timestamptz NOT NULL,
        "consumed_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "cp_codes_contact_idx" ON "cp_codes" ("contact_id", "created_at")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "cp_sessions" (
        "id" uuid PRIMARY KEY,
        "token_hash" text NOT NULL UNIQUE,
        "client_id" uuid NOT NULL REFERENCES "cp_clients"("id") ON DELETE CASCADE,
        "contact_id" uuid NOT NULL REFERENCES "cp_contacts"("id") ON DELETE CASCADE,
        "method" text NOT NULL,
        "ip" text NOT NULL DEFAULT '',
        "user_agent" text NOT NULL DEFAULT '',
        "expires_at" timestamptz NOT NULL,
        "last_seen_at" timestamptz NOT NULL DEFAULT now(),
        "revoked_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "cp_files" (
        "id" uuid PRIMARY KEY,
        "client_id" uuid NOT NULL REFERENCES "cp_clients"("id") ON DELETE CASCADE,
        "firm_id" uuid NOT NULL,
        "name" text NOT NULL,
        "folder" text NOT NULL,
        "fy" text NOT NULL DEFAULT '',
        "note" text NOT NULL DEFAULT '',
        "mime" text NOT NULL,
        "size_bytes" bigint NOT NULL,
        "sha256" text NOT NULL,
        "storage_key" text NOT NULL,
        "scan" text NOT NULL DEFAULT '',
        "uploaded_by" text NOT NULL,
        "uploaded_via" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz,
        "deleted_by" text
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "cp_files_client_idx" ON "cp_files" ("client_id", "deleted_at")`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "cp_files_firm_idx" ON "cp_files" ("firm_id", "deleted_at")`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "cp_access_log" (
        "id" bigserial PRIMARY KEY,
        "firm_id" uuid NOT NULL,
        "client_id" uuid NOT NULL,
        "actor" text NOT NULL,
        "actor_kind" text NOT NULL,
        "action" text NOT NULL,
        "file_id" uuid,
        "detail" text NOT NULL DEFAULT '',
        "ip" text NOT NULL DEFAULT '',
        "country" text NOT NULL DEFAULT '',
        "user_agent" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "cp_access_log_client_idx" ON "cp_access_log" ("client_id", "created_at")`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

export function rowsOf(res: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(res)) return res as Array<Record<string, unknown>>;
  const r = (res as { rows?: unknown[] })?.rows;
  return Array.isArray(r) ? (r as Array<Record<string, unknown>>) : [];
}

const str = (v: unknown) => (v == null ? "" : String(v));
const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function db() {
  await ensurePortalTables();
  return getDb();
}

export class PortalError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 402 | 403 | 404 | 409 | 413 | 422 | 429 | 503,
  ) {
    super(message);
  }
}

// ---------- Firm slug ----------

export async function getFirmSlug(firmId: string): Promise<string | null> {
  const d = await db();
  const [r] = rowsOf(await d.execute(sql`SELECT "slug" FROM "cp_firm_slugs" WHERE "firm_id" = ${firmId}::uuid`));
  return r ? str(r.slug) : null;
}

/** The firm's slug, creating one from its name the first time (adds -2, -3... when taken). */
export async function ensureFirmSlug(firmId: string, firmName: string): Promise<string> {
  const existing = await getFirmSlug(firmId);
  if (existing) return existing;
  const base = slugify(firmName.replace(/\((Synthetic Demo|Sample)\)$/i, "")) || "firm";
  const root = isValidFirmSlug(base) ? base : `${base}-firm`.replace(/^-/, "").slice(0, 44);
  const d = await db();
  for (let i = 1; i < 50; i++) {
    const candidate = i === 1 ? root : `${root.slice(0, 44)}-${i}`;
    if (!isValidFirmSlug(candidate)) continue;
    const res = rowsOf(
      await d.execute(sql`INSERT INTO "cp_firm_slugs" ("firm_id", "slug") VALUES (${firmId}::uuid, ${candidate}) ON CONFLICT DO NOTHING RETURNING "slug"`),
    );
    if (res[0]) return candidate;
    const again = await getFirmSlug(firmId);
    if (again) return again;
  }
  throw new PortalError("Couldn't pick a web address for your firm. Set one by hand.", 409);
}

export async function setFirmSlug(firmId: string, slug: string): Promise<string> {
  const s = slug.trim().toLowerCase();
  if (!isValidFirmSlug(s)) throw new PortalError("Use 3 to 48 lowercase letters, numbers and single hyphens. Some words are reserved.", 422);
  const d = await db();
  const taken = rowsOf(await d.execute(sql`SELECT "firm_id" FROM "cp_firm_slugs" WHERE "slug" = ${s}`))[0];
  if (taken && str(taken.firm_id) !== firmId) throw new PortalError("Another firm already uses this address.", 409);
  await d.execute(sql`
    INSERT INTO "cp_firm_slugs" ("firm_id", "slug") VALUES (${firmId}::uuid, ${s})
    ON CONFLICT ("firm_id") DO UPDATE SET "slug" = EXCLUDED."slug", "updated_at" = now()`);
  return s;
}

// ---------- Clients ----------

export interface PortalClient {
  id: string;
  firmId: string;
  slug: string;
  name: string;
  kind: ClientKind;
  startupId: string | null;
  reference: string;
  status: "active" | "archived";
  createdAt: string;
}

function toClient(r: Record<string, unknown>): PortalClient {
  const kind = str(r.kind);
  return {
    id: str(r.id),
    firmId: str(r.firm_id),
    slug: str(r.slug),
    name: str(r.name),
    kind: isClientKind(kind) ? kind : "other",
    startupId: r.startup_id ? str(r.startup_id) : null,
    reference: str(r.reference),
    status: str(r.status) === "archived" ? "archived" : "active",
    createdAt: iso(r.created_at) ?? "",
  };
}

export interface PortalClientSummary extends PortalClient {
  contacts: number;
  files: number;
  bytes: number;
  lastVisitAt: string | null;
}

export async function listPortalClients(firmId: string): Promise<PortalClientSummary[]> {
  const d = await db();
  const rows = rowsOf(
    await d.execute(sql`
      SELECT c.*,
        (SELECT count(*) FROM "cp_contacts" k WHERE k."client_id" = c."id") AS "contacts",
        (SELECT count(*) FROM "cp_files" f WHERE f."client_id" = c."id" AND f."deleted_at" IS NULL) AS "files",
        (SELECT coalesce(sum(f."size_bytes"), 0) FROM "cp_files" f WHERE f."client_id" = c."id" AND f."deleted_at" IS NULL) AS "bytes",
        (SELECT max(s."created_at") FROM "cp_sessions" s WHERE s."client_id" = c."id") AS "last_visit"
      FROM "cp_clients" c WHERE c."firm_id" = ${firmId}::uuid ORDER BY c."name" ASC`),
  );
  return rows.map((r) => ({
    ...toClient(r),
    contacts: Number(r.contacts ?? 0),
    files: Number(r.files ?? 0),
    bytes: Number(r.bytes ?? 0),
    lastVisitAt: iso(r.last_visit),
  }));
}

/** A client of this firm, or null. The only way firm staff reach a client. */
export async function getClientForFirm(firmId: string, clientId: string): Promise<PortalClient | null> {
  if (!UUID_RE.test(clientId)) return null;
  const d = await db();
  const [r] = rowsOf(await d.execute(sql`SELECT * FROM "cp_clients" WHERE "id" = ${clientId}::uuid AND "firm_id" = ${firmId}::uuid`));
  return r ? toClient(r) : null;
}

export async function getClientById(clientId: string): Promise<PortalClient | null> {
  if (!UUID_RE.test(clientId)) return null;
  const d = await db();
  const [r] = rowsOf(await d.execute(sql`SELECT * FROM "cp_clients" WHERE "id" = ${clientId}::uuid`));
  return r ? toClient(r) : null;
}

export interface PortalAddress {
  client: PortalClient;
  firmName: string;
  firmSlug: string;
}

/** Resolves /<firm>/<client> to an active client of a live firm, or null. */
export async function resolvePortalAddress(firmSlug: string, clientSlug: string): Promise<PortalAddress | null> {
  const f = firmSlug.toLowerCase();
  const c = clientSlug.toLowerCase();
  if (!isValidSlug(f) || !isValidSlug(c)) return null;
  const d = await db();
  const [r] = rowsOf(
    await d.execute(sql`
      SELECT c.*, fm."name" AS "firm_name" FROM "cp_firm_slugs" s
      JOIN "cp_clients" c ON c."firm_id" = s."firm_id"
      JOIN "firms" fm ON fm."id" = s."firm_id"
      WHERE s."slug" = ${f} AND c."slug" = ${c} AND c."status" = 'active' AND fm."deleted_at" IS NULL`),
  );
  if (!r) return null;
  return { client: toClient(r), firmName: str(r.firm_name), firmSlug: f };
}

/**
 * Whether a staff member limited to some client companies may open this portal. Portals not linked to a
 * company (people, trusts, partnerships) belong to the whole firm.
 */
export function staffMayOpenPortal(allowedStartupIds: ReadonlySet<string> | null, startupId: string | null): boolean {
  return !allowedStartupIds || (startupId !== null && allowedStartupIds.has(startupId));
}

export async function createPortalClient(input: {
  firmId: string;
  name: string;
  kind: ClientKind;
  slug?: string;
  startupId?: string | null;
  reference?: string;
  createdBy: string;
}): Promise<PortalClient> {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 160);
  if (name.length < 2) throw new PortalError("Enter the client's name.", 422);
  const d = await db();
  if (input.startupId) {
    const [s] = rowsOf(await d.execute(sql`SELECT "id" FROM "startups" WHERE "id" = ${input.startupId}::uuid AND "firm_id" = ${input.firmId}::uuid`));
    if (!s) throw new PortalError("That company isn't one of your clients.", 404);
  }
  const wanted = input.slug ? input.slug.trim().toLowerCase() : slugify(name);
  if (!isValidSlug(wanted) || wanted.length < 2) throw new PortalError("Use lowercase letters, numbers and single hyphens for the address.", 422);
  const id = crypto.randomUUID();
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? wanted : `${wanted.slice(0, 44)}-${i}`;
    const res = rowsOf(
      await d.execute(sql`
        INSERT INTO "cp_clients" ("id", "firm_id", "slug", "name", "kind", "startup_id", "reference", "created_by")
        VALUES (${id}::uuid, ${input.firmId}::uuid, ${slug}, ${name}, ${input.kind}, ${input.startupId ?? null}, ${(input.reference ?? "").slice(0, 80)}, ${input.createdBy})
        ON CONFLICT ("firm_id", "slug") DO NOTHING RETURNING *`),
    );
    if (res[0]) return toClient(res[0]);
    if (input.slug) throw new PortalError("Another client of yours already uses this address.", 409);
  }
  throw new PortalError("Couldn't pick an address for this client.", 409);
}

export async function updatePortalClient(
  client: PortalClient,
  patch: { name?: string; kind?: ClientKind; slug?: string; reference?: string; status?: "active" | "archived" },
): Promise<PortalClient> {
  const d = await db();
  const name = patch.name !== undefined ? patch.name.trim().replace(/\s+/g, " ").slice(0, 160) : client.name;
  if (name.length < 2) throw new PortalError("Enter the client's name.", 422);
  const slug = patch.slug !== undefined ? patch.slug.trim().toLowerCase() : client.slug;
  if (!isValidSlug(slug) || slug.length < 2) throw new PortalError("Use lowercase letters, numbers and single hyphens for the address.", 422);
  if (slug !== client.slug) {
    const [taken] = rowsOf(await d.execute(sql`SELECT "id" FROM "cp_clients" WHERE "firm_id" = ${client.firmId}::uuid AND "slug" = ${slug}`));
    if (taken) throw new PortalError("Another client of yours already uses this address.", 409);
  }
  const [r] = rowsOf(
    await d.execute(sql`
      UPDATE "cp_clients" SET "name" = ${name}, "kind" = ${patch.kind ?? client.kind}, "slug" = ${slug},
        "reference" = ${(patch.reference ?? client.reference).slice(0, 80)}, "status" = ${patch.status ?? client.status}
      WHERE "id" = ${client.id}::uuid AND "firm_id" = ${client.firmId}::uuid RETURNING *`),
  );
  if ((patch.status ?? client.status) === "archived") await revokeClientSessions(client.id);
  return toClient(r!);
}

// ---------- Contacts (who may sign in) ----------

export function contactHash(kind: ContactKind, normalized: string): string {
  return crypto.createHmac("sha256", resolveServerSecret("client-portal-contact")).update(`${kind}:${normalized}`).digest("hex");
}

export interface PortalContact {
  id: string;
  kind: ContactKind;
  value: string;
  masked: string;
  label: string;
  createdAt: string;
}

function openContact(clientId: string, r: Record<string, unknown>): PortalContact {
  const kind = str(r.kind) === "phone" ? "phone" : "email";
  let value = "";
  try {
    value = decryptSecret(str(r.value_sealed), clientId, str(r.id));
  } catch {
    value = "";
  }
  return { id: str(r.id), kind, value, masked: value ? maskContact(kind, value) : "Unreadable", label: str(r.label), createdAt: iso(r.created_at) ?? "" };
}

export async function listContacts(clientId: string): Promise<PortalContact[]> {
  const d = await db();
  const rows = rowsOf(await d.execute(sql`SELECT * FROM "cp_contacts" WHERE "client_id" = ${clientId}::uuid ORDER BY "created_at" ASC`));
  return rows.map((r) => openContact(clientId, r));
}

export const MAX_CONTACTS_PER_CLIENT = 10;

export async function addContact(clientId: string, kind: ContactKind, raw: string, label = ""): Promise<PortalContact> {
  const value = normalizeContact(kind, raw);
  if (!value) throw new PortalError(kind === "email" ? "Enter a valid email address." : "Enter a valid mobile number, with the country code if it isn't Indian.", 422);
  const d = await db();
  const [{ n }] = rowsOf(await d.execute(sql`SELECT count(*) AS "n" FROM "cp_contacts" WHERE "client_id" = ${clientId}::uuid`)) as [{ n: unknown }];
  if (Number(n) >= MAX_CONTACTS_PER_CLIENT) throw new PortalError(`A client can have up to ${MAX_CONTACTS_PER_CLIENT} people who sign in.`, 409);
  const id = crypto.randomUUID();
  const res = rowsOf(
    await d.execute(sql`
      INSERT INTO "cp_contacts" ("id", "client_id", "kind", "value_hash", "value_sealed", "label")
      VALUES (${id}::uuid, ${clientId}::uuid, ${kind}, ${contactHash(kind, value)}, ${encryptSecret(value, clientId, id)}, ${label.trim().slice(0, 80)})
      ON CONFLICT ("client_id", "value_hash") DO NOTHING RETURNING *`),
  );
  if (!res[0]) throw new PortalError("This person can already sign in.", 409);
  return openContact(clientId, res[0]);
}

export async function removeContact(clientId: string, contactId: string): Promise<boolean> {
  if (!UUID_RE.test(contactId)) return false;
  const d = await db();
  // Sessions and codes cascade, so the person is signed out at once.
  const res = rowsOf(await d.execute(sql`DELETE FROM "cp_contacts" WHERE "id" = ${contactId}::uuid AND "client_id" = ${clientId}::uuid RETURNING "id"`));
  return res.length > 0;
}

/** The authorised contact on this client matching the typed identifier, or null. */
export async function findContact(clientId: string, kind: ContactKind, normalized: string): Promise<{ id: string } | null> {
  const d = await db();
  const [r] = rowsOf(
    await d.execute(sql`SELECT "id" FROM "cp_contacts" WHERE "client_id" = ${clientId}::uuid AND "value_hash" = ${contactHash(kind, normalized)}`),
  );
  return r ? { id: str(r.id) } : null;
}

// ---------- Access log ----------

export interface AccessEvent {
  firmId: string;
  clientId: string;
  actor: string;
  actorKind: "client" | "staff" | "system";
  action: string;
  fileId?: string | null;
  detail?: string;
  req?: Request;
}

export function requestMeta(req?: Request) {
  if (!req) return { ip: "", country: "", userAgent: "" };
  return {
    ip: (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || req.headers.get("x-real-ip") || "").trim().slice(0, 64),
    country: (req.headers.get("cf-ipcountry") || "").slice(0, 8),
    userAgent: (req.headers.get("user-agent") || "").slice(0, 300),
  };
}

export async function logAccess(e: AccessEvent): Promise<void> {
  const d = await db();
  const m = requestMeta(e.req);
  await d.execute(sql`
    INSERT INTO "cp_access_log" ("firm_id", "client_id", "actor", "actor_kind", "action", "file_id", "detail", "ip", "country", "user_agent")
    VALUES (${e.firmId}::uuid, ${e.clientId}::uuid, ${e.actor.slice(0, 200)}, ${e.actorKind}, ${e.action}, ${e.fileId ?? null}, ${(e.detail ?? "").slice(0, 300)}, ${m.ip}, ${m.country}, ${m.userAgent})`);
}

export interface AccessLogRow {
  at: string;
  actor: string;
  actorKind: string;
  action: string;
  fileName: string | null;
  detail: string;
  ip: string;
  country: string;
}

export async function listAccessLog(firmId: string, clientId: string, limit = 100): Promise<AccessLogRow[]> {
  const d = await db();
  const rows = rowsOf(
    await d.execute(sql`
      SELECT l.*, f."name" AS "file_name" FROM "cp_access_log" l
      LEFT JOIN "cp_files" f ON f."id" = l."file_id" AND f."client_id" = l."client_id"
      WHERE l."firm_id" = ${firmId}::uuid AND l."client_id" = ${clientId}::uuid
      ORDER BY l."created_at" DESC LIMIT ${Math.min(Math.max(limit, 1), 500)}`),
  );
  return rows.map((r) => ({
    at: iso(r.created_at) ?? "",
    actor: str(r.actor),
    actorKind: str(r.actor_kind),
    action: str(r.action),
    fileName: r.file_name ? str(r.file_name) : null,
    detail: str(r.detail),
    ip: str(r.ip),
    country: str(r.country),
  }));
}

// ---------- Sessions ----------

export async function revokeClientSessions(clientId: string): Promise<void> {
  const d = await db();
  await d.execute(sql`UPDATE "cp_sessions" SET "revoked_at" = now() WHERE "client_id" = ${clientId}::uuid AND "revoked_at" IS NULL`);
}
