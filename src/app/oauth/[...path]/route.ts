import { NextResponse } from "next/server";
import { requireSession } from "@/lib/access/guard";
import { getOrgRole } from "@/lib/access/accounts";
import { serverError } from "@/lib/access/http";
import { agentBase, CORS, mcpResource, preflight } from "@/lib/agent/http";
import {
  AGENT_SCOPES,
  exchangeCode,
  getClient,
  issueCode,
  OauthError,
  parseScopes,
  redirectMatches,
  refreshTokens,
  registerClient,
  revokeByToken,
  verifyConsentToken,
  type AgentScope,
} from "@/lib/agent/oauth";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { getOrgPolicy, policyClientIp } from "@/lib/security/org-policy";
import { consumeRateLimit } from "@/lib/security/throttle";

export const dynamic = "force-dynamic";

/**
 * OAuth endpoints for the AI connector (one file keeps the Worker small):
 *   POST /oauth/register   Dynamic Client Registration (RFC 7591), public clients only
 *   POST /oauth/token      authorization_code (+PKCE) and refresh_token grants
 *   POST /oauth/revoke     token revocation (RFC 7009)
 *   POST /oauth/approve    the consent form on /oauth/authorize (same-origin, signed-in user)
 */
type Ctx = { params: Promise<{ path: string[] }> };

const oauthError = (error: string, description: string, status = 400) =>
  NextResponse.json({ error, error_description: description }, { status, headers: { ...CORS, "cache-control": "no-store", pragma: "no-cache" } });

async function readParams(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? "";
  const text = await req.text();
  if (text.length > 16_000) return {};
  if (type.includes("application/json")) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(obj).filter(([, v]) => typeof v === "string")) as Record<string, string>;
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(text));
}

const ip = (req: Request) => policyClientIp(req) ?? "unknown";

export async function POST(req: Request, { params }: Ctx) {
  const [action, extra] = (await params).path ?? [];
  if (extra !== undefined) return oauthError("invalid_request", "Unknown endpoint.", 404);
  try {
    if (action === "register") return await register(req);
    if (action === "token") return await token(req);
    if (action === "revoke") return await revoke(req);
    if (action === "approve") return await approve(req);
    return oauthError("invalid_request", "Unknown endpoint.", 404);
  } catch (err) {
    if (err instanceof OauthError) return oauthError(err.code, err.message, err.status);
    const res = serverError(err, `OAuth ${action}`);
    for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
    return res;
  }
}

export const OPTIONS = preflight;

async function register(req: Request) {
  if (!(await consumeRateLimit(`oauthreg:${ip(req)}`, 20, 60 * 60_000)).allowed) return oauthError("slow_down", "Too many registrations. Try again later.", 429);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return oauthError("invalid_client_metadata", "Send client metadata as JSON.");
  }
  const c = await registerClient(body);
  return NextResponse.json(
    {
      client_id: c.clientId,
      client_id_issued_at: c.issuedAt,
      client_name: c.name,
      redirect_uris: c.redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: AGENT_SCOPES.join(" "),
    },
    { status: 201, headers: { ...CORS, "cache-control": "no-store" } },
  );
}

async function token(req: Request) {
  if (!(await consumeRateLimit(`oauthtok:${ip(req)}`, 120, 60 * 60_000)).allowed) return oauthError("slow_down", "Too many requests. Try again later.", 429);
  const p = await readParams(req);
  const clientId = p.client_id ?? "";
  if (!clientId) return oauthError("invalid_client", "client_id is required.", 401);
  if (p.resource && p.resource !== mcpResource(req)) return oauthError("invalid_target", "Unknown resource.");
  if (p.grant_type === "authorization_code") {
    const { tokens } = await exchangeCode({ code: p.code ?? "", clientId, redirectUri: p.redirect_uri ?? "", codeVerifier: p.code_verifier ?? "", resource: p.resource ?? null });
    return NextResponse.json(tokens, { headers: { ...CORS, "cache-control": "no-store", pragma: "no-cache" } });
  }
  if (p.grant_type === "refresh_token") {
    const { tokens } = await refreshTokens({ refreshToken: p.refresh_token ?? "", clientId });
    return NextResponse.json(tokens, { headers: { ...CORS, "cache-control": "no-store", pragma: "no-cache" } });
  }
  return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}

async function revoke(req: Request) {
  const p = await readParams(req);
  if (p.token) {
    const g = await revokeByToken(p.token);
    if (g) {
      await appendAuditEntry({
        actor: `${g.clientName} (AI connector)`,
        action: "agent.disconnected",
        resourceType: "firm",
        resourceId: g.firmId,
        summary: `${g.clientName} ended its connection`,
        metadata: { grantId: g.id, reason: "revoked_by_client" },
        silentRealtime: true,
      }).catch(() => undefined);
    }
  }
  return new NextResponse(null, { status: 200, headers: CORS });
}

function withParams(uri: string, params: Record<string, string | null | undefined>): string {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

const page = (req: Request, error: string) => NextResponse.redirect(new URL(`/oauth/authorize?error=${encodeURIComponent(error)}`, agentBase(req)), 303);

async function approve(req: Request) {
  // The consent form is ours: refuse anything that isn't a same-origin form post.
  const csrf = verifyCsrfOrigin(req);
  if (!csrf.allowed || (!req.headers.get("origin") && !req.headers.get("referer"))) return page(req, "expired");
  const g = await requireSession(req);
  if (!g.ok) return page(req, "signin");
  const user = g.ctx.user;
  const p = await readParams(req);
  const parts = [user.id, p.client_id ?? "", p.redirect_uri ?? "", p.code_challenge ?? "", p.resource ?? "", p.state ?? "", p.scope ?? ""];
  if (!verifyConsentToken(p.consent ?? "", parts)) return page(req, "expired");
  const client = await getClient(p.client_id ?? "");
  if (!client || !redirectMatches(client.redirectUris, p.redirect_uri ?? "")) return page(req, "client");
  const iss = agentBase(req);

  if (p.decision !== "allow") {
    return NextResponse.redirect(withParams(p.redirect_uri!, { error: "access_denied", error_description: "The person declined.", state: p.state, iss }), 303);
  }
  const firmId = p.org ?? "";
  const role = /^[0-9a-f-]{36}$/i.test(firmId) ? await getOrgRole(user.id, firmId) : null;
  if (role !== "owner" && role !== "admin") return page(req, "role");
  if (!user.mfaEnabled) return page(req, "mfa");
  if ((await getOrgPolicy(firmId)).ipAllowlist.length > 0) return page(req, "ip");

  const asked = parseScopes(p.scope);
  const scopes: AgentScope[] = asked.filter((s) => s !== "drafts:write");
  if (scopes.length === 0) scopes.push("companies:read");
  if (p.allow_drafts === "yes") scopes.push("drafts:write");

  const code = await issueCode({ clientId: client.clientId, userId: user.id, firmId, scopes, redirectUri: p.redirect_uri!, codeChallenge: p.code_challenge!, resource: p.resource || null });
  const membership = g.ctx.memberships.orgs.find((o) => o.firmId === firmId);
  await appendAuditEntry({
    actor: `${user.name} (${role})`,
    action: "agent.connected",
    resourceType: "firm",
    resourceId: firmId,
    summary: `${user.name} connected ${client.name} to ${membership?.firmName ?? "the organisation"} (${scopes.includes("drafts:write") ? "read and draft" : "read only"})`,
    metadata: { clientId: client.clientId, clientName: client.name, clientKind: client.kind, scopes },
    silentRealtime: true,
  });
  return NextResponse.redirect(withParams(p.redirect_uri!, { code, state: p.state, iss }), 303);
}

