import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrgRole } from "@/lib/access/accounts";
import { applyMemberAccess, getMemberAccess } from "@/lib/access/member-access";
import type { Permission } from "@/lib/access/rbac";
import { consumeRateLimit } from "./throttle";
import { evaluatePolicy, getOrgPolicy, policyClientIp } from "./org-policy";
import { findActiveToken, type ApiScope } from "./tokens";

/**
 * Authenticates a public API call: `Authorization: Bearer stk_live_…`.
 * A key belongs to one organisation and never does more than the person who made it: their permissions, their
 * chosen companies and the organisation's sign-in rules are worked out again on every call. It stops working
 * when it is revoked, when that person closes their account, has no verified email or is no longer an owner or
 * admin there, or when the organisation is deleted.
 */

export interface ApiContext {
  keyId: string;
  firmId: string;
  /** The person who made the key. */
  userId: string;
  scopes: Set<string>;
  /** Companies the key's maker may open. null = every company in the organisation. */
  allowedStartupIds: Set<string> | null;
}

const SCOPE_PERMISSION: Record<ApiScope, Permission> = {
  "companies:read": "company:read",
  "captable:read": "captable:read",
  "compliance:read": "compliance:read",
};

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
  const [maker] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, key.userId)).limit(1);
  if (!maker || maker.deletedAt || !maker.emailVerifiedAt) return unauth;
  const role = firm ? await getOrgRole(key.userId, key.firmId) : null;
  if (!firm || (role !== "owner" && role !== "admin")) return unauth;

  const policy = await getOrgPolicy(key.firmId);
  const violation = evaluatePolicy(policy, maker, policyClientIp(req));
  if (violation === "mfa_required") {
    return { ok: false, response: apiError(403, "This organisation requires two-step verification. The person who made this key needs to turn it on.", "org_requires_mfa") };
  }
  if (violation === "ip_not_allowed") {
    return { ok: false, response: apiError(403, "This organisation only allows API calls from approved networks.", "org_ip_not_allowed") };
  }
  if (!key.scopes.includes(scope)) {
    return { ok: false, response: apiError(403, `This key doesn't have the '${scope}' permission.`, "insufficient_scope") };
  }
  const access = role === "owner" ? null : await getMemberAccess(key.firmId, key.userId);
  if (!applyMemberAccess(role, access).has(SCOPE_PERMISSION[scope])) {
    return { ok: false, response: apiError(403, "The person who made this key doesn't have this access.", "forbidden") };
  }
  const rl = await consumeRateLimit(`apikey:${key.id}`, API_HOURLY_LIMIT, 60 * 60_000);
  if (!rl.allowed) return { ok: false, response: apiError(429, "Hourly API limit reached. Try again later.", "rate_limited") };
  return { ok: true, ctx: { keyId: key.id, firmId: key.firmId, userId: key.userId, scopes: new Set(key.scopes), allowedStartupIds: access?.companyIds ? new Set(access.companyIds) : null } };
}

export const apiJson = (data: unknown) => NextResponse.json(data, { headers: { "cache-control": "no-store" } });
