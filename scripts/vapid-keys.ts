export {};
// Generates a VAPID key pair for web push. Set both as Worker secrets:
//   npx tsx scripts/vapid-keys.ts
//   npx wrangler secret put VAPID_PUBLIC_KEY   (paste the public key)
//   npx wrangler secret put VAPID_PRIVATE_KEY  (paste the private key)
const b64url = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
console.log(`VAPID_PUBLIC_KEY=${b64url(raw)}`);
console.log(`VAPID_PRIVATE_KEY=${jwk.d}`);
