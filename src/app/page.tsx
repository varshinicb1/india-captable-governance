import { getFirmOverview } from "@/lib/queries";
import { FirmDashboard } from "@/components/firm-dashboard";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { firm, clients } = await getFirmOverview();
  return <FirmDashboard firm={firm} clients={clients} />;
}
