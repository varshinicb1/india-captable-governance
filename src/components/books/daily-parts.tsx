import Link from "next/link";
import type { ReactNode } from "react";

/** The few pieces every daily Books page is made of. Figures are printed as MyCA sent them. */

export const textLink = "inline-flex min-h-11 items-center text-[14px] font-medium text-fg underline underline-offset-4 sm:min-h-8";

/** The parts of one page. Only the open part is asked for. */
export function Parts({ base, parts, open }: { base: string; parts: ReadonlyArray<{ key: string; label: string }>; open: string }) {
  return (
    <nav aria-label="On this page" className="flex flex-wrap gap-x-5 border-b border-line">
      {parts.map((p, i) => (
        <Link
          key={p.key}
          href={i === 0 ? base : `${base}?show=${p.key}`}
          aria-current={p.key === open ? "page" : undefined}
          className={`-mb-px flex min-h-11 items-center border-b-2 text-[14px] ${p.key === open ? "border-fg font-medium text-fg" : "border-transparent text-fg-secondary hover:text-fg"}`}
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}

export function List({ title, empty, children, foot }: { title?: string; empty: string; children: ReactNode[]; foot?: ReactNode }) {
  return (
    <section className="surface-card px-5 py-2 sm:px-6">
      {title && <h2 className="section-title pb-1 pt-3">{title}</h2>}
      {children.length > 0 ? <ul className="divide-y divide-line">{children}</ul> : <p className="py-4 text-[14px] text-fg-muted">{empty}</p>}
      {foot}
    </section>
  );
}

export function Row({ title, href, sub, amount, amountNote, actions, children }: {
  title: string;
  href?: string;
  sub?: ReactNode;
  amount?: string;
  amountNote?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          {href ? (
            <Link href={href} className="-my-1 inline-flex min-h-11 items-center break-words text-[15px] font-medium text-fg underline decoration-line-strong underline-offset-4 sm:min-h-8">{title}</Link>
          ) : (
            <p className="break-words text-[15px] font-medium text-fg">{title}</p>
          )}
          {sub && <p className="mt-0.5 break-words text-[13px] text-fg-secondary">{sub}</p>}
        </div>
        {amount && (
          <div className="shrink-0 text-right">
            <p className="font-num text-[15px] font-medium text-fg">{amount}</p>
            {amountNote && <p className="mt-0.5 text-[13px] text-fg-secondary">{amountNote}</p>}
          </div>
        )}
      </div>
      {children}
      {actions && <div className="flex flex-wrap gap-x-5">{actions}</div>}
    </li>
  );
}

export function More({ href, label = "Show more" }: { href: string | null; label?: string }) {
  return href ? <Link href={href} className={textLink}>{label}</Link> : null;
}

/** "2026-12-21, due…" made of the parts that are there. */
export const parts = (...bits: Array<string | false | null | undefined>): string => bits.filter(Boolean).join(", ");

const WORDS: Record<string, string> = {
  posted: "Posted", partial: "Part paid", paid: "Paid", unpaid: "Not paid", open: "Open", overdue: "Late", cancelled: "Cancelled", credited: "Credited", invoiced: "Turned into an invoice", expired: "Expired",
  unmatched: "Not matched", matched: "Matched", booked: "Booked", ignored: "Set aside", active: "Running", stopped: "Stopped",
};
/** MyCA's word for a state, in ours. One we don't know is shown the way MyCA wrote it. */
export const inWords = (state: string): string => (Object.hasOwn(WORDS, state) ? WORDS[state]! : state.replace(/[_-]+/g, " "));
