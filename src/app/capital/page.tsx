import { redirect } from "next/navigation";
import { listAccessibleStartupIds, requirePageSession } from "@/lib/access/server";
import { listStartups } from "@/lib/queries";

export const dynamic = "force-dynamic";

/** /capital opens the first company the person can see. */
export default async function CapitalIndex() {
  const session = await requirePageSession("/capital");
  const visible = await listAccessibleStartupIds(session.user.id);
  const first = (await listStartups()).find((s) => visible.has(s.id));
  redirect(first ? `/capital/${first.slug}` : "/onboarding");
}
