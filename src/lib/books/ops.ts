import { resolveCompany } from "@/lib/ops/company-link";
import { getBooksAccess } from "./access";
import { getBooksLink } from "./store";

/** Whether an operations profile (company_letterheads.id) belongs to a company whose books are connected. */
export async function opsCompanyHasBooks(opsCompanyId: string): Promise<boolean> {
  const { startupId } = await resolveCompany(opsCompanyId);
  return startupId !== null && (await getBooksLink(startupId)).status === "linked";
}

/** Where this person finds the company's books now, for the old read-only pages. Null when they can't open them. */
export async function booksHrefFor(userId: string, opsCompanyId: string, page: "" | "/sales"): Promise<string | null> {
  const { startupId } = await resolveCompany(opsCompanyId);
  const access = startupId === null ? null : await getBooksAccess(userId, startupId);
  return access?.linked ? `/books/${access.slug}${page}` : null;
}
