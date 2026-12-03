import { getComplianceSnapshot } from "@/lib/queries";
import { requirePageDataScope } from "@/lib/access/server";
import { ComplianceCenter } from "@/components/compliance-center";

export const dynamic = "force-dynamic";

export default async function CompliancePage() {
  const { scope } = await requirePageDataScope("/compliance", "compliance:read");
  const snapshot = await getComplianceSnapshot(scope);
  return <ComplianceCenter initial={snapshot} />;
}
