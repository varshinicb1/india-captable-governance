import { NextResponse } from "next/server";
import { appBaseUrl } from "@/lib/email/mailer";
import { AGENT_SCOPES, READ_SCOPES } from "./oauth";

/** Shared HTTP bits for /mcp, /oauth/* and the /.well-known metadata. Bearer tokens only, no cookies, so open CORS is safe. */

export const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, accept, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id, last-event-id",
  "access-control-expose-headers": "www-authenticate, mcp-protocol-version",
  "access-control-max-age": "86400",
  "cross-origin-resource-policy": "cross-origin",
};

export const preflight = () => new NextResponse(null, { status: 204, headers: CORS });

export const agentBase = (req: Request) => appBaseUrl(req);
export const mcpResource = (req: Request) => `${agentBase(req)}/mcp`;

export function protectedResourceMetadata(req: Request) {
  const base = agentBase(req);
  return {
    resource: `${base}/mcp`,
    authorization_servers: [base],
    scopes_supported: [...AGENT_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Stakethread",
    resource_documentation: `${base}/llms.txt`,
  };
}

export function authorizationServerMetadata(req: Request) {
  const base = agentBase(req);
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [...AGENT_SCOPES],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${base}/llms.txt`,
  };
}

export function unauthorized(req: Request, error: string, code = "invalid_token", status: 401 | 403 = 401) {
  const meta = `${agentBase(req)}/.well-known/oauth-protected-resource/mcp`;
  const challenge =
    status === 401
      ? `Bearer error="${code}", error_description="${error.replace(/"/g, "'")}", resource_metadata="${meta}", scope="${READ_SCOPES.join(" ")}"`
      : `Bearer error="${code === "insufficient_scope" ? "insufficient_scope" : "invalid_token"}", error_description="${error.replace(/"/g, "'")}", resource_metadata="${meta}"`;
  return NextResponse.json({ error, code }, { status, headers: { ...CORS, "www-authenticate": challenge, "cache-control": "no-store" } });
}

export const metadataJson = (body: unknown) => NextResponse.json(body, { headers: { ...CORS, "cache-control": "public, max-age=3600" } });
