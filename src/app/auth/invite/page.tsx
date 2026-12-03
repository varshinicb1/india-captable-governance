import type { Metadata } from "next";
import { findPendingInvitation, maskEmail, roleLabel } from "@/lib/access/invitations";
import { getPageSession } from "@/lib/access/server";
import { InvitePanel } from "@/components/auth/invite-panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invitation — Stakethread", referrer: "no-referrer" };

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = ((await searchParams).token ?? "").slice(0, 200);
  const [found, session] = await Promise.all([findPendingInvitation(token).catch(() => null), getPageSession().catch(() => null)]);
  return (
    <InvitePanel
      token={token}
      signedInAs={session?.user.email ?? null}
      preview={
        found
          ? { organisation: found.f.name, company: found.s?.name ?? null, roleLabel: roleLabel(found.i.role), email: maskEmail(found.i.email) }
          : null
      }
    />
  );
}
