import { z } from "zod";
import { resolveBillingContext } from "@/lib/billing/context";
import { billingRateLimited, errorResponse, json, readJson } from "@/lib/billing/http";
import { confirmCheckout } from "@/lib/billing/service";

export const dynamic = "force-dynamic";

const Body = z.object({
  razorpay_payment_id: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
  razorpay_subscription_id: z.string().regex(/^sub_[A-Za-z0-9]{6,40}$/),
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/i),
});

/** Verifies the Razorpay Checkout signature and syncs the subscription straight away. */
export async function POST(req: Request) {
  const c = await resolveBillingContext(req, "billing:manage");
  if (!c.ok) return c.response;
  const limited = billingRateLimited(c.actor.orgId);
  if (limited) return limited;
  try {
    const body = await readJson(req, Body);
    await confirmCheckout(c.actor, {
      paymentId: body.razorpay_payment_id,
      subscriptionId: body.razorpay_subscription_id,
      signature: body.razorpay_signature,
    });
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err, "billing.confirm");
  }
}
