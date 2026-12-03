import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { decryptSecret, encryptSecret } from "./crypto";
import { ensureSecurityTables, iso, newId, rowsOf } from "./store";

/**
 * Outgoing webhooks: when something is recorded in a company's audit trail, every webhook of that company's
 * organisation gets a small signed JSON POST. Only the event name, company and summary are sent, never
 * the entry's metadata (which can hold personal data).
 *
 * Signature: `Stakethread-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">` with the
 * webhook's signing secret. Receivers should reject timestamps older than 5 minutes.
 */

const SECRET_SCOPE = "sec-webhooks";
const MAX_PER_ORG = 5;
const DISABLE_AFTER_FAILURES = 20;
const TIMEOUT_MS = 5000;

export interface WebhookRow {
  id: string;
  firmId: string;
  url: string;
  events: string[];
  createdBy: string;
  createdAt: string;
  disabledAt: string | null;
  failures: number;
  lastStatus: number | null;
  lastDeliveryAt: string | null;
}

function toRow(r: Record<string, unknown>): WebhookRow {
  return {
    id: String(r.id),
    firmId: String(r.firm_id),
    url: String(r.url),
    events: Array.isArray(r.events) ? (r.events as string[]) : JSON.parse(String(r.events ?? '["*"]')),
    createdBy: String(r.created_by ?? ""),
    createdAt: iso(r.created_at)!,
    disabledAt: iso(r.disabled_at),
    failures: Number(r.failures ?? 0),
    lastStatus: r.last_status == null ? null : Number(r.last_status),
    lastDeliveryAt: iso(r.last_delivery_at),
  };
}

/**
 * Only public HTTPS endpoints: no credentials in the URL, no localhost, no private or link-local IP literals,
 * no non-standard ports. Keeps the Worker from being used to probe internal networks.
 */
export function validateWebhookUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { ok: false, error: "Enter a full URL starting with https://" };
  }
  if (u.protocol !== "https:") return { ok: false, error: "Webhook URLs must use https://" };
  if (u.username || u.password) return { ok: false, error: "Don't put a username or password in the URL." };
  if (u.port && u.port !== "443") return { ok: false, error: "Use the standard HTTPS port (443)." };
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".") && !host.includes(":")) {
    return { ok: false, error: "Use a public address, not a local one." };
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split(".").map(Number) as [number, number];
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224) {
      return { ok: false, error: "Use a public address, not a private network one." };
    }
  }
  if (host.includes(":")) return { ok: false, error: "Use a domain name rather than an IPv6 address." };
  if (u.href.length > 500) return { ok: false, error: "That URL is too long." };
  return { ok: true, url: u.href };
}

export function signPayload(secret: string, timestamp: number, body: string): string {
  return crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`, "utf8").digest("hex");
}

export function signatureHeader(secret: string, timestamp: number, body: string): string {
  return `t=${timestamp},v1=${signPayload(secret, timestamp, body)}`;
}

export class WebhookLimitError extends Error {}

export async function createWebhook(firmId: string, url: string, createdBy: string): Promise<{ row: WebhookRow; secret: string }> {
  await ensureSecurityTables();
  const db = await getDb();
  const n = rowsOf(await db.execute(sql`SELECT count(*)::int AS n FROM "sec_webhooks" WHERE "firm_id" = ${firmId}::uuid`))[0]?.n;
  if (Number(n ?? 0) >= MAX_PER_ORG) throw new WebhookLimitError(`An organisation can have up to ${MAX_PER_ORG} webhooks.`);
  const id = newId("wh");
  const secret = `whsec_${crypto.randomBytes(24).toString("base64url")}`;
  const rows = rowsOf(
    await db.execute(sql`
      INSERT INTO "sec_webhooks" ("id", "firm_id", "url", "secret_enc", "created_by")
      VALUES (${id}, ${firmId}::uuid, ${url}, ${encryptSecret(secret, SECRET_SCOPE, id)}, ${createdBy})
      RETURNING *`),
  );
  hasAnyCache = null;
  return { row: toRow(rows[0]!), secret };
}

export async function listWebhooks(firmId: string): Promise<WebhookRow[]> {
  await ensureSecurityTables();
  const db = await getDb();
  return rowsOf(await db.execute(sql`SELECT * FROM "sec_webhooks" WHERE "firm_id" = ${firmId}::uuid ORDER BY "created_at" DESC`)).map(toRow);
}

export async function deleteWebhook(firmId: string, id: string): Promise<boolean> {
  await ensureSecurityTables();
  const db = await getDb();
  const rows = rowsOf(await db.execute(sql`DELETE FROM "sec_webhooks" WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid RETURNING "id"`));
  hasAnyCache = null;
  return rows.length > 0;
}

/** Turns a webhook back on after it was paused for repeated failures. */
export async function enableWebhook(firmId: string, id: string): Promise<boolean> {
  await ensureSecurityTables();
  const db = await getDb();
  const rows = rowsOf(
    await db.execute(sql`UPDATE "sec_webhooks" SET "disabled_at" = NULL, "failures" = 0 WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid RETURNING "id"`),
  );
  hasAnyCache = null;
  return rows.length > 0;
}

export interface WebhookEvent {
  id: string;
  type: string;
  createdAt: string;
  company: { slug: string | null; name: string | null } | null;
  summary: string;
  actor: string;
  auditSeq: number | null;
  auditHash: string | null;
}

/** Sends one event to one webhook and records the result. Never throws. */
export async function deliver(hook: Pick<WebhookRow, "id">, secretEnc: string, event: WebhookEvent): Promise<number> {
  const db = await getDb();
  let status = 0;
  try {
    const secret = decryptSecret(secretEnc, SECRET_SCOPE, hook.id);
    const body = JSON.stringify(event);
    const ts = Math.floor(Date.now() / 1000);
    const row = rowsOf(await db.execute(sql`SELECT "url" FROM "sec_webhooks" WHERE "id" = ${hook.id}`))[0];
    if (!row) return 0;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const res = await fetch(String(row.url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Stakethread-Webhooks/1",
        "stakethread-event": event.type,
        "stakethread-delivery": event.id,
        "stakethread-signature": signatureHeader(secret, ts, body),
      },
      body,
      redirect: "manual",
      signal: ctrl.signal,
    }).finally(() => clearTimeout(timer));
    status = res.status;
    await res.body?.cancel().catch(() => undefined);
  } catch {
    status = 0;
  }
  const ok = status >= 200 && status < 300;
  await db
    .execute(
      ok
        ? sql`UPDATE "sec_webhooks" SET "failures" = 0, "last_status" = ${status}, "last_delivery_at" = now() WHERE "id" = ${hook.id}`
        : sql`UPDATE "sec_webhooks" SET "failures" = "failures" + 1, "last_status" = ${status}, "last_delivery_at" = now(),
            "disabled_at" = CASE WHEN "failures" + 1 >= ${DISABLE_AFTER_FAILURES} THEN now() ELSE "disabled_at" END WHERE "id" = ${hook.id}`,
    )
    .catch(() => undefined);
  return status;
}

let hasAnyCache: { at: number; value: boolean } | null = null;

async function anyWebhooks(): Promise<boolean> {
  if (hasAnyCache && Date.now() - hasAnyCache.at < 60_000) return hasAnyCache.value;
  await ensureSecurityTables();
  const db = await getDb();
  const value = rowsOf(await db.execute(sql`SELECT 1 AS x FROM "sec_webhooks" WHERE "disabled_at" IS NULL LIMIT 1`)).length > 0;
  hasAnyCache = { at: Date.now(), value };
  return value;
}

/** Sends an audit entry to the webhooks of the company's organisation. */
export async function dispatchAuditEntry(entry: { id: string; seq: number; startupId: string | null; action: string; summary: string; actor: string; entryHash: string; createdAt: Date }): Promise<void> {
  if (!entry.startupId || !(await anyWebhooks())) return;
  const db = await getDb();
  const s = rowsOf(await db.execute(sql`SELECT "firm_id", "slug", "name" FROM "startups" WHERE "id" = ${entry.startupId}::uuid LIMIT 1`))[0];
  if (!s) return;
  const hooks = rowsOf(
    await db.execute(sql`SELECT "id", "secret_enc", "events" FROM "sec_webhooks" WHERE "firm_id" = ${String(s.firm_id)}::uuid AND "disabled_at" IS NULL`),
  );
  if (hooks.length === 0) return;
  const event: WebhookEvent = {
    id: `evt_${entry.id}`,
    type: entry.action,
    createdAt: entry.createdAt.toISOString(),
    company: { slug: String(s.slug), name: String(s.name) },
    summary: entry.summary,
    actor: entry.actor,
    auditSeq: entry.seq,
    auditHash: entry.entryHash,
  };
  await Promise.all(hooks.map((h) => deliver({ id: String(h.id) }, String(h.secret_enc), event)));
}

/** A test ping, so people can check their endpoint and signature code. */
export async function sendTestEvent(firmId: string, id: string): Promise<number | null> {
  await ensureSecurityTables();
  const db = await getDb();
  const h = rowsOf(await db.execute(sql`SELECT "id", "secret_enc" FROM "sec_webhooks" WHERE "id" = ${id} AND "firm_id" = ${firmId}::uuid`))[0];
  if (!h) return null;
  return deliver({ id }, String(h.secret_enc), {
    id: `evt_test_${crypto.randomBytes(6).toString("hex")}`,
    type: "webhook.test",
    createdAt: new Date().toISOString(),
    company: null,
    summary: "Test event from Stakethread",
    actor: "Stakethread",
    auditSeq: null,
    auditHash: null,
  });
}

/** Runs work after the response on Cloudflare (waitUntil), or in the background elsewhere. */
export async function runInBackground(task: () => Promise<void>): Promise<void> {
  const p = task().catch(() => undefined);
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    getCloudflareContext().ctx.waitUntil(p);
  } catch {
    // Not on Workers (tests, local dev): the promise simply runs on.
  }
}
