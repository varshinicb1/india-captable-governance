import { readJson } from "@/lib/access/http";
import { requirePermission } from "@/lib/access/guard";
import { recordAudit } from "@/lib/audit/trail";
import { billingRateLimited, errorResponse, json } from "@/lib/billing/http";
import { getRazorpayCredentials } from "@/lib/billing/razorpay";
import { agreementCompanyId } from "@/lib/esign/agreements";
import { SIGNING_GST_BPS, SIGNING_PRICES, TOPUP_MAX_PAISE, TOPUP_MIN_PAISE, TOPUP_PRESETS_PAISE } from "@/lib/esign/wallet/prices";
import { confirmTopup, getBalance, listLedger, startTopup, WalletError } from "@/lib/esign/wallet/wallet";

/**
 * The company's prepaid signing balance (Aadhaar eSign, DSC and e-stamp through Leegality).
 *  GET    balance, prices and the ledger of top-ups, charges and refunds
 *  POST   { action: "topup", rupees }                         → a Razorpay order to pay in Checkout
 *         { action: "confirm", orderId, paymentId, signature } → credits the balance (the webhook does too)
 * Scoped to the company in the URL: the balance, orders and ledger are all keyed by its id.
 */

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

export async function GET(req: Request, { params }: Params) {
  try {
    const { slug } = await params;
    const g = await requirePermission(req, "documents:read", { startupSlug: slug }, { skipPlanCheck: true });
    if (!g.ok) return g.response;
    const companyId = agreementCompanyId(g.ctx.startup!.id);
    const [balancePaise, ledger] = await Promise.all([getBalance(companyId), listLedger(companyId)]);
    return json({
      balancePaise,
      ledger,
      prices: SIGNING_PRICES,
      gstBps: SIGNING_GST_BPS,
      topup: { available: Boolean(getRazorpayCredentials()), presets: TOPUP_PRESETS_PAISE, minPaise: TOPUP_MIN_PAISE, maxPaise: TOPUP_MAX_PAISE },
      canTopUp: g.ctx.permissions.has("documents:write"),
    });
  } catch (err) {
    return errorResponse(err, "signing-balance:get");
  }
}

export async function POST(req: Request, { params }: Params) {
  try {
    const { slug } = await params;
    const g = await requirePermission(req, "documents:write", { startupSlug: slug }, { requireVerifiedEmail: true });
    if (!g.ok) return g.response;
    const startup = g.ctx.startup!;
    const limited = billingRateLimited(startup.firmId);
    if (limited) return limited;
    const companyId = agreementCompanyId(startup.id);
    const read = await readJson(req, { optional: true });
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;

    if (body.action === "topup") {
      const rupees = Number(body.rupees);
      if (!Number.isInteger(rupees)) return json({ error: "Enter a whole number of rupees." }, 400);
      const session = await startTopup(
        { companyId, orgId: startup.firmId, name: startup.name, state: startup.state },
        rupees * 100,
        { userId: g.ctx.userId, email: g.ctx.email, name: g.ctx.name },
      );
      await recordAudit(req, g.ctx, {
        action: "signing_balance.topup_started",
        category: "settings",
        resourceType: "signing_balance",
        resourceId: session.orderId,
        summary: `Started adding ₹${rupees.toLocaleString("en-IN")} to the signing balance`,
        metadata: { orderId: session.orderId, creditPaise: session.creditPaise, totalPaise: session.totalPaise },
      });
      return json(session);
    }

    if (body.action === "confirm") {
      const orderId = typeof body.orderId === "string" ? body.orderId : "";
      const paymentId = typeof body.paymentId === "string" ? body.paymentId : "";
      const signature = typeof body.signature === "string" ? body.signature : "";
      if (!/^order_[A-Za-z0-9]{6,40}$/.test(orderId) || !/^pay_[A-Za-z0-9]{6,40}$/.test(paymentId) || !/^[0-9a-f]{64}$/i.test(signature)) {
        return json({ error: "Some payment details are missing." }, 400);
      }
      const balancePaise = await confirmTopup(companyId, { orderId, paymentId, signature });
      await recordAudit(req, g.ctx, {
        action: "signing_balance.topup_paid",
        category: "settings",
        resourceType: "signing_balance",
        resourceId: orderId,
        summary: "Added money to the signing balance",
        metadata: { orderId, paymentId },
      });
      return json({ ok: true, balancePaise });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (err) {
    if (err instanceof WalletError) return json({ error: err.message, code: err.code }, err.status);
    return errorResponse(err, "signing-balance:post");
  }
}
