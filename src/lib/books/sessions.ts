import type { BooksSessions, Kept } from "../../../cloudflare/books-sessions";
import { logger } from "@/lib/logger";

/**
 * MyCA session tokens, held in memory only. MyCA allows 30 new sessions per person in 10 minutes, so one page and its
 * preview and confirm share a session instead of opening three. Cloudflare runs this code on several servers, each with
 * its own memory, so behind this server's own copy sits one shared object per person (cloudflare/books-sessions.ts),
 * also in memory. Nothing here is saved or logged. Who may use one is checked afresh on every request, before this.
 */

interface Held extends Kept {
  userId: string;
}
const held = new Map<string, Held>();
const MOST = 500;

export interface SessionFor {
  userId: string;
  company: string;
  role: string;
  mfa: boolean;
}
const keyOf = (s: SessionFor) => [s.userId, s.company, s.role, s.mfa].join("|");

type Shared = Pick<BooksSessions, "read" | "keep" | "forget">;
/** Asks the person's shared object. Null without one (tests, a local run) or when it fails: then this server's own memory does. */
async function shared<T>(userId: string, ask: (s: Shared) => Promise<T>): Promise<T | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const objects = (getCloudflareContext().env as { BOOKS_SESSIONS?: { getByName(name: string): Shared } }).BOOKS_SESSIONS;
    if (!objects) return null;
    return await ask(objects.getByName(userId)).catch(() => {
      logger.warn("books.shared_sessions_failed");
      return null;
    });
  } catch {
    return null;
  }
}

function remember(key: string, s: Held): void {
  if (held.size >= MOST) held.delete(held.keys().next().value!);
  held.set(key, s);
}

export async function heldSession(who: SessionFor): Promise<Pick<Held, "accessToken" | "businessId"> | null> {
  const key = keyOf(who);
  const s = held.get(key);
  if (s && s.until > Date.now()) return s;
  held.delete(key);
  const other = await shared(who.userId, (o) => o.read(key));
  if (!other || other.until <= Date.now()) return null;
  remember(key, { ...other, userId: who.userId });
  return other;
}

/** Kept until a minute before MyCA ends it. */
export async function holdSession(who: SessionFor, s: { accessToken: string; businessId: string; expiresIn: number }): Promise<void> {
  const key = keyOf(who);
  const kept: Kept = { company: who.company, accessToken: s.accessToken, businessId: s.businessId, until: Date.now() + (s.expiresIn - 60) * 1000 };
  remember(key, { ...kept, userId: who.userId });
  await shared(who.userId, (o) => o.keep(key, kept));
}

/** Drops one session MyCA has ended. A newer one, opened by another server meanwhile, stays. */
export async function dropSession(who: SessionFor, token: string): Promise<void> {
  if (held.get(keyOf(who))?.accessToken === token) held.delete(keyOf(who));
  await shared(who.userId, (o) => o.forget({ token }));
}

/** Drops one person's sessions for one company, or everything this server holds. */
export async function forgetSessions(userId?: string, company?: string): Promise<void> {
  for (const [key, s] of held) if ((!userId || s.userId === userId) && (!company || s.company === company)) held.delete(key);
  if (userId && company) await shared(userId, (o) => o.forget({ company }));
}
