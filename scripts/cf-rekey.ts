/**
 * One-off: re-encrypts fields that were sealed with the local demo key (because the seed ran
 * without ENCRYPTION_MASTER_KEY) under the production key. Rows already readable with the
 * production key are left alone.
 *   DATABASE_URL=... ENCRYPTION_MASTER_KEY=... DB_DRIVER=neon-http npx tsx scripts/cf-rekey.ts
 */
import { eq } from "drizzle-orm";
import { getDb } from "../src/db";
import * as schema from "../src/db/schema";
import { decryptOptionalField, encryptOptionalField } from "../src/lib/security/crypto";

const PROD = process.env.ENCRYPTION_MASTER_KEY;

function rekey(value: string | null, startupId: string, recordId: string): string | null | undefined {
  if (!value) return undefined;
  process.env.ENCRYPTION_MASTER_KEY = PROD;
  try {
    decryptOptionalField(value, startupId, recordId);
    return undefined; // already on the production key
  } catch {
    /* fall through */
  }
  delete process.env.ENCRYPTION_MASTER_KEY;
  const plain = decryptOptionalField(value, startupId, recordId);
  process.env.ENCRYPTION_MASTER_KEY = PROD;
  return encryptOptionalField(plain, startupId, recordId);
}

async function main() {
  if (!PROD || !process.env.DATABASE_URL) throw new Error("DATABASE_URL and ENCRYPTION_MASTER_KEY are required");
  const db = await getDb({ autoSeed: false });
  let n = 0;
  for (const r of await db.select().from(schema.instruments)) {
    const notes = rekey(r.notes, r.startupId, r.id);
    if (notes !== undefined) { await db.update(schema.instruments).set({ notes }).where(eq(schema.instruments.id, r.id)); n++; }
  }
  for (const r of await db.select().from(schema.drafts)) {
    const reviewNotes = rekey(r.reviewNotes, r.startupId, r.id);
    if (reviewNotes !== undefined) { await db.update(schema.drafts).set({ reviewNotes }).where(eq(schema.drafts.id, r.id)); n++; }
  }
  for (const r of await db.select().from(schema.stakeholders)) {
    const pan = rekey(r.pan, r.startupId, `stakeholder:${r.name}:pan`);
    const address = rekey(r.address, r.startupId, `stakeholder:${r.name}:address`);
    if (pan !== undefined || address !== undefined) {
      await db.update(schema.stakeholders).set({ ...(pan !== undefined ? { pan } : {}), ...(address !== undefined ? { address } : {}) }).where(eq(schema.stakeholders.id, r.id));
      n++;
    }
  }
  console.log(`Re-keyed ${n} rows.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
