import { NextResponse } from "next/server";
import { requireSession } from "@/lib/access/guard";
import { getInvestorLink } from "./access";

export const noStore = { "cache-control": "no-store" };

/** Any signed-in user (their investor list may be empty). */
export const requireInvestorSession = requireSession;

/** Signed-in user and their investor link to this company. A company they don't hold in is a 404. */
export async function requireInvestor(req: Request, slug: string) {
  const s = await requireSession(req);
  if (!s.ok) return s;
  const link = await getInvestorLink(s.ctx.user.id, slug);
  if (!link) return { ok: false as const, response: NextResponse.json({ error: "Company not found." }, { status: 404, headers: noStore }) };
  return { ok: true as const, ctx: { ...s.ctx, link } };
}
