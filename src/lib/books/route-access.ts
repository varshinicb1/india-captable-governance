import { NextResponse } from "next/server";
import { requirePermission, type AccessContext } from "@/lib/access/guard";
import { enforceSameOrigin } from "@/lib/billing/core";
import { checkRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { getBooksAccess, passPerson, type BooksAccess } from "./access";
import type { BooksError, BooksFailure, PassFor } from "./client";
import { refusedField, refusedReason } from "./setup";

const PER_MINUTE = 120;

/** Who may call a books route. Switched off, no pass for this role, or another firm's company all read "not found". */
export async function requireBooks(
  req: Request,
  slug: string,
  perm: "company:read" | "ops:write" = "company:read",
): Promise<{ ok: true; ctx: AccessContext; access: BooksAccess; who: PassFor } | { ok: false; response: NextResponse }> {
  const guard = enforceSameOrigin(req);
  if (!guard.ok) return { ok: false, response: NextResponse.json({ error: guard.error }, { status: guard.status }) };
  const read = await requirePermission(req, "company:read", { startupSlug: slug });
  if (!read.ok) return read;
  // By person, not by internet address: everyone in one office shares an address.
  const rate = checkRateLimit(`books:${read.ctx.userId}`, { limit: PER_MINUTE, windowMs: 60_000 });
  if (!rate.allowed) return { ok: false, response: NextResponse.json({ error: "That's a lot at once for Books. Wait a minute and try again.", code: "BUSY" }, { status: 429, headers: rateLimitHeaders(rate) }) };
  const access = await getBooksAccess(read.ctx.userId, read.ctx.startup!.id);
  if (!access) return { ok: false, response: NextResponse.json({ error: "Not found." }, { status: 404 }) };
  if (perm !== "company:read") {
    if (access.role !== "owner") {
      return { ok: false, response: NextResponse.json({ error: "Only an owner or admin can change the books connection." }, { status: 403 }) };
    }
    const write = await requirePermission(req, perm, { startupSlug: slug });
    if (!write.ok) return write;
  }
  return { ok: true, ctx: read.ctx, access, who: { person: passPerson(read.ctx), company: access.startupId, role: access.role } };
}

const REPLIES: Record<BooksError, { status: number; error: string }> = {
  ALREADY_LINKED: { status: 409, error: "These books are already connected to another company. Ask the person who set them up to disconnect them first." },
  BUSY: { status: 429, error: "Too many tries just now. Try again in a minute." },
  COMPANY_NOT_LINKED: { status: 409, error: "This company's books aren't connected yet." },
  NEEDS_TWO_STEP: { status: 403, error: "Set up two-step sign-in to open Books." },
  DENIED: { status: 403, error: "Books refused access, so nothing was changed. Ask Stakethread support to check this company's connection." },
  CONSENT_REQUIRED: { status: 409, error: "Read MyCA's privacy notice and tick the box first." },
  REFUSED: { status: 400, error: refusedReason() },
  UNAVAILABLE: { status: 502, error: "Books can't open right now. Nothing was changed here. Try again in a few minutes." },
};

export function booksErrorResponse(failed: BooksFailure): NextResponse {
  const r = REPLIES[failed.error];
  if (failed.error !== "REFUSED") return NextResponse.json({ error: r.error, code: failed.error }, { status: r.status });
  return NextResponse.json({ error: refusedReason(failed.code, failed.message), code: failed.error, details: refusedField(failed.code) }, { status: r.status });
}

/** For the refusals MyCA sends as a code alone. */
const IN_WORDS: Record<string, string> = {
  DRAFTS_FULL: "This company already has 200 saved drafts. Post or drop some first.",
  IMPORT_NEEDS_UPLOAD: "Add the statement file first.",
  NOT_PROPOSABLE: "Books can't save this kind of entry for later.",
};

/** The same for a change to the books, where a refusal is MyCA's own reason and never about the setup answers. */
export function changeErrorResponse(failed: BooksFailure): NextResponse {
  if (failed.error !== "REFUSED") return booksErrorResponse(failed);
  const known = failed.code && Object.hasOwn(IN_WORDS, failed.code) ? IN_WORDS[failed.code] : undefined;
  const error = known ? known : failed.message ? `Books didn't accept this. It says: ${failed.message}` : "Books didn't accept this. Check the details and try again.";
  return NextResponse.json({ error, code: failed.error }, { status: failed.status ?? 400 });
}

export const noticeMissing = () =>
  NextResponse.json({ error: "Books aren't ready to connect yet: MyCA's privacy notice hasn't been set up." }, { status: 503 });
