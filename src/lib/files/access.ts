import { NextResponse } from "next/server";
import { requirePermission as requireScoped } from "@/lib/access/guard";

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

/**
 * Checks the session, the role AND that the user belongs to the company's organisation (or holds
 * a company-level role on it). Without the organisation check any signed-in user could list,
 * download or change another organisation's files by guessing a slug or file id (IDOR).
 * Delegates to the shared guard, which answers 404 for companies the user can't see.
 */
export async function requirePermission(req: Request, perm: DocumentPermission, scope?: AccessScope): Promise<AccessResult> {
  if (!scope?.startupId && !scope?.startupSlug && !scope?.firmId) {
    // Every file route is company-scoped; refuse rather than fall back to "any signed-in user".
    return { ok: false, response: NextResponse.json({ error: "Company not found." }, { status: 404, headers: NO_STORE }) };
  }
  const guarded = await requireScoped(
    req,
    perm,
    scope.startupId || scope.startupSlug
      ? { startupId: scope.startupId ?? null, startupSlug: scope.startupSlug ?? null }
      : { firmId: scope.firmId ?? null },
  );
  if (!guarded.ok) {
    const res = guarded.response;
    res.headers.set("Cache-Control", "no-store");
    return { ok: false, response: res };
  }
  const { userId, email, name } = guarded.ctx;
  return { ok: true, ctx: { userId, email, name, actor: `${name} <${email}>` } };
}
