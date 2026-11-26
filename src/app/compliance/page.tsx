import { getComplianceSnapshot } from "@/lib/queries";
import { ComplianceCenter } from "@/components/compliance-center";

export const dynamic = "force-dynamic";

export default async function CompliancePage() {
  const snapshot = await getComplianceSnapshot();
  return <ComplianceCenter initial={snapshot} />;
}
