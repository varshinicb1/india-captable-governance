import { NextResponse } from "next/server";
import { findPendingInvitation, maskEmail, roleLabel } from "@/lib/access/invitations";
import { serverError } from "@/lib/access/http";

/** Public preview of an invitation (who invited you, to what, as which role). The email is masked. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const found = await findPendingInvitation(token);
    if (!found) return NextResponse.json({ error: "This invitation link is invalid or has expired." }, { status: 404 });
    return NextResponse.json(
      {
        organisation: found.f.name,
        company: found.s?.name ?? null,
        role: found.i.role,
        roleLabel: roleLabel(found.i.role),
        email: maskEmail(found.i.email),
        expiresAt: found.i.expiresAt,
      },
      { headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } },
    );
  } catch (err) {
    return serverError(err, "Invitation preview");
  }
}
