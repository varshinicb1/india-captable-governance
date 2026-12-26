import type { ReactNode } from "react";
import type { BooksAccess } from "@/lib/books/access";
import type { BooksFailure, BooksResult, PassFor } from "@/lib/books/client";
import { mycaNotice } from "@/lib/books/config";
import { loadBooks } from "@/lib/books/load";
import type { PassPerson } from "@/lib/books/pass";
import { BooksNotReady, Header, Message } from "./books-screens";

export interface Opened {
  access: BooksAccess;
  person: PassPerson;
}

/** MyCA's own reason when it won't show something to this person. */
export function Refused({ access, title, failed, backHref }: { access: BooksAccess; title: string; failed: BooksFailure; backHref: string }) {
  return (
    <Message access={access} title={title}>
      <p className="text-[15px] text-fg-secondary">{failed.message ? `MyCA says: ${failed.message}` : "MyCA didn't open this for you. An owner or your accountant may be able to."}</p>
      <a href={backHref} className="btn btn-secondary mt-5">Back to Books</a>
    </Message>
  );
}

/** Asks for the books' state and one page's figures together, then shows the page, or why it can't. */
export async function DailyPage<T>({ books: { access, person }, href, title, line, action, nav, load, children }: {
  books: Opened;
  href: string;
  title: string;
  line?: string;
  action?: ReactNode;
  nav?: ReactNode;
  load: (who: PassFor) => Promise<BooksResult<T>>;
  children: (data: T) => ReactNode;
}) {
  const notReady = (state: "not_linked" | "consent" | "busy" | "down") => <BooksNotReady access={access} state={state} notice={mycaNotice()} retryHref={href} />;
  if (!access.linked) return notReady("not_linked");
  const [books, r] = await Promise.all([loadBooks(access, person), load({ person, company: access.startupId, role: access.role })]);
  if (books.state !== "ready") return notReady(books.state);
  if (!r.ok) {
    if (r.error === "REFUSED") return <Refused access={access} title={title} failed={r} backHref={`/books/${access.slug}`} />;
    return notReady(r.error === "CONSENT_REQUIRED" ? "consent" : r.error === "BUSY" ? "busy" : r.error === "COMPANY_NOT_LINKED" ? "not_linked" : "down");
  }
  return (
    <div className="page space-y-6">
      <Header context={access.name} title={title} line={line} mode={books.overview.providerMode} action={action} />
      {nav}
      {children(r.data)}
    </div>
  );
}
