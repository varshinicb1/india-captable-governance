import { z } from "zod";
import { logger } from "@/lib/logger";
import { booksConfigured, mycaBaseUrl, MYCA_SAVE_TIMEOUT_MS, MYCA_TIMEOUT_MS } from "./config";
import { forgetSessions } from "./sessions";
import { signPass, type PassPerson } from "./pass";
import type { PassRole } from "./roles";

/**
 * Server-only client for MyCA's books link. Every call signs its own pass, waits at most 4 seconds (8 when saving), and answers with
 * a result rather than throwing, so a page can say "Books can't open right now" and load the rest. Passes and MyCA's
 * session tokens stay inside this module's callers: they are never logged, saved or returned to the browser.
 */

export type BooksError = "CONSENT_REQUIRED" | "NEEDS_TWO_STEP" | "COMPANY_NOT_LINKED" | "ALREADY_LINKED" | "REFUSED" | "DENIED" | "BUSY" | "UNAVAILABLE";
/** REFUSED: an answer in the form is wrong. DENIED: this person may not come in. UNAVAILABLE: nothing (usable) came back. */
/** `code` and `message` are MyCA's own words for what is wrong with an answer. Only with REFUSED. */
export interface BooksFailure {
  error: BooksError;
  code?: string;
  message?: string;
  /** MyCA's status for a refused read or change of the books. */
  status?: number;
}
export type BooksResult<T> = { ok: true; data: T } | ({ ok: false } & BooksFailure);

export interface PassFor {
  person: PassPerson;
  /** The company's id here (startups.id). */
  company: string;
  role: PassRole;
}

const deadlineSchema = z.object({ returnType: z.string(), returnLabel: z.string().nullish(), period: z.string(), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), level: z.string() });
const overviewSchema = z.object({
  companyId: z.string(),
  businessId: z.string(),
  asOf: z.string(),
  providerMode: z.string().nullish(),
  gstin: z.string().nullish(),
  bank: z.object({ amount: z.number(), source: z.string().nullish() }).nullish(),
  receivable: z.object({ total: z.number(), count: z.number(), overdueTotal: z.number(), overdueCount: z.number() }).nullish(),
  payable: z.object({ total: z.number(), count: z.number() }).nullish(),
  gst: z
    .object({
      period: z.string(),
      outputTax: z.number(),
      inputCredit: z.number(),
      toPay: z.number(),
      twoBLoaded: z.boolean().nullish(),
      approved: z.boolean().nullish(),
    })
    .nullish(),
  toSort: z.number().nullish(),
  deadlines: z.array(deadlineSchema),
  setupComplete: z.boolean(),
  unreviewedRules: z.boolean().nullish(),
});
export type BooksOverview = z.infer<typeof overviewSchema>;
export type BooksDeadline = z.infer<typeof deadlineSchema>;

const sessionSchema = z.object({ accessToken: z.string().min(1), expiresIn: z.number(), businessId: z.string(), role: z.string(), consent: z.unknown() });
export type BooksSession = z.infer<typeof sessionSchema>;

/** The setup answers, in MyCA's field names. They always go together, never one at a time. */
export interface BooksSetup {
  name: string;
  /** Two-digit GST state code, such as "36". */
  state: string;
  entityType: string;
  gstScheme: string;
  /** Empty when the company has none. */
  gstin?: string;
  /** The trade, when the person gives one. */
  businessType?: string;
  deductsTds: boolean;
  tan?: string;
  pf: boolean;
  esi: boolean;
}

export interface Opts {
  timeoutMs?: number;
  /** The answer is a file, not JSON. The schema then gets its bytes. */
  file?: boolean;
}
export type Failure = BooksError | "BAD_PASS";

/** A code such as INVALID_GSTIN. Anything that doesn't look like one is dropped, so free text never travels on. */
const asCode = (v: unknown): string | undefined => {
  const code = typeof v === "object" && v !== null ? (v as { code?: unknown }).code : v;
  return typeof code === "string" && /^[A-Z][A-Z0-9_]{2,59}$/.test(code) ? code : undefined;
};

/** MyCA's sentence for the person: one line, plain text, not endless. Shown, never logged. */
export const oneLine = (text: unknown): string | undefined =>
  typeof text === "string" ? text.replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, 240) || undefined : undefined;
/** The link calls say it in `message`, the books calls in `hint`. */
const asMessage = (v: unknown): string | undefined => {
  const said = v as { message?: unknown; hint?: unknown } | null;
  return oneLine(said?.message) ?? oneLine(said?.hint);
};

function readFailure(status: number, code: string | undefined): Failure {
  if (status === 401) return "BAD_PASS";
  if (status === 403 && code === "CONSENT_REQUIRED") return "CONSENT_REQUIRED";
  if (status === 403 && code === "PASS_NEEDS_TWO_STEP") return "NEEDS_TWO_STEP";
  if (status === 404 && code === "COMPANY_NOT_LINKED") return "COMPANY_NOT_LINKED";
  if (status === 409 && code === "ALREADY_LINKED") return "ALREADY_LINKED";
  if (status === 400 || status === 422) return "REFUSED";
  if (status === 429) return "BUSY";
  return status > 400 && status < 500 ? "DENIED" : "UNAVAILABLE";
}

/** Inside a company's books, MyCA refuses for many reasons (a closed month, a role) and says which. */
function readBusinessFailure(status: number, code: string | undefined): Failure {
  const known = readFailure(status, code);
  // Asking for something outside the linked session is our mistake, not the person's.
  if (code === "LINKED_SESSION_SCOPE") return "UNAVAILABLE";
  return known === "DENIED" ? "REFUSED" : known;
}

/** One HTTP call with a session token, inside one company's books. */
export function callBusiness<T>(what: string, method: string, path: string, accessToken: string, body: unknown, schema: z.ZodType<T>, opts: Opts = {}) {
  return call(what, method, path, `Bearer ${accessToken}`, body, schema, opts, readBusinessFailure);
}

/** One HTTP call. `what` is the only thing logged about it: never the address, headers, body or person. */
async function call<T>(what: string, method: string, path: string, authorization: string, body: unknown, schema: z.ZodType<T>, opts: Opts, read = readFailure) {
  let status = 0;
  try {
    const res = await fetch(`${mycaBaseUrl()}${path}`, {
      method,
      headers: { authorization, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs ?? MYCA_SAVE_TIMEOUT_MS),
    });
    status = res.status;
    const json: unknown = res.ok && opts.file ? new Uint8Array(await res.arrayBuffer()) : await res.json().catch(() => null);
    if (!res.ok) {
      const nested = (json as { error?: unknown } | null)?.error;
      const code = asCode(json) ?? asCode(nested);
      const message = asMessage(json) ?? asMessage(nested);
      const error = read(status, code);
      if (error === "UNAVAILABLE" || error === "BAD_PASS" || error === "REFUSED" || error === "DENIED") logger.warn("books.call_failed", { call: what, status, code });
      return { ok: false as const, error, ...(error === "REFUSED" ? { ...(code ? { code } : {}), ...(message ? { message } : {}), ...(read === readBusinessFailure ? { status } : {}) } : {}) };
    }
    const parsed = schema.safeParse(json);
    if (parsed.success) return { ok: true as const, data: parsed.data };
    logger.warn("books.unexpected_answer", { call: what, fields: parsed.error.issues.map((i) => i.path.join(".")).slice(0, 5) });
  } catch (err) {
    logger.warn("books.call_failed", { call: what, status, reason: err instanceof Error ? err.name : "unknown" });
  }
  return { ok: false as const, error: "UNAVAILABLE" as Failure };
}

type PassSubject = Parameters<typeof signPass>[0];

/** A call with a signed pass. A refused pass is signed again once, then given up. */
async function withPass<T>(
  who: PassSubject,
  req: { what: string; method: string; path: string; body?: unknown },
  schema: z.ZodType<T>,
  opts: Opts = {},
): Promise<BooksResult<T>> {
  if (!booksConfigured()) return { ok: false, error: "UNAVAILABLE" };
  const until = Date.now() + (opts.timeoutMs ?? (req.method === "GET" ? MYCA_TIMEOUT_MS : MYCA_SAVE_TIMEOUT_MS));
  for (let attempt = 0; attempt < 2; attempt++) {
    let pass: string;
    try {
      pass = await signPass(who);
    } catch {
      logger.error("books.pass_not_signed", { call: req.what });
      break;
    }
    const r = await call(req.what, req.method, req.path, `Link ${pass}`, req.body, schema, { timeoutMs: Math.max(1, until - Date.now()) });
    if (r.ok) return r;
    if (r.error !== "BAD_PASS") return { ...r, error: r.error };
    if (attempt === 1) return { ok: false, error: "DENIED" };
  }
  return { ok: false, error: "UNAVAILABLE" };
}

const companyPath = (who: { company: string }) => `/v1/link/companies/${encodeURIComponent(who.company)}`;

export async function fetchOverview(who: PassFor, opts?: Opts): Promise<BooksResult<BooksOverview>> {
  const r = await withPass(who, { what: "overview", method: "GET", path: `${companyPath(who)}/overview` }, overviewSchema, opts);
  if (r.ok && r.data.companyId !== who.company) {
    logger.error("books.wrong_company", { call: "overview" });
    return { ok: false, error: "UNAVAILABLE" };
  }
  return r;
}

const needsCountSchema = z.object({ drafts: z.number(), exceptions: z.number(), remindersDue: z.number(), oldestAt: z.string().nullish() });
export type NeedsCount = z.infer<typeof needsCountSchema>;
const manySchema = z.object({ overviews: z.array(z.object({ companyId: z.string(), needsYou: needsCountSchema.nullish().catch(null) })) });
const MANY = 50;

/**
 * How much waits in each company's books, counts only. A company MyCA sends no counts for is left out, so nobody
 * reads a missing count as "nothing to do". Opens no session, so a firm with many clients never runs out of them.
 */
export async function fetchNeedsCounts(person: PassPerson, companies: Array<{ id: string; role: PassRole }>, opts?: Opts): Promise<Map<string, NeedsCount>> {
  const read = { timeoutMs: MYCA_TIMEOUT_MS, ...opts };
  const asked = new Set(companies.map((c) => c.id));
  const chunks = Array.from({ length: Math.ceil(companies.length / MANY) }, (_, i) => companies.slice(i * MANY, (i + 1) * MANY));
  const answers = await Promise.all(chunks.map((c) => withPass({ person, companies: c }, { what: "overview of many", method: "POST", path: "/v1/link/overview" }, manySchema, read)));
  return new Map(answers.flatMap((r) => (r.ok ? r.data.overviews.flatMap((c) => (c.needsYou && asked.has(c.companyId) ? [[c.companyId, c.needsYou] as const] : [])) : [])));
}

const linkSchema = z.object({
  businessId: z.string().uuid(),
  setupComplete: z.boolean().nullish(),
  setupError: z.unknown().optional().transform(asCode),
});

/** A 200 can still mean the setup isn't finished: `setupComplete` is false then, and `setupError` says why. */
export function linkBooks(who: PassFor, setup: BooksSetup, opts?: Opts): Promise<BooksResult<z.infer<typeof linkSchema>>> {
  return withPass(who, { what: "link", method: "PUT", path: companyPath(who), body: { mode: "create", ...setup } }, linkSchema, opts);
}

export function unlinkBooks(who: PassFor, opts?: Opts): Promise<BooksResult<unknown>> {
  return withPass(who, { what: "unlink", method: "DELETE", path: companyPath(who) }, z.unknown(), opts);
}

export function openSession(who: PassFor, opts?: Opts): Promise<BooksResult<BooksSession>> {
  return withPass(who, { what: "session", method: "POST", path: "/v1/link/session" }, sessionSchema, opts);
}

/** Records that the person agreed to MyCA's privacy notice. The session token lives only for this call. */
export async function giveConsent(who: PassFor, consent: { document: string; version: string; adult: true }, opts: Opts = {}): Promise<BooksResult<unknown>> {
  const session = await openSession(who, opts);
  if (!session.ok) return session;
  const r = await call("consent", "POST", "/v1/me/consent", `Bearer ${session.data.accessToken}`, consent, z.unknown(), opts);
  if (r.ok) return r;
  return { ok: false, error: r.error === "BAD_PASS" ? "DENIED" : r.error === "REFUSED" ? "UNAVAILABLE" : r.error };
}

/** Ends a person's MyCA sessions for one company, when they are removed or lose access here. */
export async function revokePerson(p: { person: PassPerson; company: string }, opts?: Opts): Promise<BooksResult<unknown>> {
  await forgetSessions(p.person.userId, p.company);
  return withPass({ ...p, role: "none" }, { what: "revoke", method: "POST", path: "/v1/link/revoke" }, z.unknown(), opts);
}
