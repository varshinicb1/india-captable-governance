import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePageOpsAccess } from "@/lib/access/server";
import { pickActiveFirmId } from "@/lib/access/accounts";
import { getLetterhead } from "@/lib/ops/store";
import { listOrgMembers } from "@/lib/org/store";
import { listKitDocuments } from "@/lib/onboarding/setup";
import { SetupWizard } from "@/components/onboarding/setup-wizard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up", robots: { index: false } };

/**
 * First-run setup: logo, company (or firm) details, people, then the generated company kit.
 * Only people who can set up the organisation see it; everyone else goes straight to their dashboard.
 */
export default async function OnboardingPage() {
  const { ctx, companyId } = await requirePageOpsAccess(null, "/onboarding");
  if (!ctx.permissions.has("ops:write") || !ctx.permissions.has("company:create") || ctx.allowedStartupIds) redirect("/dashboard");
  const firmId = pickActiveFirmId(ctx.user, ctx.memberships);
  const org = ctx.memberships.orgs.find((o) => o.firmId === firmId);
  const [letterhead, members, kit] = await Promise.all([getLetterhead(companyId), listOrgMembers(companyId), listKitDocuments(companyId)]);
  return (
    <SetupWizard
      kind={org?.firmKind === "company" ? "founder" : "practice"}
      letterhead={letterhead}
      org={members}
      userName={ctx.name}
      userEmail={ctx.email}
      firmName={org?.firmName ?? ""}
      hasKit={kit.length > 0}
    />
  );
}
