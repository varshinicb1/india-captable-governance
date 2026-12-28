import { resolveCompany } from "@/lib/ops/company-link";
import { ACCOUNTING_APP } from "@/lib/site";
import { getBooksAccess, type BooksAccess } from "./access";

/** The one way from another screen into Books: open them, or start them. */
export interface BooksDoor {
  linked: boolean;
  href: string;
}

/** Null when someone else has to start them first. `page` is the Books page that does the same work, such as "/sales". */
export function doorFor(access: Pick<BooksAccess, "slug" | "role" | "linked"> | null, page = ""): BooksDoor | null {
  if (!access) return { linked: false, href: ACCOUNTING_APP.url };
  if (access.linked) return { linked: true, href: `/books/${access.slug}${page}` };
  return access.role === "owner" ? { linked: false, href: `/books/${access.slug}/connect` } : null;
}

/** The same for a company profile, only when it is certain which cap table it belongs to. */
export async function doorForProfile(userId: string, opsCompanyId: string, page = ""): Promise<BooksDoor | null> {
  const { startupId } = await resolveCompany(opsCompanyId);
  return doorFor(startupId ? await getBooksAccess(userId, startupId) : null, page);
}
