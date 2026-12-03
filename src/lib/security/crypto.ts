import crypto from "node:crypto";

const PREFIX = "enc:v1:";
const IV_BYTES = 12; // 96-bit GCM nonce
const TAG_BYTES = 16; // 128-bit auth tag
const DEV_FALLBACK_SEED = "sutraledger-synthetic-demo-local-only-master-key-do-not-use-in-prod";

export interface KeyPosture {
  source: "env-configured" | "local-demo-fallback";
  algorithm: "AES-256-GCM";
  kdf: "HKDF-SHA256";
  aadBound: true;
}

function resolveMasterKey(): { key: Buffer; source: KeyPosture["source"] } {
  const raw = process.env.ENCRYPTION_MASTER_KEY?.trim();
  if (raw) {
    // Accept 64-char hex or base64 encoding 32+ bytes, otherwise derive 32 bytes via SHA-256
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return { key: Buffer.from(raw, "hex"), source: "env-configured" };
    }
    const b64 = Buffer.from(raw, "base64");
    if (b64.length >= 32) {
      return { key: b64.subarray(0, 32), source: "env-configured" };
    }
    return { key: crypto.createHash("sha256").update(raw, "utf8").digest(), source: "env-configured" };
  }
  return {
    key: crypto.createHash("sha256").update(DEV_FALLBACK_SEED, "utf8").digest(),
    source: "local-demo-fallback",
  };
}

export function getEncryptionPosture(): KeyPosture {
  const { source } = resolveMasterKey();
  return {
    source,
    algorithm: "AES-256-GCM",
    kdf: "HKDF-SHA256",
    aadBound: true,
  };
}

/** Derives a deterministic 256-bit data encryption key (DEK) isolated per startup via HKDF-SHA256. */
export function deriveStartupKey(startupId: string): Buffer {
  const { key: masterKey } = resolveMasterKey();
  // These "sutraledger:" labels pre-date the Stakethread rename. They are key-derivation inputs: changing
  // them would make every stored record undecryptable, so they stay as they are.
  const salt = crypto.createHash("sha256").update(`sutraledger:salt:${startupId}`).digest();
  const info = Buffer.from(`sutraledger:dek:v1:${startupId}`, "utf8");
  const derived = crypto.hkdfSync("sha256", masterKey, salt, info, 32);
  return Buffer.from(derived);
}

/** Builds strict Additional Authenticated Data binding ciphertext to startup + record identity. */
export function buildAad(startupId: string, recordId: string): Buffer {
  return Buffer.from(`${startupId}|${recordId}`, "utf8");
}

export function isEncryptedValue(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(PREFIX);
}

/** Envelope-encrypts plaintext using per-startup HKDF-SHA256 AES-256-GCM + AAD binding (`startupId|recordId`). */
export function encryptSecret(plaintext: string, startupId: string, recordId: string): string {
  const dek = deriveStartupKey(startupId);
  const iv = crypto.randomBytes(IV_BYTES);
  const aad = buildAad(startupId, recordId);
  const cipher = crypto.createCipheriv("aes-256-gcm", dek, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

/** Decrypts and authenticates an AES-256-GCM envelope. Throws if tampered or if startupId/recordId AAD mismatches. */
export function decryptSecret(envelope: string, startupId: string, recordId: string): string {
  if (!envelope.startsWith(PREFIX)) {
    throw new Error("Invalid encryption envelope prefix");
  }
  const parts = envelope.slice(PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encryption envelope");
  }
  const [ivB64, tagB64, ctB64] = parts as [string, string, string];
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(ctB64, "base64");
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new Error("Invalid IV or auth tag length");
  }
  const dek = deriveStartupKey(startupId);
  const aad = buildAad(startupId, recordId);
  const decipher = crypto.createDecipheriv("aes-256-gcm", dek, iv, { authTagLength: TAG_BYTES });
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

/** Safely encrypts optional nullable text fields (returns null/empty unchanged). */
export function encryptOptionalField(value: string | null | undefined, startupId: string, recordId: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (isEncryptedValue(value)) return value;
  return encryptSecret(value, startupId, recordId);
}

/** Safely decrypts optional nullable text fields; passes through legacy plaintext gracefully while flagging tamper errors. */
export function decryptOptionalField(value: string | null | undefined, startupId: string, recordId: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (!isEncryptedValue(value)) return value;
  return decryptSecret(value, startupId, recordId);
}
