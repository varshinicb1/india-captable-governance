import { NextResponse } from "next/server";
import { getActiveSessionFromRequest } from "@/lib/security/auth";

/**
 * Permission check for the file vault.
 *
 * This is a thin adapter with the same shape as the shared access guard
 * (`requirePermission(req, perm, scope)` in src/lib/access/guard.ts) being built for
 * organisation and company roles. When that guard is available, this module should
 * simply re-export it; callers do not need to change.
 *
 * Until then it requires a valid, unrevoked session and applies a conservative role
 * mapping: read-only roles can list and download, only editing roles can upload or
 * share, and only administrators can delete or place legal holds.
 */
export type DocumentPermission = "documents:read" | "documents:write" | "documents:delete";

export interface AccessScope {
  firmId?: string;
  startupId?: string;
  startupSlug?: string;
}

export interface AccessContext {
  userId: string;
  email: string;
  name: string;
  /** Human-readable actor for the audit log. */
  actor: string;
}

export type AccessResult = { ok: true; ctx: AccessContext } | { ok: false; response: NextResponse };

const WRITE_ROLES = new Set(["owner", "admin", "professional", "company_admin", "founder", "ca_cs", "cs", "ca"]);
const DELETE_ROLES = new Set(["owner", "admin", "company_admin", "ca_cs"]);
const READ_ROLES = new Set([...WRITE_ROLES, "investor", "auditor", "viewer"]);

export function roleAllows(role: string, perm: DocumentPermission): boolean {
  if (perm === "documents:read") return READ_ROLES.has(role);
  if (perm === "documents:write") return WRITE_ROLES.has(role);
  return DELETE_ROLES.has(role);
}

const NO_STORE = { "Cache-Control": "no-store" };

export async function requirePermission(req: Request, perm: DocumentPermission, scope?: AccessScope): Promise<AccessResult> {
  void scope;
  const session = await getActiveSessionFromRequest(req);
  if (!session) {
    return { ok: false, response: NextResponse.json({ error: "Sign in to continue." }, { status: 401, headers: NO_STORE }) };
  }
  if (!roleAllows(session.role, perm)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Your role does not allow this action." }, { status: 403, headers: NO_STORE }),
    };
  }
  return {
    ok: true,
    ctx: { userId: session.userId, email: session.email, name: session.name, actor: `${session.name} <${session.email}>` },
  };
}
