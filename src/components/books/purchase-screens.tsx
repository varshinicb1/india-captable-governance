import Link from "next/link";
import type { Answer } from "@/lib/books/answers";
import { day, plural, rupees } from "@/lib/books/format";
import { inWords, List, More, parts, Row, textLink } from "./daily-parts";
import { DownloadButton } from "./download-button";

export const PURCHASE_PARTS = [
  { key: "bills", label: "Bills" },
  { key: "expenses", label: "Expenses" },
  { key: "suppliers", label: "Suppliers" },
] as const;
export type PurchasePart = (typeof PURCHASE_PARTS)[number]["key"];

const entry = (slug: string, change: string, id?: string) => `/books/${slug}/entry/${change}${id ? `?for=${encodeURIComponent(id)}` : ""}`;

export function PurchaseAction({ slug, part }: { slug: string; part: PurchasePart }) {
  const expense = part === "expenses";
  return <Link href={entry(slug, expense ? "post_expense" : "create_purchase")} className="btn btn-primary self-start lg:self-end">{expense ? "New expense" : "New bill"}</Link>;
}

export function Bills({ slug, bills, next, dues }: { slug: string; dues: Answer<"supplier_dues"> | null } & Answer<"list_bills">) {
  const late = dues?.msme && dues.msme.overdue > 0 ? dues.msme : null;
  return (
    <div className="space-y-4">
      {late && (
        <p className="text-[14px] text-fg-secondary">
          {plural(late.overdue, "bill")} from small suppliers (MSME) {late.overdue === 1 ? "is" : "are"} past the time the law allows: {rupees(late.overdueOutstanding)}.
          {late.unreviewed && " A CA hasn't reviewed this rule yet."}
        </p>
      )}
      <List empty="No bills yet. Add the first one from a supplier." foot={<More href={next && `/books/${slug}/purchases?after=${encodeURIComponent(next)}`} />}>
        {bills.map((b) => (
          <Row
            key={b.id}
            title={b.partyName || b.id}
            sub={parts(`Bill ${b.supplierInvoiceNo || b.id}`, day(b.date, true), b.dueDate && `due ${day(b.dueDate)}`, b.documentSha256 ? "paper attached" : "no paper attached")}
            amount={rupees(b.total)}
            amountNote={b.outstanding > 0 ? `${rupees(b.outstanding)} left to pay` : inWords(b.state)}
            actions={
                <>
                  {b.outstanding > 0 && <Link href={entry(slug, "record_payment", b.id)} className={textLink}>Record a payment</Link>}
                  {!b.documentSha256 && <Link href={entry(slug, "attach_document", b.id)} className={textLink}>Attach the bill</Link>}
                  {b.documentSha256 && <DownloadButton slug={slug} query={`file=paper&for=${b.documentSha256}`} className={textLink}>Get the paper</DownloadButton>}
                </>
            }
          />
        ))}
      </List>
    </div>
  );
}

export function Expenses({ rows }: { rows: Answer<"list_expenses"> }) {
  return (
    <List empty="No expenses yet.">
      {[...rows].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).map((e) => (
        <Row key={e.id} title={e.description || e.id} sub={parts(e.payee, e.headName, day(e.date, true))} amount={rupees(e.amount)} amountNote={e.mode && `Paid by ${e.mode}`} />
      ))}
    </List>
  );
}

export function Suppliers({ slug, parties, next }: { slug: string } & Answer<"list_parties">) {
  return (
    <List empty="No suppliers yet. They appear with their first bill." foot={<More href={next && `/books/${slug}/purchases?show=suppliers&after=${encodeURIComponent(next)}`} />}>
      {parties.map((p) => (
        <Row key={p.accountId} title={p.name} sub={p.gstin ? `GSTIN ${p.gstin}` : "No GSTIN"} actions={<Link href={entry(slug, "create_purchase", p.accountId)} className={textLink}>New bill</Link>} />
      ))}
    </List>
  );
}
