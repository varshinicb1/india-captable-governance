import type { BooksAccess } from "./access";
import { fetchOverview, type BooksError, type BooksOverview } from "./client";
import type { PassPerson } from "./pass";

/** What a books screen can be in. Only "ready" carries figures, and they are MyCA's own. */
export type BooksState =
  | { state: "not_linked" }
  | { state: "consent" }
  | { state: "two_step" }
  | { state: "refused" }
  | { state: "busy" }
  | { state: "down" }
  | { state: "ready"; overview: BooksOverview };

export async function loadBooks(access: BooksAccess, person: PassPerson): Promise<BooksState> {
  if (!access.linked) return { state: "not_linked" };
  const r = await fetchOverview({ person, company: access.startupId, role: access.role });
  if (r.ok) return { state: "ready", overview: r.data };
  return { state: notReady(r.error) };
}

/** What stands between the person and the books, from the answer that came instead of them. */
export function notReady(error: BooksError): Exclude<BooksState["state"], "ready"> {
  if (error === "COMPANY_NOT_LINKED") return "not_linked";
  if (error === "CONSENT_REQUIRED") return "consent";
  if (error === "NEEDS_TWO_STEP") return "two_step";
  if (error === "DENIED") return "refused";
  return error === "BUSY" ? "busy" : "down";
}
