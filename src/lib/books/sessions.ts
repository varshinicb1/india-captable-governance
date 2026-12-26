/**
 * MyCA session tokens, held in this server's memory only. MyCA allows 30 new sessions per person in 10 minutes, so
 * one page and its preview and confirm share a session instead of opening three. Nothing here is saved or logged.
 * Who may use one is checked afresh on every request, before this is asked.
 */

interface Held {
  userId: string;
  company: string;
  accessToken: string;
  businessId: string;
  until: number;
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

export function heldSession(who: SessionFor): Pick<Held, "accessToken" | "businessId"> | null {
  const s = held.get(keyOf(who));
  if (s && s.until > Date.now()) return s;
  held.delete(keyOf(who));
  return null;
}

/** Kept until a minute before MyCA ends it. */
export function holdSession(who: SessionFor, s: { accessToken: string; businessId: string; expiresIn: number }): void {
  if (held.size >= MOST) held.delete(held.keys().next().value!);
  held.set(keyOf(who), { userId: who.userId, company: who.company, accessToken: s.accessToken, businessId: s.businessId, until: Date.now() + (s.expiresIn - 60) * 1000 });
}

/** Drops one person's sessions for one company, or everything. */
export function forgetSessions(userId?: string, company?: string): void {
  for (const [key, s] of held) if ((!userId || s.userId === userId) && (!company || s.company === company)) held.delete(key);
}
