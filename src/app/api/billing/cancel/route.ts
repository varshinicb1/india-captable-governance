import { z } from "zod";
import { resolveBillingContext } from "@/lib/billing/context";
import { billingRateLimited, errorResponse, json, readJson } from "@/lib/billing/http";
import { cancelPlan, cancelScheduledChange } from "@/lib/billing/service";

export const dynamic = "force-dynamic";

const Body = z.object({ target: z.enum(["plan", "scheduled"]) });

export async function POST(req: Request) {
  const c = await resolveBillingContext(req, "billing:manage");
  if (!c.ok) return c.response;
  const limited = billingRateLimited(c.actor.orgId);
  if (limited) return limited;
  try {
    const body = await readJson(req, Body);
    if (body.target === "scheduled") await cancelScheduledChange(c.actor);
    else await cancelPlan(c.actor);
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err, "billing.cancel");
  }
}
