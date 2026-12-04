import { z } from "zod";
import { parseJson } from "@/lib/access/http";
import { listPortalFiles } from "@/lib/client-portal/files";
import { clearPortalCookie, endPortalSession, getPortalSession, portalCookie, requestCode, verifyCode } from "@/lib/client-portal/auth";
import { json, portalErrorResponse, portalPlan } from "@/lib/client-portal/http";
import { CLIENT_KIND_LABELS, detectContactKind } from "@/lib/client-portal/rules";
import { smsProvider } from "@/lib/client-portal/sms";
import { resolvePortalAddress } from "@/lib/client-portal/store";
import { isGoogleOAuthConfigured } from "@/lib/security/google-oauth";
import { consumeRateLimit } from "@/lib/security/throttle";
import { clientIpFromRequest } from "@/lib/security/auth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ firm: string; client: string }> };

/**
 * A client's private portal at /<firm>/<client>. Signed out, it says only how to sign in (never the client's
 * name, and the same for addresses that don't exist). Signed in, with a portal session for THIS client, it
 * lists the client's documents. A session for another client is treated as signed out.
 */
export async function GET(req: Request, ctx: Ctx) {
  try {
    const { firm, client } = await ctx.params;
    const signIn = { email: true, sms: Boolean(smsProvider()), google: isGoogleOAuthConfigured() };
    const [address, session] = await Promise.all([resolvePortalAddress(firm, client), getPortalSession(req)]);
    if (!address || !session || session.client.id !== address.client.id) {
      return json({ signedIn: false, signIn }, 401);
    }
    const [files, plan] = await Promise.all([listPortalFiles(address.client.id), portalPlan(address.client.firmId)]);
    return json({
      signedIn: true,
      firm: { name: address.firmName },
      client: { name: address.client.name, kind: CLIENT_KIND_LABELS[address.client.kind] },
      files,
      canUpload: plan.enabled,
    });
  } catch (err) {
    return portalErrorResponse(err, "Client portal");
  }
}

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("code"), identifier: z.string().min(3).max(254) }),
  z.object({ action: z.literal("verify"), identifier: z.string().min(3).max(254), code: z.string().min(4).max(10) }),
  z.object({ action: z.literal("logout") }),
]);

export async function POST(req: Request, ctx: Ctx) {
  try {
    const parsed = await parseJson(req, Body);
    if (!parsed.ok) return parsed.response;
    const b = parsed.data;
    if (b.action === "logout") {
      await endPortalSession(req);
      return json({ ok: true }, 200, { "set-cookie": clearPortalCookie() });
    }
    const { firm, client } = await ctx.params;
    const address = await resolvePortalAddress(firm, client);
    if (!address) {
      // Same answers as for a real portal, so addresses can't be probed. Still rate limited by IP.
      const rl = await consumeRateLimit(`cp:ip:${clientIpFromRequest(req)}`, 30, 3_600_000);
      if (!rl.allowed) return json({ error: "Too many tries. Wait a while and try again." }, 429, { "retry-after": String(rl.retryAfterSec) });
      const kind = detectContactKind(b.identifier);
      if (!kind) return json({ error: "Enter your email address or 10-digit mobile number." }, 400);
      if (b.action === "code") {
        if (kind === "phone" && !smsProvider()) return json({ error: "Codes by text message aren't switched on yet. Use your email address or Google." }, 503);
        return json({ ok: true, kind, sentTo: kind === "email" ? b.identifier.trim().toLowerCase().replace(/^(.).*(@.*)$/, "$1***$2") : `••••• •${b.identifier.replace(/\D/g, "").slice(-4)}` });
      }
      return json({ error: "That code didn't work. Check it, or ask for a new one." }, 401);
    }
    if (b.action === "code") {
      const r = await requestCode(address, b.identifier, req);
      if (!r.ok) return json({ error: r.error }, r.status, r.status === 429 ? { "retry-after": String((r as { retryAfterSec: number }).retryAfterSec) } : {});
      return json({ ok: true, kind: r.kind, sentTo: r.sentTo });
    }
    const v = await verifyCode(address, b.identifier, b.code, req);
    if (!v.ok) return json({ error: v.error }, v.status);
    return json({ ok: true }, 200, { "set-cookie": portalCookie(v.token) });
  } catch (err) {
    return portalErrorResponse(err, "Client portal sign-in");
  }
}
