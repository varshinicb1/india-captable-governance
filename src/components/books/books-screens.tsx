import Link from "next/link";
import type { ReactNode } from "react";
import type { BooksAccess } from "@/lib/books/access";
import type { BooksDeadline, BooksOverview } from "@/lib/books/client";
import type { BooksState } from "@/lib/books/load";
import { day, plural } from "@/lib/books/format";
import { monthName, plainReturn, taxKind } from "@/lib/books/returns";
import { hasNoGst, isGst, openDates } from "@/lib/books/today";
import { twoStepHref } from "@/lib/books/two-step";
import { fmtMoney } from "@/lib/ops/templates";
import { ConsentForm } from "./consent-form";
import { GstTab } from "./gst-tab";

/**
 * The Books screens. Every figure is MyCA's own, printed as it came: nothing is added up or worked out here.
 */

const periodTitle = (period: string) => (monthName(period) === period ? period : `${monthName(period)} ${period.slice(0, 4)}`);

export function Header({ context, title, line, mode, action }: { context: string; title: ReactNode; line?: string; mode?: string | null; action?: ReactNode }) {
  return (
    <header className="max-w-2xl">
      <p className="eyebrow">{context}</p>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="page-title text-fg">{title}</h1>
        {/* Said on every screen with tax on it, unless MyCA says outright that it files for real. */}
        {mode !== undefined && mode !== "live" && (
          <span className="text-[13px] font-medium text-due">Test mode<span className="sr-only">: nothing is filed with the government yet</span></span>
        )}
      </div>
      {line && <p className="mt-2 text-[15px] text-fg-secondary">{line}</p>}
      {action && <div className="mt-4">{action}</div>}
    </header>
  );
}

export function Message({ access, title, children }: { access: BooksAccess; title: ReactNode; children: ReactNode }) {
  return (
    <div className="page space-y-6">
      <Header context={access.name} title={title} />
      <section className="surface-card max-w-2xl p-5 sm:p-6">{children}</section>
    </div>
  );
}

/** Everything that can stand between a person and their books. Only this section says so; other pages carry on. */
export function BooksNotReady({ access, state, notice, retryHref }: {
  access: BooksAccess;
  state: Exclude<BooksState["state"], "ready">;
  notice: { url: string } | null;
  retryHref: string;
}) {
  const text = "text-[15px] text-fg-secondary";
  if (state === "not_linked" && access.role === "owner") {
    return (
      <Message access={access} title="Add books">
        <p className={text}>
          Keep the bank, invoices, bills and GST for {access.name} next to its cap table. You see the
          tax worked out from them, with the dates to pay.
        </p>
        <Link href={`/books/${access.slug}/connect`} className="btn btn-primary mt-5">Add books</Link>
      </Message>
    );
  }
  if (state === "not_linked") {
    return (
      <Message access={access} title="Books not connected">
        <p className={text}>An owner or admin of {access.name} can add books. They will show up here once that is done.</p>
      </Message>
    );
  }
  if (state === "consent") {
    return (
      <Message access={access} title="Before you open the books">
        {notice ? (
          <ConsentForm slug={access.slug} noticeUrl={notice.url} />
        ) : (
          <p className={text}>You need to agree to MyCA&apos;s privacy notice first, and the notice hasn&apos;t been set up yet.</p>
        )}
      </Message>
    );
  }
  if (state === "two_step") {
    return (
      <Message access={access} title={<>Set up two-step <span className="whitespace-nowrap">sign-in</span> to open Books</>}>
        <p className={text}>Books hold bank and tax details, so they ask for a code from your phone as well as your password. You come straight back here after.</p>
        <Link href={twoStepHref(retryHref)} className="btn btn-primary mt-5">Set up two-step sign-in</Link>
      </Message>
    );
  }
  if (state === "refused") {
    return (
      <Message access={access} title="Books refused access">
        <p className={text}>You weren&apos;t let in to the books of {access.name}. Ask an owner or admin to check your role. If you are the owner, ask Stakethread support.</p>
        <a href={retryHref} className="btn btn-secondary mt-5">Try again</a>
      </Message>
    );
  }
  return (
    <Message access={access} title={state === "busy" ? "Try again in a minute" : "Books can't open right now"}>
      <p className={text}>
        {state === "busy" ? "The books were opened too many times just now." : "Books isn't answering. Your books are safe, and everything else in Stakethread works as usual."}
      </p>
      <a href={retryHref} className="btn btn-secondary mt-5">Try again</a>
    </Message>
  );
}

function SetupStrip({ access }: { access: BooksAccess }) {
  return (
    <section className="surface-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="min-w-0">
        <h2 className="section-title">Setup isn&apos;t finished</h2>
        <p className="mt-1 text-[14px] text-fg-secondary">
          Until it is, Today keeps showing Stakethread&apos;s own GST, TDS and PF dates.
          {access.role !== "owner" && " An owner or admin can finish it."}
        </p>
      </div>
      {access.role === "owner" && <Link href={`/books/${access.slug}/connect`} className="btn btn-primary shrink-0">Finish setup</Link>}
    </section>
  );
}

export function Figure({ label, value, children, href }: { label: string; value: string; children: ReactNode; href?: string }) {
  const body = (
    <>
      <p className="text-[13px] font-medium text-fg-muted">{label}</p>
      <p className="mt-1.5 font-num text-[24px] font-semibold tracking-[-0.03em] text-fg">{value}</p>
      <div className="mt-1 text-[13px] text-fg-secondary">{children}</div>
    </>
  );
  return href ? <Link href={href} className="surface-card block p-5">{body}</Link> : <section className="surface-card p-5">{body}</section>;
}

const FIRST_DATES = 5;

/** Dates live in Deadlines. Someone who can't open that page for this company sees them here instead. */
function ReturnDates({ rows, asOf, href, empty }: { rows: BooksDeadline[]; asOf: string; href: string | null; empty: string | null }) {
  if (rows.length === 0 && !empty) return null;
  return (
    <section className="surface-card p-5 sm:p-6">
      <h2 className="section-title">Return dates</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-[14px] text-fg-muted">{empty}</p>
      ) : href ? (
        <>
          <p className="mt-2 text-[14px] text-fg-secondary">{plural(rows.length, "return")} waiting to be filed.</p>
          <Link href={href} className="mt-3 inline-block text-[14px] font-medium text-fg underline underline-offset-4">See the dates in Deadlines</Link>
        </>
      ) : (
        <Dates rows={rows} asOf={asOf} />
      )}
    </section>
  );
}

/** The next few dates, late ones first, with the rest one tap away. */
function Dates({ rows, asOf }: { rows: BooksDeadline[]; asOf: string }) {
  const later = rows.slice(FIRST_DATES);
  return (
    <div className="mt-3">
      <DateRows rows={rows.slice(0, FIRST_DATES)} asOf={asOf} />
      {later.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center border-t border-line text-[14px] font-medium text-fg underline underline-offset-4">
            {plural(later.length, "later date")}
          </summary>
          <DateRows rows={later} asOf={asOf} />
        </details>
      )}
    </div>
  );
}

function DateRows({ rows, asOf }: { rows: BooksDeadline[]; asOf: string }) {
  return (
    <ul>
      {rows.map((d) => {
        const late = d.dueDate < asOf.slice(0, 10);
        return (
          <li key={`${d.returnType}:${d.period}`} className="flex items-baseline justify-between gap-4 border-t border-line py-3 text-[14px]">
            <span className="min-w-0 font-medium text-fg">{plainReturn(d)}</span>
            <span className={`shrink-0 font-num ${late ? "font-medium text-late" : "text-fg-secondary"}`}>{late ? `Was due ${day(d.dueDate)}` : day(d.dueDate)}</span>
          </li>
        );
      })}
    </ul>
  );
}

type Screen = { access: BooksAccess; books: BooksOverview; /** This company's Deadlines page, when this person can open it. */ datesHref: string | null };

/** Nothing has happened in these books yet. */
const isNew = ({ bank, receivable, payable, gst }: BooksOverview) =>
  !bank?.amount && !receivable?.count && !payable?.count && !gst?.outputTax && !gst?.inputCredit && !gst?.toPay;

export function BooksOverviewScreen({ access, books, datesHref }: Screen) {
  const { bank, receivable, payable, gst } = books;
  const dates = openDates(books);
  const gstDue = gst && dates.find((d) => taxKind(d.returnType) === "gstr3b" && d.period === gst.period)?.dueDate;
  const fresh = isNew(books);
  return (
    <div className="page space-y-6">
      <GstTab slug={access.slug} registered={!hasNoGst(books)} />
      <Header
        context={access.name}
        title={fresh ? "Your books are ready" : bank ? `${fmtMoney(bank.amount)} in the bank` : "Nothing recorded in the bank yet"}
        line={fresh ? undefined : `${bank?.source === "recorded" ? "From what's recorded in your books" : "From your books"}, ${day(books.asOf, true)}`}
        mode={books.providerMode ?? null}
      />
      {!books.setupComplete && <SetupStrip access={access} />}
      {fresh ? (
        <section className="surface-card max-w-2xl p-5 sm:p-6">
          <h2 className="section-title">Record your first sale</h2>
          <p className="mt-2 text-[15px] text-fg-secondary">
            What customers owe, your bills and the tax show up here from the first entry.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href={`/books/${access.slug}/entry/create_invoice`} className="btn btn-primary">Record a sale</Link>
            <Link href={`/books/${access.slug}/entry/import_bank`} className="inline-flex min-h-11 items-center text-[14px] font-medium text-fg underline underline-offset-4">Bring your bank statement</Link>
          </div>
        </section>
      ) : (
        <div className={`grid gap-4 ${gst ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
          <Figure label="Customers owe you" value={receivable ? fmtMoney(receivable.total) : "Not recorded"}>
            {receivable && plural(receivable.count, "invoice")}
            {receivable && receivable.overdueCount > 0 && (
              <span className="font-medium text-late">, {receivable.overdueCount} late ({fmtMoney(receivable.overdueTotal)})</span>
            )}
          </Figure>
          <Figure label="You owe" value={payable ? fmtMoney(payable.total) : "Not recorded"}>{payable && plural(payable.count, "supplier")}</Figure>
          {gst && (
            <Figure label={`GST for ${monthName(gst.period)}`} value={fmtMoney(gst.toPay)} href={`/books/${access.slug}/gst`}>
              {!gstDue && "To pay"}
              {gstDue && (gstDue < books.asOf.slice(0, 10) ? <span className="font-medium text-late">Was due {day(gstDue)}</span> : `To pay by ${day(gstDue)}`)}
            </Figure>
          )}
        </div>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ReturnDates rows={dates} asOf={books.asOf} href={datesHref} empty={fresh || hasNoGst(books) ? null : books.deadlines.length > 0 ? "Nothing is waiting to be filed." : "No return dates from your books yet."} />
        {!fresh && (!hasNoGst(books) || books.unreviewedRules) && (
          <section className="surface-card p-5 sm:p-6">
            <h2 className="section-title">In your books</h2>
            {!hasNoGst(books) && <p className="mt-2 text-[14px] text-fg-secondary">
              {books.toSort ? `${plural(books.toSort, "invoice")} held back in the GST review. The GST here can change once ${books.toSort === 1 ? "it is" : "they are"} sorted.` : "No invoices are held back in the GST review."}
            </p>}
            {books.unreviewedRules && <p className="mt-3 text-[14px] text-fg-secondary">Some of the tax rules are still waiting for a CA&apos;s review.</p>}
          </section>
        )}
      </div>
      {access.role === "owner" && (
        <Link href={`/books/${access.slug}/connect`} className="inline-block text-[14px] font-medium text-fg underline underline-offset-4">Books setup</Link>
      )}
    </div>
  );
}

export function BooksGstScreen({ access, books, datesHref }: Screen) {
  const { gst } = books;
  const context = books.gstin ? `${access.name}, GSTIN ${books.gstin}` : access.name;
  if (hasNoGst(books)) {
    return (
      <Message access={access} title="No GST number">
        <GstTab slug={access.slug} registered={false} />
        <p className="text-[15px] text-fg-secondary">
          {access.name} isn&apos;t registered for GST in its books, so there is no GST to work out or file.
        </p>
        {access.role === "owner" && <Link href={`/books/${access.slug}/connect`} className="btn btn-secondary mt-5">Add a GST number</Link>}
      </Message>
    );
  }
  return (
    <div className="page space-y-6">
      <GstTab slug={access.slug} registered />
      <Header
        context={context}
        title={gst ? `GST for ${periodTitle(gst.period)}` : "GST"}
        line={gst ? `Worked out from your invoices and bills. ${gst.approved ? "Your CA has approved it." : "Your CA approves it before anything is filed."}` : "Nothing has been worked out from your books yet."}
        mode={books.providerMode ?? null}
      />
      {!books.setupComplete && <SetupStrip access={access} />}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        {gst && (
          <section className="surface-card p-5 sm:p-6">
            <h2 className="section-title">What you owe</h2>
            <dl className="mt-3 text-[15px]">
              <div className="flex items-baseline justify-between gap-4 border-t border-line py-3">
                <dt className="text-fg-secondary">Tax on sales</dt>
                <dd className="font-num text-fg">{fmtMoney(gst.outputTax)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t border-line py-3">
                <dt className="text-fg-secondary">Credit on bills</dt>
                <dd className="font-num text-fg">{fmtMoney(gst.inputCredit)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t border-line-strong pt-4">
                <dt className="font-semibold text-fg">To pay in cash</dt>
                <dd className="font-num text-[20px] font-semibold text-fg">{fmtMoney(gst.toPay)}</dd>
              </div>
            </dl>
          </section>
        )}
        <div className="grid gap-4">
          {gst && !gst.twoBLoaded && (
            <section className="surface-card p-5 sm:p-6">
              <h2 className="section-title">Before you file</h2>
              <p className="mt-2 text-[14px] text-fg-secondary">
                Your credit isn&apos;t checked against GSTR-2B yet. It drops if a supplier hasn&apos;t filed.
              </p>
            </section>
          )}
          <ReturnDates rows={openDates(books).filter((d) => isGst(taxKind(d.returnType)))} asOf={books.asOf} href={datesHref} empty="No GST return dates from your books yet." />
        </div>
      </div>
    </div>
  );
}

/** The page's frame, up at once: whose books and which page. Only the figures wait. */
export function BooksLoading({ access, title }: { access: Pick<BooksAccess, "name">; title: string }) {
  return (
    <div className="page space-y-6">
      <Header context={access.name} title={title} />
      <section className="surface-card p-5 sm:p-6" role="status">
        <p className="text-[15px] text-fg-muted">Opening the books…</p>
      </section>
    </div>
  );
}
