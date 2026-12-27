import { notFound } from "next/navigation";
import { enforcePageFirmPolicy, requirePageSession } from "@/lib/access/server";
import { getInvestorLink } from "./access";

/** Investor pages: signed in, and an investor in this company (otherwise a 404, so other companies don't leak). */
export async function requirePageInvestor(slug: string, path: string) {
  const ctx = await requirePageSession(path);
  const link = await getInvestorLink(ctx.user.id, slug);
  if (!link) notFound();
  await enforcePageFirmPolicy(link.startup.firmId, ctx.user);
  return { ctx, link };
}
