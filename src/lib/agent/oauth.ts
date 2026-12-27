import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { resolveServerSecret } from "@/lib/security/auth";
import { iso, newId, rowsOf } from "@/lib/security/store";

/**
 * OAuth 2.1 authorisation server for the AI connector (MCP), so people can add Stakethread to Claude,
 * ChatGPT and other assistants by pasting one URL. Public clients only, PKCE (S256) required.
 * Clients register by Client ID Metadata Document (an https URL as client_id) or, for older clients,
 * Dynamic Client Registration. Only hashes of codes and tokens are stored.
 *
 * Limits, on purpose stricter than the usual defaults:
 *  - access tokens last 1 hour; refresh tokens rotate on every use and last 30 days;
 *  - every connection ends 90 days after it was approved, then the person approves again;
 *  - a refresh token used twice ends the whole connection (stolen-token signal).
 */

export const AGENT_SCOPES = ["companies:read", "captable:read", "compliance:read", "drafts:write"] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];
export const READ_SCOPES: AgentScope[] = ["companies:read", "captable:read", "compliance:read"];

export const AGENT_SCOPE_LABEL: Record<AgentScope, string> = {
  "companies:read": "See your companies and their basic details",
  "captable:read": "Read cap tables and the share ledger",
  "compliance:read": "Read compliance deadlines and secretarial drafts",
  "drafts:write": "Save board papers as drafts for a person to review (never files, signs or approves)",
};

export const ACCESS_TTL_SEC = 60 * 60;
export const REFRESH_TTL_SEC = 30 * 24 * 60 * 60;
export const GRANT_TTL_SEC = 90 * 24 * 60 * 60;
const CODE_TTL_SEC = 5 * 60;
const CIMD_CACHE_MS = 60 * 60_000;
const MAX_GRANTS_PER_USER_ORG = 20;

let ready: Promise<void> | null = null;
export function ensureOauthTables(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = await getDb();
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "sec_oauth_clients" (
          "client_id" text PRIMARY KEY,
          "kind" text NOT NULL,
          "name" text NOT NULL,
          "uri" text,
          "redirect_uris" jsonb NOT NULL DEFAULT '[]'::jsonb,
          "fetched_at" timestamptz,
          "created_at" timestamptz NOT NULL DEFAULT now()
        )`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "sec_oauth_codes" (
          "code_hash" text PRIMARY KEY,
          "client_id" text NOT NULL,
          "user_id" uuid NOT NULL,
          "firm_id" uuid NOT NULL,
          "scopes" jsonb NOT NULL,
          "redirect_uri" text NOT NULL,
          "code_challenge" text NOT NULL,
          "resource" text,
          "expires_at" timestamptz NOT NULL,
          "used_at" timestamptz,
          "grant_id" text
        )`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "sec_oauth_grants" (
          "id" text PRIMARY KEY,
          "client_id" text NOT NULL,
          "client_name" text NOT NULL,
          "firm_id" uuid NOT NULL,
          "user_id" uuid NOT NULL,
          "scopes" jsonb NOT NULL,
          "created_at" timestamptz NOT NULL DEFAULT now(),
          "expires_at" timestamptz NOT NULL,
          "last_used_at" timestamptz,
          "revoked_at" timestamptz,
          "revoked_reason" text
        )`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "sec_oauth_grants_firm_idx" ON "sec_oauth_grants" ("firm_id", "user_id")`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "sec_oauth_tokens" (
          "token_hash" text PRIMARY KEY,
          "grant_id" text NOT NULL,
          "kind" text NOT NULL,
          "expires_at" timestamptz NOT NULL,
          "used_at" timestamptz,
          "created_at" timestamptz NOT NULL DEFAULT now()
        )`);
      await db.execute(sql`CREATE INDEX IF NOT EXISTS "sec_oauth_tokens_grant_idx" ON "sec_oauth_tokens" ("grant_id")`);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

const sha = (s: string) => crypto.createHash("sha256").update(s, "utf8").digest("hex");
const rand = (prefix: string) => `${prefix}${crypto.randomBytes(32).toString("base64url")}`;

export function parseScopes(raw: string | null | undefined): AgentScope[] {
  const asked = (raw ?? "").split(/\s+/).filter(Boolean);
  if (asked.length === 0) return [...READ_SCOPES];
  return AGENT_SCOPES.filter((s) => asked.includes(s));
}

// ─── Redirect URIs ──────────────────────────────────────────────────────────────────────────────

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** https anywhere; http only on this machine (native apps); private-use schemes like com.example.app:/cb. */
export function isAllowedRedirectUri(raw: string): boolean {
  if (raw.length > 500) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.hash) return false;
  if (u.username || u.password) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") return LOOPBACK.has(u.hostname);
  const scheme = u.protocol.slice(0, -1);
  return scheme.includes(".") && /^[a-z][a-z0-9+.-]*$/.test(scheme);
}

/** Exact match, except loopback redirects may use any port (RFC 8252 7.3). */
export function redirectMatches(registered: string[], asked: string): boolean {
  if (registered.includes(asked)) return true;
  let a: URL;
  try {
    a = new URL(asked);
  } catch {
    return false;
  }
  if (a.protocol !== "http:" || !LOOPBACK.has(a.hostname)) return false;
  return registered.some((r) => {
    try {
      const u = new URL(r);
      return u.protocol === "http:" && u.hostname === a.hostname && u.pathname === a.pathname && u.search === a.search;
    } catch {
      return false;
    }
  });
}

// ─── Clients ────────────────────────────────────────────────────────────────────────────────────

export interface OauthClient {
  clientId: string;
  kind: "dcr" | "cimd";
  name: string;
  uri: string | null;
  redirectUris: string[];
}

const cleanName = (s: unknown, fallback: string) => {
  const v = typeof s === "string" ? s.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 80) : "";
  return v || fallback;
};

export class OauthError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

export async function registerClient(body: Record<string, unknown>): Promise<OauthClient & { issuedAt: number }> {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (uris.length === 0 || uris.length > 10) throw new OauthError("invalid_redirect_uri", "Give between 1 and 10 redirect_uris.");
  const bad = uris.find((u) => !isAllowedRedirectUri(u));
  if (bad) throw new OauthError("invalid_redirect_uri", `Redirect URI not allowed: ${bad.slice(0, 120)}`);
  const method = body.token_endpoint_auth_method ?? "none";
  if (method !== "none") throw new OauthError("invalid_client_metadata", "Only public clients (token_endpoint_auth_method 'none') with PKCE are supported.");
  const grants = Array.isArray(body.grant_types) ? body.grant_types : ["authorization_code"];
  if (grants.some((g) => g !== "authorization_code" && g !== "refresh_token")) throw new OauthError("invalid_client_metadata", "Only authorization_code and refresh_token grants are supported.");
  const clientId = `stc_${crypto.randomBytes(16).toString("hex")}`;
  const name = cleanName(body.client_name, "AI assistant");
  const uri = typeof body.client_uri === "string" && /^https:\/\//.test(body.client_uri) ? body.client_uri.slice(0, 300) : null;
  await ensureOauthTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "sec_oauth_clients" ("client_id", "kind", "name", "uri", "redirect_uris")
    VALUES (${clientId}, 'dcr', ${name}, ${uri}, ${JSON.stringify(uris)}::jsonb)`);
  return { clientId, kind: "dcr", name, uri, redirectUris: uris, issuedAt: Math.floor(Date.now() / 1000) };
}

/** A Client ID Metadata Document URL: https, a path, no IP literals or local names (no SSRF into our network). */
export function isCimdClientId(id: string): boolean {
  let u: URL;
  try {
    u = new URL(id);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.pathname === "/" || u.hash || u.username || u.password || u.port) return false;
  const h = u.hostname;
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.startsWith("[") || /(^|\.)(localhost|local|internal|test)$/.test(h)) return false;
  return id.length <= 500;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** Reads at most `max` bytes of a response body; larger bodies are refused without reading them all. */
async function readCapped(res: Response, max: number): Promise<string> {
  const tooLarge = () => new OauthError("invalid_client", "The client's metadata document is too large.");
  if (Number(res.headers.get("content-length") ?? 0) > max) throw tooLarge();
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
  } catch (err) {
    if (err instanceof OauthError) throw err;
    throw new OauthError("invalid_client", "Couldn't fetch the client's metadata document.");
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

async function fetchCimd(clientId: string, fetcher: Fetcher): Promise<OauthClient> {
  const ctl = new AbortController();
  // The timer covers the whole body too, so a slow trickle can't hold the Worker open.
  const t = setTimeout(() => ctl.abort(), 5000);
  let text: string;
  try {
    let res: Response;
    try {
      res = await fetcher(clientId, { redirect: "manual", signal: ctl.signal, headers: { accept: "application/json" } });
    } catch {
      throw new OauthError("invalid_client", "Couldn't fetch the client's metadata document.");
    }
    if (res.status !== 200) throw new OauthError("invalid_client", "The client's metadata document isn't available.");
    text = await readCapped(res, 64_000);
  } finally {
    clearTimeout(t);
  }
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new OauthError("invalid_client", "The client's metadata document isn't valid JSON.");
  }
  if (doc.client_id !== clientId) throw new OauthError("invalid_client", "The metadata document's client_id doesn't match its URL.");
  const uris = Array.isArray(doc.redirect_uris) ? doc.redirect_uris.filter((u): u is string => typeof u === "string" && isAllowedRedirectUri(u)).slice(0, 20) : [];
  if (uris.length === 0) throw new OauthError("invalid_client", "The metadata document lists no usable redirect_uris.");
  if (doc.token_endpoint_auth_method !== undefined && doc.token_endpoint_auth_method !== "none") {
    throw new OauthError("invalid_client", "Only public clients are supported.");
  }
  return {
    clientId,
    kind: "cimd",
    name: cleanName(doc.client_name, new URL(clientId).hostname),
    uri: typeof doc.client_uri === "string" && /^https:\/\//.test(doc.client_uri) ? doc.client_uri.slice(0, 300) : null,
    redirectUris: uris,
  };
}

export async function getClient(clientId: string, fetcher: Fetcher = fetch): Promise<OauthClient | null> {
  if (!clientId || clientId.length > 500) return null;
  await ensureOauthTables();
  const db = await getDb();
  const [r] = rowsOf(await db.execute(sql`SELECT * FROM "sec_oauth_clients" WHERE "client_id" = ${clientId} LIMIT 1`));
  const cached = r
    ? {
        clientId: String(r.client_id),
        kind: String(r.kind) as "dcr" | "cimd",
        name: String(r.name),
        uri: r.uri ? String(r.uri) : null,
        redirectUris: Array.isArray(r.redirect_uris) ? (r.redirect_uris as string[]) : JSON.parse(String(r.redirect_uris)),
        fetchedAt: iso(r.fetched_at),
      }
    : null;
  if (cached && (cached.kind === "dcr" || (cached.fetchedAt && Date.now() - Date.parse(cached.fetchedAt) < CIMD_CACHE_MS))) return cached;
  if (!isCimdClientId(clientId)) return null;
  const fresh = await fetchCimd(clientId, fetcher);
  await db.execute(sql`
    INSERT INTO "sec_oauth_clients" ("client_id", "kind", "name", "uri", "redirect_uris", "fetched_at")
    VALUES (${clientId}, 'cimd', ${fresh.name}, ${fresh.uri}, ${JSON.stringify(fresh.redirectUris)}::jsonb, now())
    ON CONFLICT ("client_id") DO UPDATE SET "name" = EXCLUDED."name", "uri" = EXCLUDED."uri", "redirect_uris" = EXCLUDED."redirect_uris", "fetched_at" = now()`);
  return fresh;
}

// ─── Consent form token (binds the approval form to this user and request) ──────────────────────

export function consentToken(parts: string[], now = Date.now()): string {
  const exp = Math.floor(now / 1000) + 15 * 60;
  const mac = crypto.createHmac("sha256", resolveServerSecret("oauth-consent")).update(`${exp}|${parts.join("|")}`).digest("base64url");
  return `${exp}.${mac}`;
}

export function verifyConsentToken(token: string, parts: string[], now = Date.now()): boolean {
  const [expRaw, mac] = token.split(".");
  const exp = Number(expRaw);
  if (!mac || !Number.isFinite(exp) || exp * 1000 < now) return false;
  const want = crypto.createHmac("sha256", resolveServerSecret("oauth-consent")).update(`${exp}|${parts.join("|")}`).digest("base64url");
  return want.length === mac.length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(mac));
}

// ─── Codes, grants and tokens ───────────────────────────────────────────────────────────────────

export async function issueCode(p: { clientId: string; userId: string; firmId: string; scopes: AgentScope[]; redirectUri: string; codeChallenge: string; resource: string | null }): Promise<string> {
  await ensureOauthTables();
  const code = rand("stk_code_");
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "sec_oauth_codes" ("code_hash", "client_id", "user_id", "firm_id", "scopes", "redirect_uri", "code_challenge", "resource", "expires_at")
    VALUES (${sha(code)}, ${p.clientId}, ${p.userId}::uuid, ${p.firmId}::uuid, ${JSON.stringify(p.scopes)}::jsonb, ${p.redirectUri}, ${p.codeChallenge}, ${p.resource},
      ${new Date(Date.now() + CODE_TTL_SEC * 1000).toISOString()}::timestamptz)`);
  return code;
}

export const pkceChallenge = (verifier: string) => crypto.createHash("sha256").update(verifier, "ascii").digest("base64url");

export interface TokenSet {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

async function mintTokens(grantId: string, scopes: string[], grantExpiresAt: string): Promise<TokenSet> {
  const db = await getDb();
  const access = rand("stk_oat_");
  const refresh = rand("stk_ort_");
  const refreshExp = new Date(Math.min(Date.now() + REFRESH_TTL_SEC * 1000, Date.parse(grantExpiresAt))).toISOString();
  const accessExp = new Date(Math.min(Date.now() + ACCESS_TTL_SEC * 1000, Date.parse(grantExpiresAt))).toISOString();
  await db.execute(sql`
    INSERT INTO "sec_oauth_tokens" ("token_hash", "grant_id", "kind", "expires_at") VALUES
      (${sha(access)}, ${grantId}, 'access', ${accessExp}::timestamptz),
      (${sha(refresh)}, ${grantId}, 'refresh', ${refreshExp}::timestamptz)`);
  return { access_token: access, token_type: "Bearer", expires_in: Math.max(1, Math.floor((Date.parse(accessExp) - Date.now()) / 1000)), refresh_token: refresh, scope: scopes.join(" ") };
}

export async function revokeGrant(grantId: string, reason: string): Promise<void> {
  await ensureOauthTables();
  const db = await getDb();
  await db.execute(sql`UPDATE "sec_oauth_grants" SET "revoked_at" = now(), "revoked_reason" = ${reason} WHERE "id" = ${grantId} AND "revoked_at" IS NULL`);
  await db.execute(sql`DELETE FROM "sec_oauth_tokens" WHERE "grant_id" = ${grantId}`);
}

export async function exchangeCode(p: { code: string; clientId: string; redirectUri: string; codeVerifier: string; resource: string | null }): Promise<{ tokens: TokenSet; grant: GrantRow }> {
  if (!p.code || !p.codeVerifier) throw new OauthError("invalid_request", "code and code_verifier are required.");
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(p.codeVerifier)) throw new OauthError("invalid_grant", "code_verifier is malformed.");
  await ensureOauthTables();
  const db = await getDb();
  const hash = sha(p.code);
  const [row] = rowsOf(await db.execute(sql`UPDATE "sec_oauth_codes" SET "used_at" = now() WHERE "code_hash" = ${hash} AND "used_at" IS NULL RETURNING *`));
  if (!row) {
    // A code presented twice: end whatever connection the first use created (RFC 6749 4.1.2).
    const [used] = rowsOf(await db.execute(sql`SELECT "grant_id" FROM "sec_oauth_codes" WHERE "code_hash" = ${hash} LIMIT 1`));
    if (used?.grant_id) await revokeGrant(String(used.grant_id), "code_reused");
    throw new OauthError("invalid_grant", "This authorisation code is invalid or was already used.");
  }
  if (Date.parse(iso(row.expires_at)!) < Date.now()) throw new OauthError("invalid_grant", "This authorisation code has expired.");
  if (String(row.client_id) !== p.clientId) throw new OauthError("invalid_grant", "The code was issued to another client.");
  if (String(row.redirect_uri) !== p.redirectUri) throw new OauthError("invalid_grant", "redirect_uri doesn't match the authorisation request.");
  if (row.resource && p.resource && String(row.resource) !== p.resource) throw new OauthError("invalid_target", "resource doesn't match the authorisation request.");
  if (pkceChallenge(p.codeVerifier) !== String(row.code_challenge)) throw new OauthError("invalid_grant", "PKCE verification failed.");

  const client = await getClient(p.clientId);
  const scopes = Array.isArray(row.scopes) ? (row.scopes as string[]) : (JSON.parse(String(row.scopes)) as string[]);
  const grantId = newId("grant");
  const expiresAt = new Date(Date.now() + GRANT_TTL_SEC * 1000).toISOString();
  // Keep at most a handful of live connections per person and organisation: the oldest goes first.
  const live = rowsOf(
    await db.execute(sql`SELECT "id" FROM "sec_oauth_grants" WHERE "firm_id" = ${String(row.firm_id)}::uuid AND "user_id" = ${String(row.user_id)}::uuid
      AND "revoked_at" IS NULL AND "expires_at" > now() ORDER BY "created_at" ASC`),
  );
  for (const old of live.slice(0, Math.max(0, live.length - (MAX_GRANTS_PER_USER_ORG - 1)))) await revokeGrant(String(old.id), "replaced");
  await db.execute(sql`
    INSERT INTO "sec_oauth_grants" ("id", "client_id", "client_name", "firm_id", "user_id", "scopes", "expires_at")
    VALUES (${grantId}, ${p.clientId}, ${client?.name ?? "AI assistant"}, ${String(row.firm_id)}::uuid, ${String(row.user_id)}::uuid, ${JSON.stringify(scopes)}::jsonb, ${expiresAt}::timestamptz)`);
  await db.execute(sql`UPDATE "sec_oauth_codes" SET "grant_id" = ${grantId} WHERE "code_hash" = ${hash}`);
  const grant = (await getGrant(grantId))!;
  return { tokens: await mintTokens(grantId, scopes, expiresAt), grant };
}

export async function refreshTokens(p: { refreshToken: string; clientId: string }): Promise<{ tokens: TokenSet; grant: GrantRow }> {
  if (!p.refreshToken.startsWith("stk_ort_")) throw new OauthError("invalid_grant", "Unknown refresh token.");
  await ensureOauthTables();
  const db = await getDb();
  const hash = sha(p.refreshToken);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM "sec_oauth_tokens" WHERE "token_hash" = ${hash} AND "kind" = 'refresh' LIMIT 1`));
  if (!row) throw new OauthError("invalid_grant", "Unknown refresh token.");
  const grant = await getGrant(String(row.grant_id));
  if (!grant || grant.clientId !== p.clientId) throw new OauthError("invalid_grant", "Unknown refresh token.");
  if (row.used_at) {
    await revokeGrant(grant.id, "refresh_reused");
    throw new OauthError("invalid_grant", "This refresh token was already used, so the connection was ended. Connect again.");
  }
  const [claimed] = rowsOf(await db.execute(sql`UPDATE "sec_oauth_tokens" SET "used_at" = now() WHERE "token_hash" = ${hash} AND "used_at" IS NULL RETURNING "grant_id"`));
  if (!claimed) {
    await revokeGrant(grant.id, "refresh_reused");
    throw new OauthError("invalid_grant", "This refresh token was already used.");
  }
  if (Date.parse(iso(row.expires_at)!) < Date.now() || !grantIsLive(grant)) throw new OauthError("invalid_grant", "This connection has expired. Connect again.");
  // Old access tokens from this grant stop working once a new pair is issued. Used refresh tokens stay (until they
  // expire) so a replay is recognised and ends the connection.
  await db.execute(sql`DELETE FROM "sec_oauth_tokens" WHERE "grant_id" = ${grant.id} AND ("kind" = 'access' OR ("used_at" IS NOT NULL AND "expires_at" < now()))`);
  return { tokens: await mintTokens(grant.id, grant.scopes, grant.expiresAt), grant };
}

export interface GrantRow {
  id: string;
  clientId: string;
  clientName: string;
  firmId: string;
  userId: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const toGrant = (r: Record<string, unknown>): GrantRow => ({
  id: String(r.id),
  clientId: String(r.client_id),
  clientName: String(r.client_name),
  firmId: String(r.firm_id),
  userId: String(r.user_id),
  scopes: Array.isArray(r.scopes) ? (r.scopes as string[]) : (JSON.parse(String(r.scopes)) as string[]),
  createdAt: iso(r.created_at)!,
  expiresAt: iso(r.expires_at)!,
  lastUsedAt: iso(r.last_used_at),
  revokedAt: iso(r.revoked_at),
});

export const grantIsLive = (g: GrantRow) => !g.revokedAt && Date.parse(g.expiresAt) > Date.now();

export async function getGrant(id: string): Promise<GrantRow | null> {
  await ensureOauthTables();
  const db = await getDb();
  const [r] = rowsOf(await db.execute(sql`SELECT * FROM "sec_oauth_grants" WHERE "id" = ${id} LIMIT 1`));
  return r ? toGrant(r) : null;
}

/** The live connection behind an access token, or null. */
export async function grantForAccessToken(token: string): Promise<GrantRow | null> {
  if (!/^stk_oat_[A-Za-z0-9_-]{40,80}$/.test(token)) return null;
  await ensureOauthTables();
  const db = await getDb();
  const [r] = rowsOf(
    await db.execute(sql`SELECT g.* FROM "sec_oauth_tokens" t JOIN "sec_oauth_grants" g ON g."id" = t."grant_id"
      WHERE t."token_hash" = ${sha(token)} AND t."kind" = 'access' AND t."expires_at" > now() LIMIT 1`),
  );
  if (!r) return null;
  const g = toGrant(r);
  if (!grantIsLive(g)) return null;
  if (!g.lastUsedAt || Date.now() - Date.parse(g.lastUsedAt) > 60_000) {
    await db.execute(sql`UPDATE "sec_oauth_grants" SET "last_used_at" = now() WHERE "id" = ${g.id}`).catch(() => undefined);
  }
  return g;
}

/** RFC 7009: revoking either token ends the connection. Unknown tokens are not an error. */
export async function revokeByToken(token: string): Promise<GrantRow | null> {
  await ensureOauthTables();
  const db = await getDb();
  const [r] = rowsOf(await db.execute(sql`SELECT "grant_id" FROM "sec_oauth_tokens" WHERE "token_hash" = ${sha(token)} LIMIT 1`));
  if (!r) return null;
  const g = await getGrant(String(r.grant_id));
  if (g) await revokeGrant(g.id, "revoked_by_client");
  return g;
}

export async function listGrants(firmId: string): Promise<GrantRow[]> {
  await ensureOauthTables();
  const db = await getDb();
  return rowsOf(
    await db.execute(sql`SELECT * FROM "sec_oauth_grants" WHERE "firm_id" = ${firmId}::uuid AND "revoked_at" IS NULL AND "expires_at" > now()
      ORDER BY "created_at" DESC LIMIT 100`),
  ).map(toGrant);
}

/** Ends one connection, only inside the given organisation. */
export async function revokeGrantInFirm(firmId: string, id: string, reason: string): Promise<GrantRow | null> {
  const g = await getGrant(id);
  if (!g || g.firmId !== firmId || !grantIsLive(g)) return null;
  await revokeGrant(id, reason);
  return g;
}

export async function revokeAllGrantsForUser(userId: string, reason: "account_closed" | "password_reset" | "password_changed" = "account_closed"): Promise<void> {
  await ensureOauthTables();
  const db = await getDb();
  const ids = rowsOf(await db.execute(sql`SELECT "id" FROM "sec_oauth_grants" WHERE "user_id" = ${userId}::uuid AND "revoked_at" IS NULL`));
  for (const r of ids) await revokeGrant(String(r.id), reason);
}
