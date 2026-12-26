import Link from "next/link";
import { Archive } from "lucide-react";
import { AccountingUpsell } from "./accounting-upsell";

export interface RetiredRow {
  id: string;
  date: string;
  party: string;
  detail: string;
  amount: string;
  status?: string;
}

/**
 * Read-only home for records from the retired bookkeeping screens (cash, invoices, commissions).
 * Nothing was deleted: the rows are still stored and shown here, but new bookkeeping belongs in the accounting app.
 */
export function RetiredBooks({
  title,
  rows,
  capitalHref,
  accountingUrl,
  accountingName,
  booksHref = null,
}: {
  title: string;
  rows: RetiredRow[];
  capitalHref: string;
  accountingUrl: string;
  accountingName: string;
  /** Where the same work happens now, for a company with books. */
  booksHref?: string | null;
}) {
  return (
    <div className="page space-y-6">
      <header className="space-y-2 max-w-2xl">
        <p className="eyebrow">Archive</p>
        <h1 className="page-title text-fg">{title}</h1>
        <p className="text-[15px] text-fg-secondary">
          {booksHref
            ? "New entries go in Books. Your earlier records are kept below, read-only."
            : "Bookkeeping has moved out of this workspace so it can focus on equity and company secretarial work. Your earlier records are kept below, read-only."}{" "}
          For rounds, share capital, valuations and dividends, open{" "}
          <Link href={capitalHref} className="underline underline-offset-2 hover:text-fg">Capital</Link>.
        </p>
      </header>

      {booksHref ? <Link href={booksHref} className="btn btn-primary">Open Books</Link> : <AccountingUpsell url={accountingUrl} name={accountingName} />}

      <section className="surface-card rounded-2xl p-5 sm:p-6">
        <h2 className="section-title text-fg flex items-center gap-2">
          <Archive className="h-4 w-4 text-fg-muted" />
          Earlier records ({rows.length})
        </h2>
        {rows.length === 0 ? (
          <p className="mt-3 text-[14px] text-fg-muted">Nothing was recorded here, so there is nothing to keep.</p>
        ) : (
          <div className="-mx-5 mt-4 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-xs text-fg-muted">
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 font-medium">Party</th>
                  <th className="py-2 pr-4 font-medium">Detail</th>
                  <th className="py-2 pr-4 font-medium text-right">Amount</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-4 text-fg-secondary whitespace-nowrap">{r.date}</td>
                    <td className="py-2.5 pr-4 font-medium text-fg">{r.party}</td>
                    <td className="py-2.5 pr-4 text-fg-secondary">{r.detail}</td>
                    <td className="py-2.5 pr-4 text-right font-num text-fg-secondary whitespace-nowrap">{r.amount}</td>
                    <td className="py-2.5 pr-4 text-fg-muted">{r.status ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
