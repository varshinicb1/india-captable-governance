import type { Metadata } from "next";
import Link from "next/link";
import { requirePageOrgSession } from "@/lib/access/server";
import { PartnerDashboard } from "@/components/partners/partner-dashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Partner programme", robots: { index: false } };

export default async function PartnerDashboardPage() {
  const ctx = await requirePageOrgSession("/partners/dashboard");
  const orgs = ctx.memberships.orgs
    .filter((o) => o.firmKind === "practice" && (o.role === "owner" || o.role === "admin"))
    .map((o) => ({ id: o.firmId, name: o.firmName }));
  return (
    <div className="page max-w-3xl space-y-8">
      <div className="space-y-2">
        <h1 className="page-title text-fg">Partner programme</h1>
        <p className="text-sm text-fg-secondary">
          Refer clients to Stakethread and earn a share of what they pay, with every rupee shown here.{" "}
          <Link href="/partners" className="text-accent hover:underline">
            How it works
          </Link>
        </p>
      </div>
      {orgs.length === 0 ? (
        <p className="text-[14px] text-fg-secondary">
          The partner programme is for CA, CS and law firms. Owners and admins of a firm workspace can join it here.
        </p>
      ) : (
        <PartnerDashboard orgs={orgs} />
      )}
    </div>
  );
}
