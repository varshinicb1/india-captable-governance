import Link from "next/link";
import type { ReactNode } from "react";
import type { BooksAccess } from "@/lib/books/access";
import type { BooksDeadline, BooksOverview } from "@/lib/books/client";
import type { BooksState } from "@/lib/books/load";
import { isGst, monthName, openDates, taxKind } from "@/lib/books/today";
import { twoStepHref } from "@/lib/books/two-step";
import { fmtMoney } from "@/lib/ops/templates";
import { ConsentForm } from "./consent-form";
import { TestModeLine } from "./test-mode-line";

/**
 * The Books screens. Every figure is MyCA's own, printed as it came: nothing is added up or worked out here.
 */

const day = (iso: string, year = false) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const periodTitle = (period: string) => (monthName(period) === period ? period : `${monthName(period)} ${period.slice(0, 4)}`);

function Header({ context, title, line, mode }: { context: string; title: string; line?: string; mode?: string | null }) {
  return (
    <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
      <div className="min-w-0 max-w-2xl">
        <p className="eyebrow">{context}</p>
        <h1 className="page-title mt-1 text-fg">{title}</h1>
        {line && <p className="mt-2 text-[15px] text-fg-secondary">{line}</p>}
      </div>
      <TestModeLine mode={mode} className="lg:pb-1" />
    </header>
  );
}

function Message({ access, title, children }: { access: BooksAccess; title: string; children: ReactNode }) {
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
      <Message access={access} title="Set up two-step sign-in to open Books">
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

function Figure({ label, value, children, href }: { label: string; value: string; children: ReactNode; href?: string }) {
  const body = (
    <>
      <p className="text-[13px] font-medium text-fg-muted">{label}</p>
      <p className="mt-1.5 font-num text-[24px] font-semibold tracking-[-0.03em] text-fg">{value}</p>
      <div className="mt-1 text-[13px] text-fg-secondary">{children}</div>
    </>
  );
  return href ? <Link href={href} className="surface-card block p-5">{body}</Link> : <section className="surface-card p-5">{body}</section>;
}

const RETURN_HELP: Partial<Record<string, string>> = { gstr1: "The list of your sales", gstr3b: "The summary and the payment", cmp08: "The quarterly payment", pmt06: "The monthly payment" };
const FIRST_DATES = 5;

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
        const help = RETURN_HELP[taxKind(d.returnType) ?? ""];
        const late = d.dueDate < asOf.slice(0, 10);
        return (
          <li key={`${d.returnType}:${d.period}`} className="flex items-baseline justify-between gap-4 border-t border-line py-3 text-[14px]">
            <span className="min-w-0">
              <span className="font-medium text-fg">{d.returnLabel || d.returnType} for {monthName(d.period)}</span>
              {help && <span className="block text-[13px] text-fg-muted">{help}</span>}
            </span>
            <span className={`shrink-0 font-num ${late ? "font-medium text-late" : "text-fg-secondary"}`}>{late ? `Was due ${day(d.dueDate)}` : day(d.dueDate)}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function BooksOverviewScreen({ access, books }: { access: BooksAccess; books: BooksOverview }) {
  const { bank, receivable, payable, gst } = books;
  const dates = openDates(books);
  const gstDue = gst && dates.find((d) => taxKind(d.returnType) === "gstr3b" && d.period === gst.period)?.dueDate;
  return (
    <div className="page space-y-6">
      <Header
        context={access.name}
        title={bank ? `${fmtMoney(bank.amount)} in the bank` : "Nothing recorded in the bank yet"}
        line={`${bank?.source === "recorded" ? "From what's recorded in your books" : "From your books"}, ${day(books.asOf, true)}`}
        mode={books.providerMode}
      />
      {!books.setupComplete && <SetupStrip access={access} />}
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
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="surface-card p-5 sm:p-6">
          <h2 className="section-title">Return dates</h2>
          {dates.length > 0 ? <Dates rows={dates} asOf={books.asOf} /> : <p className="mt-2 text-[14px] text-fg-muted">{books.deadlines.length > 0 ? "Nothing is waiting to be filed." : "No return dates from your books yet."}</p>}
        </section>
        <section className="surface-card p-5 sm:p-6">
          <h2 className="section-title">In your books</h2>
          <p className="mt-2 text-[14px] text-fg-secondary">
            {books.toSort ? `${plural(books.toSort, "invoice")} held back in the GST review. The GST here can change once ${books.toSort === 1 ? "it is" : "they are"} sorted.` : "No invoices are held back in the GST review."}
          </p>
          {books.unreviewedRules && <p className="mt-3 text-[14px] text-fg-secondary">Some of the tax rules are still waiting for a CA&apos;s review.</p>}
          {access.role === "owner" && (
            <Link href={`/books/${access.slug}/connect`} className="mt-4 inline-block text-[14px] font-medium text-fg underline underline-offset-4">Books setup</Link>
          )}
        </section>
      </div>
    </div>
  );
}

export function BooksGstScreen({ access, books }: { access: BooksAccess; books: BooksOverview }) {
  const { gst } = books;
  const dates = openDates(books).filter((d) => isGst(taxKind(d.returnType)));
  const context = books.gstin ? `${access.name}, GSTIN ${books.gstin}` : access.name;
  return (
    <div className="page space-y-6">
      <Header
        context={context}
        title={gst ? `GST for ${periodTitle(gst.period)}` : "GST"}
        line={gst ? `Worked out from your invoices and bills. ${gst.approved ? "Your CA has approved it." : "Your CA approves it before anything is filed."}` : "Nothing has been worked out from your books yet."}
        mode={books.providerMode}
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
          <section className="surface-card p-5 sm:p-6">
            <h2 className="section-title">{new Set(dates.map((d) => taxKind(d.returnType))).size === 2 && dates.length === 2 ? "Two returns, two dates" : "Return dates"}</h2>
            {dates.length > 0 ? <Dates rows={dates} asOf={books.asOf} /> : <p className="mt-2 text-[14px] text-fg-muted">No GST return dates from your books yet.</p>}
          </section>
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
