import crypto from "node:crypto";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { ANSWERS, BESIDE_OK, type Answer } from "./answers";
import { callBusiness, oneLine, openSession, type BooksFailure, type BooksResult, type Opts, type PassFor } from "./client";
import { MYCA_TIMEOUT_MS } from "./config";
import type { Checked, Confirmed, DraftDetails, DraftState, Preview } from "./change";
import { mayChange, mayRead, pageOfChange, type BooksPage, type ReadName } from "./names";
import { dropSession, heldSession, holdSession } from "./sessions";

export { forgetSessions } from "./sessions";

/**
 * Reading and changing one company's books in MyCA. Every change is previewed, then confirmed by the same person.
 * Figures pass through as MyCA sent them: nothing here adds up, works out tax or saves anything.
 */

type Args = Record<string, unknown>;

/** MyCA takes most questions as a POST, so the method can't tell a page that waits from a save. */
const READ: Opts = { timeoutMs: MYCA_TIMEOUT_MS };

const sessionKey = (who: PassFor) => ({ userId: who.person.userId, company: who.company, role: who.role, mfa: who.person.mfa });

/** The person's session for this company: the one held, or a new one. */
async function session(who: PassFor, opts?: Opts): Promise<BooksResult<{ accessToken: string; businessId: string }>> {
  const key = sessionKey(who);
  const s = await heldSession(key);
  if (s) return { ok: true, data: s };
  const opened = await openSession(who, opts);
  if (opened.ok) await holdSession(key, opened.data);
  return opened;
}

/** Call before asking for several things at once, so they share one session instead of opening one each. */
export async function readyBooks(who: PassFor): Promise<BooksFailure | null> {
  const s = await session(who, READ);
  return s.ok ? null : s;
}

/** One call inside the books. A session MyCA has ended is replaced once. */
async function inBooks<T>(who: PassFor, req: { what: string; method: string; path: string; body?: unknown }, schema: z.ZodType<T>, opts?: Opts): Promise<BooksResult<T>> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const s = await session(who, opts);
    if (!s.ok) return s;
    const r = await callBusiness(req.what, req.method, `/v1/businesses/${encodeURIComponent(s.data.businessId)}/${req.path}`, s.data.accessToken, req.body, schema, opts);
    if (r.ok) return r;
    if (r.error !== "BAD_PASS") return { ...r, error: r.error };
    await dropSession(sessionKey(who), s.data.accessToken);
  }
  return { ok: false, error: "UNAVAILABLE" };
}

function refusedHere(page: BooksPage, name: string): { ok: false; error: "UNAVAILABLE" } {
  logger.error("books.name_not_allowed", { page, name: name.slice(0, 60) });
  return { ok: false, error: "UNAVAILABLE" };
}

export async function askBooks<N extends ReadName<BooksPage>>(who: PassFor, page: BooksPage, name: N, args: Args = {}): Promise<BooksResult<Answer<N>>> {
  if (!mayRead(page, name)) return refusedHere(page, name);
  const answer = ANSWERS[name] as unknown as z.ZodType<Answer<N>>;
  const schema = BESIDE_OK.has(name) ? answer.transform((data) => ({ data })) : z.object({ data: answer });
  const r = await inBooks(who, { what: `query ${name}`, method: "POST", path: "query", body: { name, args } }, schema, READ);
  return r.ok ? { ok: true, data: r.data.data } : r;
}

const bytesSchema = z.custom<Uint8Array<ArrayBuffer>>((v) => v instanceof Uint8Array);
/** A paper MyCA keeps for this company, by its mark. */
export const fetchPaper = (who: PassFor, sha256: string) => inBooks(who, { what: "document", method: "GET", path: `documents/${encodeURIComponent(sha256)}` }, bytesSchema, { file: true, timeoutMs: 20_000 });

/** An answer to a proposal, a draft's preview or a confirm. A 200 can still mean "no". */
const answerSchema = z.object({
  reply: z.string().default(""),
  posted: z.boolean().nullish(),
  replayed: z.boolean().nullish(),
  error: z.string().nullish(),
  preview: z
    .object({ token: z.string().min(1).nullish(), blockers: z.array(z.string()).default([]), summary: z.string().default(""), effects: z.array(z.string()).default([]), figures: z.record(z.string(), z.unknown()).default({}) })
    .nullish(),
});
type MycaAnswer = z.infer<typeof answerSchema>;

const FIGURES = ["taxable", "tax", "total", "amount", "charges", "interest"] as const;
/** Only amounts a person can check. The rest is already in MyCA's sentence. */
const figuresOf = (f: Record<string, unknown>) => Object.fromEntries(FIGURES.flatMap((k) => (typeof f[k] === "number" ? [[k, f[k]]] : []))) as Record<string, number>;

/** MyCA's sentence without what to type into its own chat, such as 'Say "match bank" to go through them.' */
const inOurWords = (reply: string) => oneLine(reply.replace(/\b(Say|Reply) "[^"]*"[^.\n]*\.?/g, ""));

/** MyCA's reasons. Its `reply` is used only when there is no token, because a reply to a good preview carries the code. */
function reasonsOf(a: MycaAnswer): string[] {
  const reasons = (a.preview?.blockers ?? []).flatMap((b) => inOurWords(b) ?? []);
  if (reasons.length > 0) return reasons;
  const said = a.preview?.token ? undefined : inOurWords(a.reply);
  return [said ?? "Books didn't accept this. Check the details and try again."];
}

/**
 * MyCA's preview token never reaches the browser. It gets a sealed copy that opens only for the same person and
 * company, so a confirm can only be for something that was previewed here.
 */
const sealId = (who: PassFor) => `books-preview:${who.person.userId}`;
const sealSchema = z.object({ token: z.string(), name: z.string(), draftId: z.string().optional(), shown: z.string() });
type Sealed = z.infer<typeof sealSchema>;

const fingerprint = (p: MycaAnswer["preview"]) => crypto.createHash("sha256").update(JSON.stringify([p?.summary, p?.effects, p?.figures])).digest("hex");

function toPreview(who: PassFor, a: MycaAnswer, name: string, draftId?: string): Preview {
  const p = a.preview;
  if (!p?.token || p.blockers.length > 0) return { state: "blocked", reasons: reasonsOf(a) };
  const seal = encryptSecret(JSON.stringify({ token: p.token, name, draftId, shown: fingerprint(p) } satisfies Sealed), who.company, sealId(who));
  return { state: "ready", summary: p.summary, effects: p.effects, figures: figuresOf(p.figures), seal };
}

/** What a sealed preview was for, or null when it is someone else's, for another company, or altered. */
export function openSeal(who: PassFor, seal: string): Sealed | null {
  try {
    return sealSchema.parse(JSON.parse(decryptSecret(seal, who.company, sealId(who))));
  } catch {
    return null;
  }
}

export async function previewChange(who: PassFor, page: BooksPage, name: string, args: Args): Promise<BooksResult<Preview>> {
  if (!mayChange(page, name)) return refusedHere(page, name);
  const r = await inBooks(who, { what: `propose ${name}`, method: "POST", path: "propose", body: { name, args } }, answerSchema);
  return r.ok ? { ok: true, data: toPreview(who, r.data, name) } : r;
}

const post = (who: PassFor, name: string, token: string) => inBooks(who, { what: `confirm ${name}`, method: "POST", path: "confirm", body: { token } }, answerSchema);

/** "Posted" only when MyCA says so. */
function toConfirmed(a: MycaAnswer): Confirmed & { replayed?: boolean } {
  if (a.posted === true) return { state: "posted", text: inOurWords(a.reply) ?? "Posted.", ...(a.replayed ? { replayed: true } : {}) };
  // MyCA keeps one waiting preview for each person, so checking another entry ends the one before it.
  return a.error === "TOKEN_REQUIRED" || a.error === "TOKEN_MISMATCH" ? { state: "expired", newer: a.error === "TOKEN_MISMATCH" } : { state: "blocked", reasons: reasonsOf(a) };
}

/**
 * Posts what was previewed. MyCA posts one preview once, so sending it again is safe. A draft is worked out again
 * first: one that isn't open any more is finished, and one that has changed goes back to the person to look at.
 */
export async function confirmChange(who: PassFor, sealed: Sealed): Promise<BooksResult<Confirmed & { replayed?: boolean }>> {
  if (!sealed.draftId) {
    const r = await post(who, sealed.name, sealed.token);
    return r.ok ? { ok: true, data: toConfirmed(r.data) } : r;
  }
  const again = await loadDraft(who, sealed.draftId);
  if (!again.ok) return again;
  const { answer, checked } = again.data;
  if (checked.state === "finished") return { ok: true, data: { state: "finished", how: checked.how } };
  if (checked.state !== "ready") return { ok: true, data: { state: "blocked", reasons: checked.state === "blocked" ? checked.reasons : ["This can't be posted from here yet."] } };
  if (fingerprint(answer?.preview) !== sealed.shown) return { ok: true, data: { state: "changed", preview: checked } };
  const r = await post(who, sealed.name, answer!.preview!.token!);
  if (!r.ok) return r;
  const done = toConfirmed(r.data);
  if (done.state === "posted") return { ok: true, data: done };
  // Two taps at once: the other one may have posted it. Looking at the list doesn't disturb a waiting preview.
  const open = await isOpen(who, sealed.draftId);
  return { ok: true, data: open === false ? { state: "finished", how: null } : done };
}

/* ---------- Drafts ---------- */

const draftSchema = z.object({
  id: z.string(),
  state: z.string(),
  name: z.string(),
  summary: z.string().nullish().transform((v) => v ?? ""),
  blockers: z.array(z.string()).nullish().transform((v) => v ?? []),
  preparedBy: z.object({ kind: z.string(), name: z.string().nullish() }),
  sources: z.array(z.object({ label: z.string().nullish(), sha256: z.string().nullish() })).nullish().transform((v) => v ?? []),
  note: z.string().nullish().transform((v) => v ?? ""),
  createdAt: z.string(),
});
export type OpenDraft = z.infer<typeof draftSchema>;
const listSchema = z.object({ drafts: z.array(draftSchema), next: z.string().nullish().transform((v) => v ?? null) });

export const detailsOf = (d: OpenDraft): DraftDetails => ({
  id: d.id,
  name: d.name,
  summary: d.summary,
  preparedBy: d.preparedBy.name || (d.preparedBy.kind === "agent" ? "an agent" : "a colleague"),
  byAgent: d.preparedBy.kind === "agent",
  sources: d.sources.flatMap((s) => (s.label ? [s.label] : [])),
  papers: d.sources.flatMap((s) => (s.sha256 ? [{ sha256: s.sha256, label: s.label || "the paper" }] : [])),
  note: d.note,
  createdAt: d.createdAt,
});

/** `next` is MyCA's own mark for the following page. It is sent back as it came. */
export function listOpenDrafts(who: PassFor, page: { cursor?: string; limit?: number } = {}): Promise<BooksResult<z.infer<typeof listSchema>>> {
  const q = new URLSearchParams({ state: "open", limit: String(page.limit ?? 50), ...(page.cursor ? { cursor: page.cursor } : {}) });
  return inBooks(who, { what: "drafts", method: "GET", path: `drafts?${q}` }, listSchema, READ);
}

/** Null when MyCA doesn't answer. A company has at most 200 open drafts. */
async function isOpen(who: PassFor, id: string): Promise<boolean | null> {
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const r = await listOpenDrafts(who, { cursor });
    if (!r.ok) return null;
    if (r.data.drafts.some((d) => d.id === id)) return true;
    if (!r.data.next) return false;
    cursor = r.data.next;
  }
  return null;
}

/** Saves a prepared change in MyCA. The same `key` again answers with the first draft. */
export async function saveDraft(
  who: PassFor,
  page: BooksPage,
  d: { name: string; args: Args; note?: string; key: string; sources?: Array<{ sha256: string; label: string }> },
): Promise<BooksResult<unknown>> {
  if (!mayChange(page, d.name)) return refusedHere(page, d.name);
  const sources = (d.sources ?? []).map((s) => ({ kind: "upload", ...s }));
  return inBooks(who, { what: `draft ${d.name}`, method: "POST", path: "drafts", body: { name: d.name, args: d.args, sources, note: d.note ?? "", key: d.key } }, z.object({ draft: z.object({ id: z.string() }) }));
}

const ended = (f: BooksFailure) => f.error === "REFUSED" && (f.code === "DRAFT_NOT_FOUND" || f.code === "DRAFT_NOT_OPEN");
const howOf = (state: string): DraftState => (state === "posted" || state === "dropped" ? state : null);

async function loadDraft(who: PassFor, id: string, opts?: Opts): Promise<BooksResult<{ checked: Checked; answer: MycaAnswer | null }>> {
  const r = await inBooks(who, { what: "draft preview", method: "POST", path: `drafts/${encodeURIComponent(id)}/preview`, body: {} }, answerSchema.extend({ draft: draftSchema }), opts);
  if (!r.ok) return ended(r) ? { ok: true, data: { checked: { state: "finished", how: null }, answer: null } } : r;
  const { draft: raw, ...answer } = r.data;
  const draft = detailsOf(raw);
  if (raw.state !== "open") return { ok: true, data: { checked: { state: "finished", how: howOf(raw.state), draft }, answer } };
  if (!pageOfChange(raw.name)) return { ok: true, data: { checked: { state: "elsewhere", draft }, answer } };
  return { ok: true, data: { checked: { ...toPreview(who, answer, raw.name, id), draft }, answer } };
}

/** Opens a draft with a preview worked out on today's books. */
export async function checkDraft(who: PassFor, id: string): Promise<BooksResult<Checked>> {
  const r = await loadDraft(who, id, READ);
  return r.ok ? { ok: true, data: r.data.checked } : r;
}

export async function dropDraft(who: PassFor, id: string, reason: string): Promise<BooksResult<{ state: "dropped" | "finished" }>> {
  const r = await inBooks(who, { what: "draft drop", method: "DELETE", path: `drafts/${encodeURIComponent(id)}`, body: { reason } }, z.object({ draft: draftSchema }));
  if (r.ok) return { ok: true, data: { state: r.data.draft.state === "dropped" ? "dropped" : "finished" } };
  return ended(r) ? { ok: true, data: { state: "finished" } } : r;
}

/** A 5 MB photo takes longer to pass on than an entry. */
const UPLOAD_TIMEOUT_MS = 20_000;

/** Puts a file in MyCA. A later change points to it by its mark (sha256). Nothing is kept here. */
export function uploadFile(who: PassFor, file: { name: string; content: string }): Promise<BooksResult<{ sha256: string }>> {
  return inBooks(who, { what: "upload", method: "POST", path: "uploads", body: file }, z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/) }), { timeoutMs: UPLOAD_TIMEOUT_MS });
}
