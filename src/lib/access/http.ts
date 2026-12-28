import { NextResponse } from "next/server";
import type { z } from "zod";
import { logger } from "@/lib/logger";
import { readRequestBody } from "@/lib/request-body";
import { buildSessionCookie, createUserSession } from "@/lib/security/auth";
import type { UserRow } from "./accounts";

/**
 * The one way to read a JSON body. Empty, broken or null JSON and characters the database can't hold get a 400 with a
 * reason. `optional` is for routes that work without a body.
 */
export async function readJson(
  req: Request,
  opts: { optional?: boolean } = {},
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; response: NextResponse }> {
  const read = await readRequestBody(req, opts.optional);
  if ("error" in read) {
    return { ok: false, response: NextResponse.json({ error: read.error }, { status: 400, headers: { "cache-control": "no-store" } }) };
  }
  return { ok: true, body: read.body };
}

/** A 400 that names what is wrong and, in `details`, the field that holds it, so the form can mark it. */
export function refuseFields(error: z.ZodError): NextResponse {
  const details: Record<string, string[]> = {};
  for (const issue of error.issues) (details[String(issue.path.at(-1) ?? "form")] ??= []).push(issue.message);
  return NextResponse.json({ error: error.issues[0]?.message ?? "Check the form and try again.", details }, { status: 400, headers: { "cache-control": "no-store" } });
}

/** Parses a JSON body against a schema. Returns a 400 response instead of throwing. */
export async function parseJson<T extends z.ZodTypeAny>(
  req: Request,
  schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  const read = await readJson(req);
  if (!read.ok) return read;
  const parsed = schema.safeParse(read.body);
  if (!parsed.success) {
    const fieldErrors = (parsed.error as z.ZodError).flatten().fieldErrors as Record<string, string[] | undefined>;
    const first = Object.values(fieldErrors).flat().find(Boolean);
    return {
      ok: false,
      response: NextResponse.json({ error: first ?? "Please check the form and try again.", details: fieldErrors }, { status: 400 }),
    };
  }
  return { ok: true, data: parsed.data };
}

/** Logs the real error server-side and returns a generic message, so internals never reach the browser. */
/** Postgres "invalid input syntax" (22P02): a malformed id in the URL, e.g. not a UUID. That record can't exist. */
function isMalformedIdError(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && depth < 4; e = (e as { cause?: unknown }).cause, depth++) {
    if ((e as { code?: unknown }).code === "22P02") return true;
    if (e instanceof Error && /invalid input syntax for type uuid/i.test(e.message)) return true;
  }
  return false;
}

export function serverError(err: unknown, context: string): NextResponse {
  if (isMalformedIdError(err)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  logger.error(`${context} failed`, { error: err instanceof Error ? err.message : String(err) });
  return NextResponse.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
}

/** Public shape of a user. Never includes hashes, secrets or recovery codes. */
export function publicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    title: user.title,
    phone: user.phone,
    persona: user.role,
    role: user.role,
    authProvider: user.authProvider,
    avatarUrl: user.avatarUrl,
    emailVerified: Boolean(user.emailVerifiedAt),
    mfaEnabled: user.mfaEnabled,
    recoveryCodesRemaining: user.mfaRecoveryCodes?.length ?? 0,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

/** Starts a session and returns a JSON response with the session cookie set. */
export async function respondWithNewSession(
  req: Request,
  user: UserRow,
  opts: { mfaVerified: boolean; authMethod: string; body?: Record<string, unknown>; status?: number },
): Promise<NextResponse> {
  const { token } = await createUserSession({ user, mfaVerified: opts.mfaVerified, authMethod: opts.authMethod, req });
  const res = NextResponse.json({ authenticated: true, user: publicUser(user), ...(opts.body ?? {}) }, { status: opts.status ?? 200 });
  res.headers.append("set-cookie", buildSessionCookie(token));
  res.headers.set("cache-control", "no-store");
  return res;
}
