import Link from "next/link";
import { ArrowUpRight, BookOpen } from "lucide-react";

/**
 * A quiet pointer to the sister accounting product. Bookkeeping, GST invoices and payroll are
 * deliberately not part of this app. The link is ACCOUNTING_APP in lib/site (MyCA); if it is ever
 * blank we offer a "tell me when" contact link instead of a dead button.
 */
export function AccountingUpsell({ url, name, className }: { url: string; name: string; className?: string }) {
  const appName = name.trim() || "our accounting app";
  const live = /^https:\/\//.test(url.trim());
  return (
    <aside className={`surface-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center ${className ?? ""}`}>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-surface-subtle text-fg-secondary">
        <BookOpen className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-fg">Need bookkeeping, GST invoices or payroll?</p>
        <p className="mt-0.5 text-[13px] text-fg-muted">
          This workspace keeps the secretarial side of money. For day-to-day accounts, try {appName} from the same team. Your cap table
          stays here.
        </p>
      </div>
      {live ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm shrink-0">
          Try {name.trim() || "it"}
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      ) : (
        <Link href="/contact?topic=accounting" className="btn btn-secondary btn-sm shrink-0">
          Tell me when it&apos;s ready
        </Link>
      )}
    </aside>
  );
}

/** Takes the pointer's place once books are switched on for this company: they open here instead. */
export function AddBooksCard({ slug }: { slug: string }) {
  return (
    <aside className="surface-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-surface-subtle text-fg-secondary">
        <BookOpen className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-fg">Add books</p>
        <p className="mt-0.5 text-[13px] text-fg-muted">
          See the bank, what customers owe and your GST next to the cap table. MyCA keeps the books and works out the tax.
        </p>
      </div>
      <Link href={`/books/${slug}/connect`} className="btn btn-secondary btn-sm shrink-0">Add books</Link>
    </aside>
  );
}
