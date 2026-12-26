import { z } from "zod";
import { logger } from "@/lib/logger";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { callBusiness, openSession, type BooksResult, type Opts, type PassFor } from "./client";
import { mayChange, mayRead, type BooksPage, type ReadName } from "./names";
import { forgetSessions, heldSession, holdSession } from "./sessions";

export { forgetSessions } from "./sessions";

/**
 * Reading and changing one company's books in MyCA. Every change is previewed, then confirmed by the same person.
 * Figures pass through as MyCA sent them: nothing here adds up, works out tax or saves anything.
 */

type Args = Record<string, unknown>;
/** MyCA's answers beyond the fields the contract names are left as they come. */
const anything = z.record(z.string(), z.unknown());
const previewSchema = z.looseObject({ preview: z.looseObject({ token: z.string().min(1) }) });
const draftsSchema = z.object({ drafts: z.array(anything), next: z.string().nullish() });
export type OpenDrafts = z.infer<typeof draftsSchema>;

/** One call inside the books. A session MyCA has ended is replaced once. */
async function inBooks<T>(who: PassFor, req: { what: string; method: string; path: string; body?: unknown }, schema: z.ZodType<T>, opts?: Opts): Promise<BooksResult<T>> {
  const session = { userId: who.person.userId, company: who.company, role: who.role, mfa: who.person.mfa };
  for (let attempt = 0; attempt < 2; attempt++) {
    let s = heldSession(session);
    if (!s) {
      const opened = await openSession(who, opts);
      if (!opened.ok) return opened;
      holdSession(session, opened.data);
      s = opened.data;
    }
    const r = await callBusiness(req.what, req.method, `/v1/businesses/${encodeURIComponent(s.businessId)}/${req.path}`, s.accessToken, req.body, schema, opts);
    if (r.ok) return r;
    if (r.error !== "BAD_PASS") return { ...r, error: r.error };
    forgetSessions(who.person.userId, who.company);
  }
  return { ok: false, error: "UNAVAILABLE" };
}

function refusedHere(page: BooksPage, name: string): { ok: false; error: "UNAVAILABLE" } {
  logger.error("books.name_not_allowed", { page, name: name.slice(0, 60) });
  return { ok: false, error: "UNAVAILABLE" };
}

export async function askBooks<P extends BooksPage>(who: PassFor, page: P, name: ReadName<P>, args: Args = {}): Promise<BooksResult<Args>> {
  if (!mayRead(page, name)) return refusedHere(page, name);
  return inBooks(who, { what: `query ${name}`, method: "POST", path: "query", body: { name, args } }, anything);
}

/**
 * MyCA's preview token never reaches the browser. It gets a sealed copy that opens only for the same person and
 * company, so a confirm can only be for something that was previewed here.
 */
const sealId = (who: PassFor) => `books-preview:${who.person.userId}`;
const sealSchema = z.object({ token: z.string(), page: z.string(), name: z.string() });

export type Previewed = { preview: Args; seal: string };

export async function previewChange(who: PassFor, page: BooksPage, name: string, args: Args): Promise<BooksResult<Previewed>> {
  if (!mayChange(page, name)) return refusedHere(page, name);
  const r = await inBooks(who, { what: `propose ${name}`, method: "POST", path: "propose", body: { name, args } }, previewSchema);
  if (!r.ok) return r;
  const { token, ...preview } = r.data.preview;
  return { ok: true, data: { preview, seal: encryptSecret(JSON.stringify({ token, page, name }), who.company, sealId(who)) } };
}

/** What a sealed preview was for, or null when it is someone else's, for another company, or altered. */
export function openSeal(who: PassFor, seal: string): z.infer<typeof sealSchema> | null {
  try {
    return sealSchema.parse(JSON.parse(decryptSecret(seal, who.company, sealId(who))));
  } catch {
    return null;
  }
}

/** Posts what was previewed. MyCA posts one preview once, so sending it again is safe. */
export function confirmChange(who: PassFor, sealed: { token: string; name: string }): Promise<BooksResult<Args>> {
  return inBooks(who, { what: `confirm ${sealed.name}`, method: "POST", path: "confirm", body: { token: sealed.token } }, anything);
}

/** Saves a prepared change in MyCA. The same `key` again answers with the first draft. */
export async function saveDraft(who: PassFor, page: BooksPage, d: { name: string; args: Args; note?: string; key: string }): Promise<BooksResult<Args>> {
  if (!mayChange(page, d.name)) return refusedHere(page, d.name);
  return inBooks(who, { what: `draft ${d.name}`, method: "POST", path: "drafts", body: { name: d.name, args: d.args, sources: [], note: d.note ?? "", key: d.key } }, anything);
}

export function listOpenDrafts(who: PassFor): Promise<BooksResult<OpenDrafts>> {
  return inBooks(who, { what: "drafts", method: "GET", path: "drafts?state=open" }, draftsSchema);
}
