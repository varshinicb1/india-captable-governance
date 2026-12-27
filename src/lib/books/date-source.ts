import type { AccessContext } from "@/lib/access/guard";
import { getBooksAccess, passPerson, type BooksAccess } from "./access";
import { booksConfigured } from "./config";
import type { DateSource } from "./dates";
import { loadBooks } from "./load";
import { getBooksLink } from "./store";

export interface BooksDates {
  access: BooksAccess | null;
  /** What to show before the books answer. */
  first: DateSource;
  /** Asks the books. Null when there is nothing to wait for. */
  load: (() => Promise<DateSource>) | null;
}

/** Where this person's GST dates for one company come from. Never waits for the books itself. */
export async function booksDates(ctx: Pick<AccessContext, "user" | "session">, startupId: string | null): Promise<BooksDates> {
  if (!startupId || !booksConfigured()) return { access: null, first: { state: "own" }, load: null };
  const access = await getBooksAccess(ctx.user.id, startupId);
  if (!access) return { access, first: { state: (await getBooksLink(startupId)).status === "linked" ? "no_role" : "own" }, load: null };
  if (!access.linked) return { access, first: { state: "own" }, load: null };
  const load = async (): Promise<DateSource> => {
    const r = await loadBooks(access, passPerson(ctx));
    if (r.state === "ready") return { state: "books", books: r.overview, slug: access.slug, linkedOn: access.linkedOn };
    if (r.state === "not_linked") return { state: "own" };
    return { state: r.state === "consent" ? "consent" : "down" };
  };
  return { access, first: { state: "loading" }, load };
}
