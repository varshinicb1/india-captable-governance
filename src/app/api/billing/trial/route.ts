import { z } from "zod";
import { PAID_PLANS, PRACTICE_MAX_COMPANIES } from "@/lib/billing/catalog";
import { resolveBillingContext } from "@/lib/billing/context";
import { billingRateLimited, errorResponse, json, readJson } from "@/lib/billing/http";
import { startTrial } from "@/lib/billing/service";

export const dynamic = "force-dynamic";

const Body = z.object({
  planCode: z.enum(PAID_PLANS),
  companies: z.number().int().min(1).max(PRACTICE_MAX_COMPANIES).optional(),
});

export async function POST(req: Request) {
  const c = await resolveBillingContext(req, "billing:manage");
  if (!c.ok) return c.response;
  const limited = billingRateLimited(c.actor.orgId);
  if (limited) return limited;
  try {
    const body = await readJson(req, Body);
    await startTrial(c.actor, body.planCode, body.companies);
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err, "billing.trial");
  }
}
