import { applyMemberAccess, getMemberAccess } from "@/lib/access/member-access";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { ensureUserHasWorkspace, pickActiveFirmId } from "@/lib/access/accounts";
import { publicUser, serverError } from "@/lib/access/http";

import { listBooksAccess } from "@/lib/books/access";
import { isEmailConfigured } from "@/lib/email/mailer";
import { getActiveSessionFromRequest } from "@/lib/security/auth";
import { isDemoSignInEnabled, isGoogleOAuthConfigured } from "@/lib/security/google-oauth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const flags = {
      googleOAuthConfigured: isGoogleOAuthConfigured(),
      demoSignInEnabled: isDemoSignInEnabled(),
      emailConfigured: isEmailConfigured(),
    };
    // Per-user answer: never stored by the browser or any shared cache, and keyed on the cookie if anything tries.
    const noStore = { headers: { "cache-control": "private, no-store", vary: "cookie" } };
    const session = await getActiveSessionFromRequest(req);
    if (!session) return NextResponse.json({ authenticated: false, user: null, ...flags }, noStore);

    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, session.userId)).limit(1);
    if (!user) return NextResponse.json({ authenticated: false, user: null, ...flags }, noStore);

    const memberships = await ensureUserHasWorkspace(user);
    const activeFirmId = pickActiveFirmId(user, memberships);
    const activeOrg = memberships.orgs.find((o) => o.firmId === activeFirmId) ?? null;
    const activeFirmName =
      activeOrg?.firmName ?? memberships.companies.find((c) => c.firmId === activeFirmId)?.startupName ?? "";

    return NextResponse.json(
      {
        authenticated: true,
        ...flags,
        user: { ...publicUser(user), firmName: activeFirmName, mfaVerified: session.mfaVerified },
        session: { id: session.sid, expiresAt: new Date(session.exp * 1000).toISOString() },
        activeOrganisation: activeOrg
          ? {
              id: activeOrg.firmId,
              name: activeOrg.firmName,
              kind: activeOrg.firmKind,
              role: activeOrg.role,
              permissions: [...applyMemberAccess(activeOrg.role, activeOrg.role === "owner" ? null : await getMemberAccess(activeOrg.firmId, user.id))],
            }
          : null,
        organisations: memberships.orgs.map((o) => ({ id: o.firmId, name: o.firmName, kind: o.firmKind, role: o.role })),
        companies: memberships.companies.map((c) => ({
          id: c.startupId,
          slug: c.startupSlug,
          name: c.startupName,
          organisationId: c.firmId,
          role: c.role,
        })),
        // Companies whose books this person may open. A problem with books must never break the session check.
        books: (await listBooksAccess(user.id).catch(() => [])).map((b) => b.slug),
      },
      noStore,
    );
  } catch (err) {
    return serverError(err, "Session check");
  }
}
