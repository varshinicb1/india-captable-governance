import type { Metadata } from "next";
import Link from "next/link";
import { requirePageSession } from "@/lib/access/server";
import { OrgSecuritySettings } from "@/components/security/org-security-settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Security & API — Stakethread" };

export default async function SecuritySettingsPage() {
  const ctx = await requirePageSession("/settings/security");
  const orgs = ctx.memberships.orgs
    .filter((o) => o.role === "owner" || o.role === "admin")
    .map((o) => ({ id: o.firmId, name: o.firmName, role: o.role }));
  return (
    <div className="page space-y-8 max-w-3xl">
      <div className="space-y-2">
        <h1 className="page-title text-fg">Security &amp; API</h1>
        <p className="text-sm text-fg-secondary">
          Organisation-wide sign-in rules, API keys and webhooks. Your own password, two-step verification and devices are in{" "}
          <Link href="/account" className="text-accent hover:underline">
            Account &amp; security
          </Link>
          .
        </p>
      </div>
      <OrgSecuritySettings orgs={orgs} mfaEnabled={ctx.user.mfaEnabled} />
    </div>
  );
}
