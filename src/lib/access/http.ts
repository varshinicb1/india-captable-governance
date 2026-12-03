import { NextResponse } from "next/server";
import type { z } from "zod";
import { logger } from "@/lib/logger";
import { buildSessionCookie, createUserSession } from "@/lib/security/auth";
import type { UserRow } from "./accounts";

/** Parses a JSON body against a schema. Returns a 400 response instead of throwing. */
export async function parseJson<T extends z.ZodTypeAny>(
  req: Request,
  schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Request body must be JSON." }, { status: 400 }) };
  }
  const parsed = schema.safeParse(body);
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
export function serverError(err: unknown, context: string): NextResponse {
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
