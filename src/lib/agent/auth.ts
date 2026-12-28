import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrgRole } from "@/lib/access/accounts";
import { applyMemberAccess, getMemberAccess } from "@/lib/access/member-access";
import type { Permission } from "@/lib/access/rbac";
import { evaluatePolicy, getOrgPolicy, policyClientIp } from "@/lib/security/org-policy";
import { consumeRateLimit } from "@/lib/security/throttle";
import { findActiveToken } from "@/lib/security/tokens";
import { grantForAccessToken, type AgentScope } from "./oauth";

/**
 * Who is calling the AI connector. Either a person's OAuth connection (Claude, ChatGPT…) or an organisation
 * API key (scripts, Claude Code). Re-checked on every call: removing someone from the organisation, closing
 * their account, revoking the connection, or an organisation rule (2-step, IP allowlist) cuts access at once.
 */
export interface AgentContext {
  via: "oauth" | "api_key";
  firmId: string;
  firmName: string;
  userId: string;
  userName: string;
  clientName: string;
  credentialId: string;
  scopes: Set<string>;
  permissions: Set<Permission>;
  /** null = every company in the organisation. */
  allowedStartupIds: Set<string> | null;
  /** "Asha Rao via Claude (AI connector)" for audit entries. */
  actor: string;
}

export type AgentAuth = { ok: true; ctx: AgentContext } | { ok: false; status: 401 | 403 | 429; code: string; error: string };

const HOURLY_LIMIT = 1000;
const SCOPE_PERMISSION: Record<AgentScope, Permission> = {
  "companies:read": "company:read",
  "captable:read": "captable:read",
  "compliance:read": "compliance:read",
  "drafts:write": "drafts:write",
};

export function agentMay(ctx: AgentContext, scope: AgentScope): boolean {
  return ctx.scopes.has(scope) && ctx.permissions.has(SCOPE_PERMISSION[scope]);
}

export async function authenticateAgent(req: Request): Promise<AgentAuth> {
  const m = /^Bearer\s+(\S+)$/i.exec((req.headers.get("authorization") ?? "").trim());
  const unauth = { ok: false as const, status: 401 as const, code: "invalid_token", error: "Sign in again: the connection is missing, expired or was ended." };
  if (!m) return unauth;
  const raw = m[1]!;

  let base: { via: "oauth" | "api_key"; firmId: string; userId: string; clientName: string; credentialId: string; scopes: string[] } | null = null;
  if (raw.startsWith("stk_oat_")) {
    const g = await grantForAccessToken(raw);
    if (g) base = { via: "oauth", firmId: g.firmId, userId: g.userId, clientName: g.clientName, credentialId: g.id, scopes: g.scopes };
  } else if (raw.startsWith("stk_live_")) {
    const k = await findActiveToken("api", raw);
    if (k?.firmId) base = { via: "api_key", firmId: k.firmId, userId: k.userId, clientName: `API key "${k.name}"`, credentialId: k.id, scopes: k.scopes };
  }
  if (!base) return unauth;

  const db = await getDb();
  const [firm] = await db.select({ id: schema.firms.id, name: schema.firms.name }).from(schema.firms).where(and(eq(schema.firms.id, base.firmId), isNull(schema.firms.deletedAt))).limit(1);
  const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, base.userId)).limit(1);
  if (!firm || !user || user.deletedAt) return unauth;
  if (base.via === "api_key" && !user.emailVerifiedAt) return unauth;
  const role = await getOrgRole(user.id, firm.id);
  if (role !== "owner" && role !== "admin") return { ok: false, status: 403, code: "not_an_admin", error: "Only organisation owners and admins can use the AI connector." };

  const policy = await getOrgPolicy(firm.id);
  const violation = evaluatePolicy(policy, user, policyClientIp(req));
  // Connections made through OAuth always need two-step verification on the person's account.
  if (violation === "mfa_required" || (base.via === "oauth" && !user.mfaEnabled)) {
    return { ok: false, status: 403, code: "mfa_required", error: "Turn on two-step verification in Account & security, then connect again." };
  }
  if (violation === "ip_not_allowed") {
    return { ok: false, status: 403, code: "org_ip_not_allowed", error: "This organisation only allows access from approved networks, so AI assistants can't connect." };
  }

  const rl = await consumeRateLimit(`agent:${base.credentialId}`, HOURLY_LIMIT, 60 * 60_000);
  if (!rl.allowed) return { ok: false, status: 429, code: "rate_limited", error: "Hourly limit reached. Try again later." };

  const memberAccess = role === "owner" ? null : await getMemberAccess(firm.id, user.id);
  const permissions = applyMemberAccess(role, memberAccess);
  return {
    ok: true,
    ctx: {
      via: base.via,
      firmId: firm.id,
      firmName: firm.name,
      userId: user.id,
      userName: user.name,
      clientName: base.clientName,
      credentialId: base.credentialId,
      scopes: new Set(base.scopes),
      permissions,
      allowedStartupIds: memberAccess?.companyIds ? new Set(memberAccess.companyIds) : null,
      actor: `${user.name} via ${base.clientName} (AI connector)`,
    },
  };
}
