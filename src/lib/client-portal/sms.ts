import crypto from "node:crypto";

/**
 * Text-message codes for portal sign-in. Off until one provider is configured:
 *
 *  - Twilio Verify (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID): Twilio makes, sends
 *    and checks the code. About $0.05 per successful sign-in plus the SMS fee (India about $0.08 a message).
 *  - MSG91 (MSG91_AUTH_KEY, MSG91_TEMPLATE_ID): cheaper in India (about ₹0.15-0.25 a message), but the sender
 *    must first finish TRAI DLT registration and get the OTP template approved; the template must carry
 *    the variable ##OTP##. We make the code and check it ourselves.
 *
 * Both are plain fetch calls, no SDK, to keep the Worker small.
 */
export interface SmsProvider {
  name: "twilio-verify" | "msg91";
  /** Sends a code. Returns the code when we made it (checked locally), or {} when the provider holds it. */
  send(phoneE164: string): Promise<{ code?: string }>;
  check?(phoneE164: string, code: string): Promise<boolean>;
}

function twilio(): SmsProvider | null {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const service = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
  if (!sid || !token || !service) return null;
  const auth = `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`;
  const base = `https://verify.twilio.com/v2/Services/${encodeURIComponent(service)}`;
  const post = (path: string, body: Record<string, string>) =>
    fetch(`${base}${path}`, {
      method: "POST",
      headers: { authorization: auth, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(10_000),
    });
  return {
    name: "twilio-verify",
    async send(to) {
      const res = await post("/Verifications", { To: to, Channel: "sms" });
      if (!res.ok) throw new Error(`Twilio Verify send failed (HTTP ${res.status})`);
      return {};
    },
    async check(to, code) {
      const res = await post("/VerificationCheck", { To: to, Code: code });
      if (!res.ok) return false;
      const j = (await res.json()) as { status?: string };
      return j.status === "approved";
    },
  };
}

function msg91(): SmsProvider | null {
  const key = process.env.MSG91_AUTH_KEY?.trim();
  const template = process.env.MSG91_TEMPLATE_ID?.trim();
  if (!key || !template) return null;
  return {
    name: "msg91",
    async send(to) {
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
      const url = new URL("https://control.msg91.com/api/v5/otp");
      url.searchParams.set("template_id", template);
      url.searchParams.set("mobile", to.replace(/^\+/, ""));
      url.searchParams.set("otp", code);
      url.searchParams.set("otp_expiry", "10");
      const res = await fetch(url, { method: "POST", headers: { authkey: key, "content-type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`MSG91 send failed (HTTP ${res.status})`);
      const j = (await res.json().catch(() => ({}))) as { type?: string };
      if (j.type && j.type !== "success") throw new Error("MSG91 refused the message");
      return { code };
    },
  };
}

/** The configured provider (Twilio first), or null when text-message codes are off. */
export function smsProvider(): SmsProvider | null {
  return (globalThis as { __testSms?: SmsProvider }).__testSms ?? twilio() ?? msg91();
}
