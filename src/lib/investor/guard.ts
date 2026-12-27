import { NextResponse } from "next/server";
import { requireSession } from "@/lib/access/guard";
import { enforceOrgPolicy } from "@/lib/security/org-policy";
import { getInvestorLink, type InvestorLink } from "./access";

export const noStore = { "cache-control": "no-store" };

/** Any signed-in user (their investor list may be empty). */
export const requireInvestorSession = requireSession;

/**
 * The links whose company's organisation accepts this sign-in (two-step, networks). `block` is the refusal to
 * return when the person has links and none of them can be opened.
 */
export async function openInvestorLinks(req: Request, user: { mfaEnabled: boolean }, links: InvestorLink[]) {
  const blocks = new Map<string, NextResponse | null>();
  for (const { startup } of links) {
    if (!blocks.has(startup.firmId)) blocks.set(startup.firmId, await enforceOrgPolicy(startup.firmId, user, req));
  }
  const open = links.filter((l) => !blocks.get(l.startup.firmId));
  return { links: open, block: open.length === 0 && links.length > 0 ? blocks.get(links[0]!.startup.firmId)! : null };
}

/** Signed-in user and their investor link to this company. A company they don't hold in is a 404. */
export async function requireInvestor(req: Request, slug: string) {
  const s = await requireSession(req);
  if (!s.ok) return s;
  const link = await getInvestorLink(s.ctx.user.id, slug);
  if (!link) return { ok: false as const, response: NextResponse.json({ error: "Company not found." }, { status: 404, headers: noStore }) };
  const block = await enforceOrgPolicy(link.startup.firmId, s.ctx.user, req);
  if (block) return { ok: false as const, response: block };
  return { ok: true as const, ctx: { ...s.ctx, link } };
}
