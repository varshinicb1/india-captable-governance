import { NextResponse } from "next/server";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { readRequestBody } from "@/lib/request-body";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { BillingNotConfiguredError, RazorpayError } from "./razorpay";
import { BillingError } from "./service";

export const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
} as const;

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** Per-organisation limit on billing changes, on top of the global per-IP limit. */
export function billingRateLimited(orgId: string) {
  const rl = checkRateLimit(`billing:${orgId}`, { limit: 20, windowMs: 60_000 });
  return rl.allowed ? null : json({ error: "Too many billing changes in a minute. Please wait and try again.", code: "rate_limited" }, 429);
}

export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const read = await readRequestBody(req);
  if ("error" in read) throw new BillingError(read.error, 400, "invalid_body");
  const parsed = schema.safeParse(read.body);
  if (!parsed.success) throw new BillingError("Some fields are missing or invalid.", 400, "invalid_body");
  return parsed.data;
}

/** Maps errors to safe responses. Gateway details are logged, never sent to the browser. */
export function errorResponse(err: unknown, where: string) {
  if (err instanceof BillingError) return json({ error: err.message, code: err.code }, err.status);
  if (err instanceof BillingNotConfiguredError) return json({ error: err.message, code: "payments_not_configured" }, 503);
  if (err instanceof RazorpayError) {
    logger.error("Razorpay request failed", { where, status: err.status, code: err.code, description: err.message, field: err.field });
    return json({ error: "The payment provider couldn't complete this request. Please try again in a minute.", code: "gateway_error" }, 502);
  }
  logger.error("Billing request failed", { where, error: err instanceof Error ? err.message : String(err) });
  return json({ error: "Something went wrong on our side. Please try again.", code: "internal" }, 500);
}
