import { NextResponse } from "next/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { isIpAllowed } from "./ip-allowlist";
import { ensureSecurityTables, iso, rowsOf } from "./store";

/**
 * Organisation-wide sign-in rules set by an owner or admin:
 *  - requireMfa: every member must have two-step verification on to open the organisation's data.
 *  - ipAllowlist: the organisation's data only opens from these addresses (offices, VPN).
 * Checked in the access guard for every company and organisation request, and for API keys.
 */

export interface OrgPolicy {
  firmId: string;
  requireMfa: boolean;
  ipAllowlist: string[];
  updatedBy: string;
  updatedAt: string | null;
}

const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; policy: OrgPolicy }>();

const empty = (firmId: string): OrgPolicy => ({ firmId, requireMfa: false, ipAllowlist: [], updatedBy: "", updatedAt: null });

export async function getOrgPolicy(firmId: string, fresh = false): Promise<OrgPolicy> {
  const hit = cache.get(firmId);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.policy;
  await ensureSecurityTables();
  const db = await getDb();
  const r = rowsOf(await db.execute(sql`SELECT * FROM "sec_org_policy" WHERE "firm_id" = ${firmId}::uuid LIMIT 1`))[0];
  const policy: OrgPolicy = r
    ? {
        firmId,
        requireMfa: Boolean(r.require_mfa),
        ipAllowlist: Array.isArray(r.ip_allowlist) ? (r.ip_allowlist as string[]) : JSON.parse(String(r.ip_allowlist ?? "[]")),
        updatedBy: String(r.updated_by ?? ""),
        updatedAt: iso(r.updated_at),
      }
    : empty(firmId);
  cache.set(firmId, { at: Date.now(), policy });
  return policy;
}

export async function saveOrgPolicy(firmId: string, p: { requireMfa: boolean; ipAllowlist: string[] }, actor: string): Promise<OrgPolicy> {
  await ensureSecurityTables();
  const db = await getDb();
  await db.execute(sql`
    INSERT INTO "sec_org_policy" ("firm_id", "require_mfa", "ip_allowlist", "updated_by", "updated_at")
    VALUES (${firmId}::uuid, ${p.requireMfa}, ${JSON.stringify(p.ipAllowlist)}::jsonb, ${actor}, now())
    ON CONFLICT ("firm_id") DO UPDATE SET "require_mfa" = EXCLUDED."require_mfa", "ip_allowlist" = EXCLUDED."ip_allowlist",
      "updated_by" = EXCLUDED."updated_by", "updated_at" = now()`);
  cache.delete(firmId);
  return getOrgPolicy(firmId, true);
}

/** Set on policy denials so callers that mask 403s as 404s (ops pages) can pass these through. */
export const POLICY_HEADER = "x-stakethread-policy";

export type PolicyViolation = "mfa_required" | "ip_not_allowed";

/** Pure check, unit-tested: which rule (if any) blocks this user from this address. */
export function evaluatePolicy(policy: Pick<OrgPolicy, "requireMfa" | "ipAllowlist">, user: { mfaEnabled: boolean }, ip: string | null): PolicyViolation | null {
  if (policy.requireMfa && !user.mfaEnabled) return "mfa_required";
  if (policy.ipAllowlist.length > 0 && (!ip || !isIpAllowed(ip, policy.ipAllowlist))) return "ip_not_allowed";
  return null;
}

/** The caller's address as Cloudflare reports it. Never trusts a client-set header when CF's is present. */
export function policyClientIp(req: Request): string | null {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip")?.trim() || null;
}

export function policyDenied(v: PolicyViolation): NextResponse {
  const body =
    v === "mfa_required"
      ? { error: "This organisation requires two-step verification. Turn it on in Account & security, then try again.", code: "org_requires_mfa" }
      : { error: "This organisation only allows access from approved networks. Connect from your office or VPN.", code: "org_ip_not_allowed" };
  return NextResponse.json(body, { status: 403, headers: { "cache-control": "no-store", [POLICY_HEADER]: v } });
}

/**
 * Of these people, the ones the organisation's two-step rule lets in. For alerts, which have no request to check:
 * the network rule can't be told from here, so it isn't applied.
 */
export async function meetingTwoStep(firmId: string, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0 || !(await getOrgPolicy(firmId)).requireMfa) return new Set(userIds);
  const db = await getDb();
  const rows = await db.select({ id: schema.workspaceUsers.id }).from(schema.workspaceUsers).where(and(inArray(schema.workspaceUsers.id, userIds), eq(schema.workspaceUsers.mfaEnabled, true)));
  return new Set(rows.map((r) => r.id));
}

/** Of these organisations, the ones whose two-step rule keeps this person out. */
export async function firmsWantingTwoStep(userId: string, firmIds: Iterable<string>): Promise<Set<string>> {
  const out = new Set<string>();
  for (const firmId of new Set(firmIds)) if (!(await meetingTwoStep(firmId, [userId])).has(userId)) out.add(firmId);
  return out;
}

/** Guard hook: returns a 403 response when the organisation's policy blocks this request. */
export async function enforceOrgPolicy(firmId: string, user: { mfaEnabled: boolean }, req: Request): Promise<NextResponse | null> {
  const policy = await getOrgPolicy(firmId);
  if (!policy.requireMfa && policy.ipAllowlist.length === 0) return null;
  const v = evaluatePolicy(policy, user, policyClientIp(req));
  return v ? policyDenied(v) : null;
}
