import crypto from "node:crypto";
import { linkKeys, PASS_AUDIENCE, PASS_ISSUER, PASS_TTL_SEC } from "./config";
import type { PassRole } from "./roles";

/**
 * The signed pass MyCA accepts from us: a JWT (RS256) for one person and one company, good for 60 seconds and one use.
 * Server only. A pass is made for each call and never stored, logged or sent to the browser.
 */

export interface PassPerson {
  userId: string;
  name: string;
  email: string;
  /** The person signed in with a second factor. */
  mfa: boolean;
}

export interface PublicJwk {
  kty: "RSA";
  use: "sig";
  alg: "RS256";
  kid: string;
  n: string;
  e: string;
}

const ALG = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;
const b64 = (v: string | ArrayBuffer) => (typeof v === "string" ? Buffer.from(v, "utf8") : Buffer.from(v)).toString("base64url");

interface LoadedKey {
  key: crypto.webcrypto.CryptoKey;
  jwk: PublicJwk;
}
const cache = new Map<string, Promise<LoadedKey>>();

async function importKey(pem: string): Promise<LoadedKey> {
  const der = Buffer.from(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""), "base64");
  const key = await crypto.subtle.importKey("pkcs8", der, ALG, true, ["sign"]);
  const { n = "", e = "" } = await crypto.subtle.exportKey("jwk", key);
  // RFC 7638 thumbprint, so the same key always has the same kid and swapping keys needs no extra setting.
  const kid = crypto.createHash("sha256").update(JSON.stringify({ e, kty: "RSA", n })).digest("base64url");
  return { key, jwk: { kty: "RSA", use: "sig", alg: "RS256", kid, n, e } };
}

function loadKey(pem: string): Promise<LoadedKey> {
  const hit = cache.get(pem);
  if (hit) return hit;
  const loading = importKey(pem);
  loading.catch(() => cache.delete(pem));
  cache.set(pem, loading);
  return loading;
}

/** The current and next public keys. Only the public halves ever leave this module. */
export async function publicJwks(): Promise<{ keys: PublicJwk[] }> {
  const { current, next } = linkKeys();
  const loaded = await Promise.all([current, next].filter((k): k is string => k !== null).map(loadKey));
  return { keys: loaded.map((k) => k.jwk) };
}

/** Role "none" is only for ending a removed person's sessions (POST /v1/link/revoke). */
export async function signPass(p: { person: PassPerson } & ({ company: string; role: PassRole | "none" } | { companies: Array<{ id: string; role: PassRole }> }), now = new Date()): Promise<string> {
  const { current } = linkKeys();
  if (!current) throw new Error("The books signing key is not set.");
  const { key, jwk } = await loadKey(current);
  const iat = Math.floor(now.getTime() / 1000);
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT", kid: jwk.kid }));
  const body = b64(
    JSON.stringify({
      iss: PASS_ISSUER,
      aud: PASS_AUDIENCE,
      sub: p.person.userId,
      name: p.person.name,
      email: p.person.email,
      ...("companies" in p ? { companies: p.companies } : { company: p.company, role: p.role }),
      amr: p.person.mfa ? ["mfa"] : [],
      jti: crypto.randomUUID(),
      iat,
      exp: iat + PASS_TTL_SEC,
    }),
  );
  const sig = await crypto.subtle.sign(ALG.name, key, Buffer.from(`${head}.${body}`));
  return `${head}.${body}.${b64(sig)}`;
}
