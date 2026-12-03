/**
 * Shared secret for the daily reminder job: SHA-256 of a fixed label and SESSION_SECRET.
 * The Worker's scheduled handler computes the same value, so no extra secret has to be set.
 */
export async function cronToken(sessionSecret: string | undefined): Promise<string | null> {
  if (!sessionSecret || sessionSecret.length < 16) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`notifications-cron:${sessionSecret}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
