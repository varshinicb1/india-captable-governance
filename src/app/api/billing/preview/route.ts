import { z } from "zod";
import { PAID_PLANS, PRACTICE_MAX_COMPANIES } from "@/lib/billing/catalog";
import { resolveBillingContext } from "@/lib/billing/context";
import { errorResponse, json, readJson } from "@/lib/billing/http";
import { previewChange } from "@/lib/billing/service";

export const dynamic = "force-dynamic";

const Body = z.object({
  planCode: z.enum(PAID_PLANS),
  companies: z.number().int().min(1).max(PRACTICE_MAX_COMPANIES).optional(),
});

export async function POST(req: Request) {
  const c = await resolveBillingContext(req, "billing:read");
  if (!c.ok) return c.response;
  try {
    const body = await readJson(req, Body);
    return json({ ok: true, preview: await previewChange(c.actor.orgId, body.planCode, body.companies) });
  } catch (err) {
    return errorResponse(err, "billing.preview");
  }
}
