import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { decryptOptionalField, encryptOptionalField } from "@/lib/security/crypto";

/**
 * Saves a form once, however many times it arrives. The browser sends one key per filled-in form (`Idempotency-Key`,
 * see lib/client/post-once.ts). The first request does the work; the others get the same answer. A refused or failed
 * save frees the key, so a corrected form goes through. The kept answer is encrypted and removed after a day.
 */

const WAIT_MS = 6_000;
const STUCK_SECONDS = 60;

let ready: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "saved_forms" (
        "key" text PRIMARY KEY,
        "body_hash" text NOT NULL,
        "status" integer,
        "answer" text,
        "created_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const rowsOf = (res: unknown) => (Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? [])) as Array<Record<string, unknown>>;
const HEADERS = { "cache-control": "no-store" };

export async function saveOnce(req: Request, userId: string, form: string, body: unknown, save: () => Promise<Response>): Promise<Response> {
  const sent = req.headers.get("idempotency-key")?.trim();
  if (!sent) return save();
  if (!/^[\w-]{8,100}$/.test(sent)) return NextResponse.json({ error: "The form's key isn't valid. Reload the page and try again." }, { status: 400, headers: HEADERS });

  await ensureTable();
  const db = await getDb();
  const key = sha(`${userId}|${form}|${sent}`);
  const hash = sha(JSON.stringify(body));
  const claimed = rowsOf(
    await db.execute(sql`
      INSERT INTO "saved_forms" ("key", "body_hash") VALUES (${key}, ${hash})
      ON CONFLICT ("key") DO UPDATE SET "body_hash" = excluded."body_hash", "created_at" = now()
        WHERE "saved_forms"."status" IS NULL AND "saved_forms"."created_at" < now() - make_interval(secs => ${STUCK_SECONDS})
      RETURNING "key"
    `),
  );

  if (claimed.length === 0) {
    for (const end = Date.now() + WAIT_MS; Date.now() < end; await new Promise((r) => setTimeout(r, 120))) {
      const [row] = rowsOf(await db.execute(sql`SELECT "body_hash", "status", "answer" FROM "saved_forms" WHERE "key" = ${key}`));
      if (!row) break;
      if (row.body_hash !== hash) return NextResponse.json({ error: "This form was already saved with other details. Reload the page to see it." }, { status: 409, headers: HEADERS });
      if (row.status != null) {
        const answer = decryptOptionalField(String(row.answer), userId, key);
        return new NextResponse(answer, { status: Number(row.status), headers: { ...HEADERS, "content-type": "application/json" } });
      }
    }
    return NextResponse.json({ error: "This is still being saved. Reload the page in a moment to see it." }, { status: 409, headers: HEADERS });
  }

  const free = () => db.execute(sql`DELETE FROM "saved_forms" WHERE "key" = ${key}`);
  let res: Response;
  try {
    res = await save();
  } catch (err) {
    await free();
    throw err;
  }
  if (!res.ok) {
    await free();
    return res;
  }
  const answer = encryptOptionalField(await res.clone().text(), userId, key);
  await db.execute(sql`UPDATE "saved_forms" SET "status" = ${res.status}, "answer" = ${answer} WHERE "key" = ${key}`);
  await db.execute(sql`DELETE FROM "saved_forms" WHERE "created_at" < now() - interval '1 day'`);
  return res;
}
