/**
 * Creates the key pair for the nightly encrypted backups (cloudflare/backup.ts).
 *
 *   npx tsx scripts/backup-keygen.ts ./stakethread-backup-private.pem
 *
 * Prints the PUBLIC key; set it on the Worker with
 *   npx wrangler secret put BACKUP_PUBLIC_KEY   (paste the printed key)
 * Keep the PRIVATE key file offline (password manager / two USB drives). It is the only way to
 * read a backup. If it is lost, backups made with this public key cannot be restored.
 */
import { generateKeyPairSync } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";

const out = process.argv[2];
if (!out) throw new Error("usage: tsx scripts/backup-keygen.ts <private-key-output.pem>");
if (existsSync(out)) throw new Error(`${out} already exists; refusing to overwrite a backup key`);
const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 4096,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
writeFileSync(out, privateKey, { mode: 0o600 });
console.log(publicKey.trim());
console.error(`\nPrivate key written to ${out}. Store it offline, then delete this copy.`);
