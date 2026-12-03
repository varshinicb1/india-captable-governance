import type { Metadata } from "next";
import { requirePageSession } from "@/lib/access/server";
import { publicUser } from "@/lib/access/http";
import { AccountSettings } from "@/components/account/account-settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Account & security — Stakethread" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ welcome?: string; policy?: string }> }) {
  const ctx = await requirePageSession("/account");
  const { welcome, policy } = await searchParams;
  const u = publicUser(ctx.user);
  return (
    <AccountSettings
      welcome={welcome === "1"}
      policyBlock={policy === "mfa_required" || policy === "ip_not_allowed" ? policy : null}
      initialUser={{ ...u, createdAt: u.createdAt.toISOString() }}
      organisations={ctx.memberships.orgs.map((o) => ({ id: o.firmId, name: o.firmName, kind: o.firmKind, role: o.role }))}
    />
  );
}
