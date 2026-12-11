import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/access/guard";
import { parseJson, serverError } from "@/lib/access/http";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { getPartner, joinProgramme, partnerSummary, PartnerError } from "@/lib/partners/store";

export const dynamic = "force-dynamic";

/**
 * Partner programme for the signed-in firm (owners and admins):
 *   GET  /api/partners?org=   status, link and earnings
 *   POST /api/partners        { org } join (accepting the current terms)
 */
const noStore = { "cache-control": "no-store" };

function orgOf(req: Request) {
  const org = new URL(req.url).searchParams.get("org");
  return org && z.string().uuid().safeParse(org).success ? org : null;
}

export async function GET(req: Request) {
  try {
    const org = orgOf(req);
    const g = await requirePermission(req, "org:update", org ? { firmId: org } : {}, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const partner = await getPartner(g.ctx.firmId!);
    return NextResponse.json({ partner, summary: partner ? await partnerSummary(partner.firmId) : null }, { headers: noStore });
  } catch (err) {
    return serverError(err, "Partner status");
  }
}

const joinBody = z.object({ org: z.string().uuid(), acceptTerms: z.literal(true, { error: "Accept the partner terms to join." }) });

export async function POST(req: Request) {
  try {
    const parsed = await parseJson(req, joinBody);
    if (!parsed.ok) return parsed.response;
    // Joining is free and must work on read-only plans too.
    const g = await requirePermission(req, "org:update", { firmId: parsed.data.org }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    try {
      const partner = await joinProgramme({ firmId: parsed.data.org, userId: g.ctx.userId, contactEmail: g.ctx.email });
      await appendAuditEntry({
        actor: g.ctx.actor,
        action: "partner.joined",
        resourceType: "firm",
        resourceId: parsed.data.org,
        summary: `Joined the Stakethread partner programme (terms ${partner.termsVersion})`,
        metadata: { code: partner.code, termsVersion: partner.termsVersion },
        silentRealtime: true,
      });
      return NextResponse.json({ partner, summary: await partnerSummary(partner.firmId) }, { status: 201, headers: noStore });
    } catch (e) {
      if (e instanceof PartnerError) return NextResponse.json({ error: e.message }, { status: 400 });
      throw e;
    }
  } catch (err) {
    return serverError(err, "Partner join");
  }
}
