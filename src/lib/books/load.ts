import type { BooksAccess } from "./access";
import { fetchOverview, type BooksOverview } from "./client";
import type { PassPerson } from "./pass";

/** What a books screen can be in. Only "ready" carries figures, and they are MyCA's own. */
export type BooksState =
  | { state: "not_linked" }
  | { state: "consent" }
  | { state: "busy" }
  | { state: "down" }
  | { state: "ready"; overview: BooksOverview };

export async function loadBooks(access: BooksAccess, person: PassPerson): Promise<BooksState> {
  if (!access.linked) return { state: "not_linked" };
  const r = await fetchOverview({ person, company: access.startupId, role: access.role });
  if (r.ok) return { state: "ready", overview: r.data };
  if (r.error === "COMPANY_NOT_LINKED") return { state: "not_linked" };
  if (r.error === "CONSENT_REQUIRED") return { state: "consent" };
  return { state: r.error === "BUSY" ? "busy" : "down" };
}
