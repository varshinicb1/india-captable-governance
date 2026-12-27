import type { Metadata } from "next";
import { requirePageSession } from "@/lib/access/server";
import { booksBack } from "@/lib/books/two-step";
import { publicUser } from "@/lib/access/http";
import { AccountSettings } from "@/components/account/account-settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Account & security" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ welcome?: string; policy?: string; back?: string }> }) {
  const ctx = await requirePageSession("/account");
  const { welcome, policy, back } = await searchParams;
  const u = publicUser(ctx.user);
  return (
    <AccountSettings
      booksHref={booksBack(back)}
      welcome={welcome === "1"}
      policyBlock={policy === "mfa_required" || policy === "ip_not_allowed" ? policy : null}
      initialUser={{ ...u, createdAt: u.createdAt.toISOString() }}
      organisations={ctx.memberships.orgs.map((o) => ({ id: o.firmId, name: o.firmName, kind: o.firmKind, role: o.role }))}
    />
  );
}
