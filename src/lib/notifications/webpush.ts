/**
 * Web Push with VAPID (RFC 8292), using only WebCrypto, so it runs on Cloudflare Workers with no library.
 *
 * Pushes carry no payload: the service worker wakes up, fetches the newest notifications from
 * /api/notifications with the user's own session, and shows them. That avoids payload encryption
 * (RFC 8291) entirely, and nothing sensitive ever passes through the browser vendor's push service.
 *
 * Keys: VAPID_PUBLIC_KEY (base64url, 65-byte uncompressed P-256 point) and VAPID_PRIVATE_KEY
 * (base64url, 32-byte private scalar). Generate with `npx tsx scripts/vapid-keys.ts`.
 */

const b64url = {
  encode(bytes: Uint8Array): string {
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  decode(s: string): Uint8Array {
    const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
    const bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  },
};

export function vapidPublicKey(): string | null {
  const k = process.env.VAPID_PUBLIC_KEY?.trim();
  return k && process.env.VAPID_PRIVATE_KEY?.trim() ? k : null;
}

export function isPushConfigured(): boolean {
  return vapidPublicKey() !== null;
}

let keyPromise: Promise<CryptoKey> | null = null;
function signingKey(): Promise<CryptoKey> {
  keyPromise ??= (async () => {
    const pub = b64url.decode(process.env.VAPID_PUBLIC_KEY!.trim());
    if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID_PUBLIC_KEY must be an uncompressed P-256 point");
    return crypto.subtle.importKey(
      "jwk",
      {
        kty: "EC",
        crv: "P-256",
        x: b64url.encode(pub.slice(1, 33)),
        y: b64url.encode(pub.slice(33, 65)),
        d: process.env.VAPID_PRIVATE_KEY!.trim(),
        ext: true,
      },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
  })().catch((e) => {
    keyPromise = null;
    throw e;
  });
  return keyPromise;
}

export async function vapidJwt(audience: string, subject: string, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const enc = new TextEncoder();
  const header = b64url.encode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64url.encode(enc.encode(JSON.stringify({ aud: audience, exp: nowSec + 12 * 3600, sub: subject })));
  const input = `${header}.${claims}`;
  // WebCrypto's ECDSA signature is already the raw r||s form JWS wants.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await signingKey(), enc.encode(input)));
  return `${input}.${b64url.encode(sig)}`;
}

export type PushResult = "sent" | "gone" | "failed";

/** Sends one payload-less push. "gone" means the browser unsubscribed: delete the subscription. */
export async function sendPush(endpoint: string): Promise<PushResult> {
  const pub = vapidPublicKey();
  if (!pub) return "failed";
  const subject = (process.env.APP_BASE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim() || "mailto:support@example.com").replace(/\/+$/, "");
  try {
    const jwt = await vapidJwt(new URL(endpoint).origin, subject);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { TTL: "86400", Urgency: "normal", Authorization: `vapid t=${jwt}, k=${pub}`, "Content-Length": "0" },
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status === 404 || res.status === 410) return "gone";
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

export const __test = { b64url };
