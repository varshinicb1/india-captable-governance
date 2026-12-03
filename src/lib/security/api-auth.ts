import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrgRole } from "@/lib/access/accounts";
import { consumeRateLimit } from "./throttle";
import { evaluatePolicy, getOrgPolicy, policyClientIp } from "./org-policy";
import { findActiveToken, type ApiScope } from "./tokens";

/**
 * Authenticates a public API call: `Authorization: Bearer stk_live_…`.
 * A key belongs to one organisation and only ever sees that organisation's companies. It stops working
 * when it is revoked, when the person who made it is no longer an owner or admin there, or when the
 * organisation is deleted. Organisation IP allowlists apply to keys too.
 */

export interface ApiContext {
  keyId: string;
  firmId: string;
  scopes: Set<string>;
}

const API_HOURLY_LIMIT = 1000;

export function apiError(status: number, error: string, code: string, headers: Record<string, string> = {}) {
  return NextResponse.json({ error, code }, { status, headers: { "cache-control": "no-store", ...headers } });
}

export async function requireApiKey(req: Request, scope: ApiScope): Promise<{ ok: true; ctx: ApiContext } | { ok: false; response: NextResponse }> {
  const header = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  const unauth = { ok: false as const, response: apiError(401, "Send a valid API key as 'Authorization: Bearer <key>'.", "invalid_api_key", { "www-authenticate": "Bearer" }) };
  if (!m) return unauth;
  const key = await findActiveToken("api", m[1]!);
  if (!key || !key.firmId) return unauth;

  const db = await getDb();
  const [firm] = await db.select({ id: schema.firms.id }).from(schema.firms).where(and(eq(schema.firms.id, key.firmId), isNull(schema.firms.deletedAt))).limit(1);
  const role = firm ? await getOrgRole(key.userId, key.firmId) : null;
  if (!firm || (role !== "owner" && role !== "admin")) return unauth;

  const policy = await getOrgPolicy(key.firmId);
  if (policy.ipAllowlist.length > 0 && evaluatePolicy({ requireMfa: false, ipAllowlist: policy.ipAllowlist }, { mfaEnabled: true }, policyClientIp(req))) {
    return { ok: false, response: apiError(403, "This organisation only allows API calls from approved networks.", "org_ip_not_allowed") };
  }
  if (!key.scopes.includes(scope)) {
    return { ok: false, response: apiError(403, `This key doesn't have the '${scope}' permission.`, "insufficient_scope") };
  }
  const rl = await consumeRateLimit(`apikey:${key.id}`, API_HOURLY_LIMIT, 60 * 60_000);
  if (!rl.allowed) return { ok: false, response: apiError(429, "Hourly API limit reached. Try again later.", "rate_limited") };
  return { ok: true, ctx: { keyId: key.id, firmId: key.firmId, scopes: new Set(key.scopes) } };
}

/** A company the key may read, or null (reported as 404 so other organisations' slugs aren't revealed). */
export async function apiStartup(ctx: ApiContext, slug: string) {
  const db = await getDb();
  const [s] = await db
    .select()
    .from(schema.startups)
    .where(and(eq(schema.startups.slug, slug), eq(schema.startups.firmId, ctx.firmId)))
    .limit(1);
  return s ?? null;
}

export const apiJson = (data: unknown) => NextResponse.json(data, { headers: { "cache-control": "no-store" } });
