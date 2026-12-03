import crypto from "node:crypto";
import { deriveStartupKey } from "@/lib/security/crypto";

/**
 * Encrypts file contents before they reach storage.
 *
 * Each file version gets its own 256-bit key, derived with HKDF-SHA256 from the
 * company's data key (itself derived from ENCRYPTION_MASTER_KEY). The ciphertext is
 * AES-256-GCM with the company and version ids bound in as additional authenticated
 * data, so an object copied to another company or version fails to decrypt.
 *
 * Layout: "SLF1" | iv (12) | tag (16) | ciphertext
 */
const MAGIC = Buffer.from("SLF1", "ascii");
const IV_BYTES = 12;
const TAG_BYTES = 16;

function fileKey(startupId: string, versionId: string): Buffer {
  const companyKey = deriveStartupKey(startupId);
  // "sutraledger:" pre-dates the rename; it is a key-derivation label, so it must not change.
  return Buffer.from(crypto.hkdfSync("sha256", companyKey, Buffer.from(versionId, "utf8"), Buffer.from("sutraledger:file:v1", "utf8"), 32));
}

function aad(startupId: string, versionId: string) {
  return Buffer.from(`file|${startupId}|${versionId}`, "utf8");
}

export function encryptFileBytes(plain: Uint8Array, startupId: string, versionId: string): Uint8Array {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", fileKey(startupId, versionId), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad(startupId, versionId));
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return new Uint8Array(Buffer.concat([MAGIC, iv, cipher.getAuthTag(), ct]));
}

export function decryptFileBytes(sealed: Uint8Array, startupId: string, versionId: string): Uint8Array {
  const buf = Buffer.from(sealed.buffer, sealed.byteOffset, sealed.byteLength);
  if (buf.length < MAGIC.length + IV_BYTES + TAG_BYTES || !buf.subarray(0, 4).equals(MAGIC)) {
    throw new Error("Stored object is not a recognised encrypted file");
  }
  const iv = buf.subarray(4, 4 + IV_BYTES);
  const tag = buf.subarray(4 + IV_BYTES, 4 + IV_BYTES + TAG_BYTES);
  const ct = buf.subarray(4 + IV_BYTES + TAG_BYTES);
  const decipher = crypto.createDecipheriv("aes-256-gcm", fileKey(startupId, versionId), iv, { authTagLength: TAG_BYTES });
  decipher.setAAD(aad(startupId, versionId));
  decipher.setAuthTag(tag);
  return new Uint8Array(Buffer.concat([decipher.update(ct), decipher.final()]));
}

export function sha256Hex(bytes: Uint8Array): string {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}
