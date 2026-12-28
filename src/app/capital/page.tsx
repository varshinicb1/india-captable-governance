import { redirect } from "next/navigation";
import { requirePageDataScope } from "@/lib/access/server";
import { listStartups } from "@/lib/queries";

export const dynamic = "force-dynamic";

/** /capital opens the first company the person can see. */
export default async function CapitalIndex() {
  const { scope } = await requirePageDataScope("/capital");
  const first = (await listStartups([...scope.startupIds]))[0];
  redirect(first ? `/capital/${first.slug}` : "/onboarding");
}
