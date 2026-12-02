import { z } from "zod";
import { resolveBillingContext } from "@/lib/billing/context";
import { billingRateLimited, errorResponse, json, readJson } from "@/lib/billing/http";
import { saveProfile } from "@/lib/billing/service";

export const dynamic = "force-dynamic";

const Body = z.object({
  legalName: z.string().max(200),
  billingEmail: z.string().max(254),
  gstin: z.string().max(20).nullable().optional(),
  stateCode: z.string().max(2),
  address: z.string().max(500).optional(),
});

export async function POST(req: Request) {
  const c = await resolveBillingContext(req, "billing:manage");
  if (!c.ok) return c.response;
  const limited = billingRateLimited(c.actor.orgId);
  if (limited) return limited;
  try {
    const org = await saveProfile(c.actor, await readJson(req, Body));
    return json({ ok: true, profile: org && { legalName: org.legalName, billingEmail: org.billingEmail, gstin: org.gstin, stateCode: org.stateCode, address: org.address } });
  } catch (err) {
    return errorResponse(err, "billing.profile");
  }
}
