import { getPortalHubData } from "@/lib/queries";
import { PortalHub } from "@/components/portal-hub";

export const dynamic = "force-dynamic";

export default async function PortalPage() {
  const data = await getPortalHubData();
  return <PortalHub initial={data} />;
}
