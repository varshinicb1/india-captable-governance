import { getLinkByToken, linkState } from "@/lib/queries";

export type ActiveShare = NonNullable<Awaited<ReturnType<typeof getLinkByToken>>>;

/**
 * Loads a share link by its token and returns it only while it is active (not expired, not revoked).
 * The token is the recipient's only credential, so every recipient-side route goes through here.
 */
export async function activeShare(token: string): Promise<ActiveShare | null> {
  const data = await getLinkByToken(token);
  if (!data || linkState(data.link) !== "active") return null;
  return data;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Types a browser can show inline safely (no HTML or SVG, which could run script on our origin). */
export function isInlineViewable(mime: string): boolean {
  return mime === "application/pdf" || /^image\/(png|jpeg|gif|webp)$/.test(mime) || mime === "text/plain";
}
