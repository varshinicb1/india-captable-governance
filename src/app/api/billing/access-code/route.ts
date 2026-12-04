import { z } from "zod";
import { getDb } from "@/db";
import { requirePermission } from "@/lib/access/guard";
import { ACCESS_CODE_INVALID_MESSAGE, redeemAccessCode } from "@/lib/billing/access-codes";
import { errorResponse, json, readJson } from "@/lib/billing/http";
import { clientIpFromRequest } from "@/lib/security/auth";
import { appendAuditEntry } from "@/lib/security/audit-chain";
import { consumeRateLimit } from "@/lib/security/throttle";

export const dynamic = "force-dynamic";

const Body = z.object({ code: z.string().trim().min(1).max(64) });

/**
 * Redeems an access code for the signed-in user's organisation. Owners and billing admins only.
 * Email verification isn't required: the code itself is the secret.
 * Limited to 10 attempts an hour per person and per network, counted in the database so the
 * limit holds across Worker isolates.
 */
export async function POST(req: Request) {
  const g = await requirePermission(req, "billing:manage");
  if (!g.ok) return g.response;
  const { firmId, userId, name } = g.ctx;
  if (!firmId) return json({ error: "Open a workspace first.", code: "no_org" }, 400);
  try {
    const [byUser, byIp] = await Promise.all([
      consumeRateLimit(`access-code-user:${userId}`, 10, 60 * 60_000),
      consumeRateLimit(`access-code-ip:${clientIpFromRequest(req)}`, 10, 60 * 60_000),
    ]);
    if (!byUser.allowed || !byIp.allowed) {
      return json({ error: "Too many access code attempts. Try again in an hour.", code: "rate_limited" }, 429);
    }
    const body = await readJson(req, Body);
    const db = await getDb();
    const r = await redeemAccessCode(db, { code: body.code, orgId: firmId, userId });
    await appendAuditEntry({
      actor: name,
      action: r.ok ? "billing.access_code_redeemed" : "billing.access_code_rejected",
      resourceType: "firm",
      resourceId: firmId,
      summary: r.ok ? "Full access unlocked with an access code" : "An access code was entered but wasn't valid",
      metadata: r.ok ? { codeId: r.codeId, plan: r.plan, alreadyRedeemed: r.alreadyRedeemed } : {},
      silentRealtime: true,
    });
    if (!r.ok) return json({ error: ACCESS_CODE_INVALID_MESSAGE, code: "invalid_code" }, 400);
    return json({ ok: true, plan: r.plan, until: r.until?.toISOString() ?? null });
  } catch (err) {
    return errorResponse(err, "billing.access_code");
  }
}
