import Link from "next/link";
import type { Answer } from "@/lib/books/answers";
import { day, rupees } from "@/lib/books/format";
import { CopyButton } from "./copy-button";
import { inWords, List, More, parts, Row, textLink } from "./daily-parts";
import { DownloadButton } from "./download-button";

export const SALES_PARTS = [
  { key: "invoices", label: "Invoices" },
  { key: "quotes", label: "Quotes" },
  { key: "credit-notes", label: "Credit notes" },
  { key: "monthly", label: "Monthly" },
  { key: "customers", label: "Customers" },
  { key: "reminders", label: "Reminder wording" },
] as const;
export type SalesPart = (typeof SALES_PARTS)[number]["key"];

const entry = (slug: string, change: string, id?: string) => `/books/${slug}/entry/${change}${id ? `?for=${encodeURIComponent(id)}` : ""}`;
const newest = <T extends { date: string; id: string }>(rows: T[]) => [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

export function SalesAction({ slug, part }: { slug: string; part: SalesPart }) {
  if (part === "reminders" || part === "credit-notes") return null;
  const [change, label] = part === "quotes" ? ["create_quote", "New quote"] : part === "monthly" ? ["add_recurring", "New monthly invoice"] : ["create_invoice", "New invoice"];
  return <Link href={entry(slug, change!)} className="btn btn-primary self-start lg:self-end">{label}</Link>;
}

export function Invoices({ slug, rows, canSetAddress }: { slug: string; rows: Answer<"list_invoices">; canSetAddress?: boolean }) {
  return (
    <List empty="No invoices yet. The first one you post shows here." foot={canSetAddress && <Link href={entry(slug, "set_business_address")} className={textLink}>Set the address on your invoices</Link>}>
      {newest(rows).map((i) => (
        <Row key={i.id} title={i.partyName || i.id} href={`/books/${slug}/sales/invoice/${encodeURIComponent(i.id)}`} sub={parts(i.id, day(i.date, true), i.dueDate && `due ${day(i.dueDate)}`)} amount={rupees(i.total)} amountNote={inWords(i.status)} />
      ))}
    </List>
  );
}

export function Quotes({ slug, quotes }: { slug: string } & Answer<"list_quotes">) {
  return (
    <List empty="No quotes yet.">
      {newest(quotes).map((q) => (
        <Row key={q.id} title={q.partyName || q.id} href={`/books/${slug}/sales/quote/${encodeURIComponent(q.id)}`} sub={parts(q.id, day(q.date, true), q.validUntil && `valid until ${day(q.validUntil)}`)} amount={rupees(q.total)} amountNote={inWords(q.state)} />
      ))}
    </List>
  );
}

export function CreditNotes({ slug, rows }: { slug: string; rows: Answer<"list_credit_notes"> }) {
  return (
    <List empty="No credit notes. Open an invoice to make one.">
      {newest(rows).map((c) => (
        <Row
          key={c.id}
          title={c.partyName || c.id}
          sub={parts(c.id, day(c.date, true), c.reason)}
          amount={rupees(c.total)}
          actions={c.invoiceId && <Link href={`/books/${slug}/sales/invoice/${encodeURIComponent(c.invoiceId)}`} className={textLink}>Open {c.invoiceId}</Link>}
        />
      ))}
    </List>
  );
}

export function Monthly({ slug, schedules }: { slug: string } & Answer<"list_recurring">) {
  return (
    <List empty="No monthly invoices. Books can prepare the same invoice each month for you.">
      {schedules.map((s) => (
        <Row
          key={s.id}
          title={s.party || s.id}
          sub={parts(`Every ${s.every}`, s.status === "active" && s.nextDate && `next on ${day(s.nextDate, true)}`)}
          amount={rupees(s.amount)}
          amountNote={inWords(s.status)}
          actions={s.status === "active" && <Link href={entry(slug, "stop_recurring", s.id)} className={textLink}>Stop</Link>}
        >
          {s.lastError && <p className="mt-1 text-[13px] text-fg-secondary">Last time it didn&apos;t post. Books says: {s.lastError}</p>}
        </Row>
      ))}
    </List>
  );
}

export function Customers({ slug, parties, next }: { slug: string } & Answer<"list_parties">) {
  return (
    <List empty="No customers yet. They appear with their first invoice." foot={<More href={next && `/books/${slug}/sales?show=customers&after=${encodeURIComponent(next)}`} />}>
      {parties.map((p) => (
        <Row
          key={p.accountId}
          title={p.name}
          sub={p.gstin ? `GSTIN ${p.gstin}` : "No GSTIN"}
          actions={
            <>
              <Link href={entry(slug, "create_invoice", p.accountId)} className={textLink}>New invoice</Link>
              <Link href={entry(slug, "set_payment_terms", p.accountId)} className={textLink}>Payment terms</Link>
              <DownloadButton slug={slug} query={`file=customer-statement&for=${encodeURIComponent(p.accountId)}`} className={textLink}>Download statement</DownloadButton>
            </>
          }
        />
      ))}
    </List>
  );
}

const pick = (row: Record<string, unknown>, names: string[]) => names.map((n) => row[n]).find((v): v is string => typeof v === "string" && v.trim() !== "");

/** MyCA writes the words; the person copies and sends them. Nothing is sent from here. */
export function ReminderWording({ customers }: Answer<"collection_drafts">) {
  const rows = customers.flatMap((c) => {
    const name = pick(c, ["partyName", "customer", "name", "party"]);
    return name ? [{ name, words: pick(c, ["message", "text", "wording", "draft"]) }] : [];
  });
  return (
    <List
      empty={customers.length > 0 ? "Reminders are ready, but they can't be shown here yet." : "Nobody needs a reminder right now."}
      foot={rows.length > 0 && <p className="border-t border-line py-3 text-[13px] text-fg-muted">Copy the words and send them yourself. Nothing is sent from here.</p>}
    >
      {rows.map((r, i) => (
        <Row key={`${r.name}:${i}`} title={r.name} actions={r.words && <CopyButton text={r.words} className={textLink}>Copy the words</CopyButton>}>
          <p className="mt-1 whitespace-pre-line break-words text-[14px] text-fg-secondary">{r.words ?? "No wording came for this customer."}</p>
        </Row>
      ))}
    </List>
  );
}

const MISSING: Record<string, string> = { SELLER_ADDRESS: "your address", SELLER_GSTIN: "your GSTIN", BUYER_ADDRESS: "the customer's address" };

export function PaperScreen({ slug, kind, paper, canSetAddress }: { slug: string; kind: "invoice" | "quote"; paper: Answer<"invoice_document">; canSetAddress?: boolean }) {
  const taxes = [["Before tax", paper.taxable], ["CGST", paper.cgst], ["SGST", paper.sgst], ["IGST", paper.igst]] as const;
  const gaps = paper.missing.flatMap((m) => (Object.hasOwn(MISSING, m) ? [MISSING[m]!] : []));
  const open = kind === "quote" ? paper.status === "open" : paper.status !== "cancelled";
  const owed = kind === "invoice" && open && paper.balance !== null && paper.balance > 0;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="surface-card p-5 sm:p-6">
        <h2 className="section-title">{paper.documentTitle || "Details"}</h2>
        <p className="mt-1 text-[13px] text-fg-secondary">
          {parts(day(paper.date, true), paper.dueDate && `due ${day(paper.dueDate, true)}`, paper.validUntil && `valid until ${day(paper.validUntil, true)}`, paper.placeOfSupply.name && `place of supply ${paper.placeOfSupply.name}`)}
        </p>
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {paper.lines.map((l, i) => (
            <Row key={i} title={l.description} sub={parts(`${l.qty.toLocaleString("en-IN")} at ${rupees(l.rate)}`, `GST ${l.gstRate}%`, l.hsn && `HSN or SAC ${l.hsn}`)} amount={rupees(l.taxable)} />
          ))}
        </ul>
        <dl className="border-t border-line pt-3 text-[14px]">
          {taxes.filter(([label, v]) => label === "Before tax" || v !== 0).map(([label, v]) => (
            <div key={label} className="flex justify-between gap-4 py-1 text-fg-secondary"><dt>{label}</dt><dd className="font-num">{rupees(v)}</dd></div>
          ))}
          <div className="flex justify-between gap-4 py-1 text-[15px] font-semibold text-fg"><dt>Total</dt><dd className="font-num">{rupees(paper.total)}</dd></div>
        </dl>
        {gaps.length > 0 && <p className="mt-3 text-[13px] text-fg-secondary">The printed copy still needs {gaps.join(" and ")}.</p>}
        {canSetAddress && paper.missing.includes("SELLER_ADDRESS") && <Link href={entry(slug, "set_business_address")} className={textLink}>Add your address</Link>}
      </section>
      <div className="space-y-4">
        <section className="surface-card p-5 sm:p-6">
          <p className="text-[13px] font-medium text-fg-muted">{kind === "quote" ? "Quote" : "Left to receive"}</p>
          <p className="mt-1 font-num text-[24px] font-semibold tracking-[-0.03em] text-fg">{kind === "invoice" && paper.balance !== null ? rupees(paper.balance) : rupees(paper.total)}</p>
          <p className="mt-1 text-[13px] text-fg-secondary">{inWords(paper.status)}</p>
          {kind === "quote" && open && <Link href={entry(slug, "convert_quote", paper.id)} className="btn btn-primary mt-4">Turn into an invoice</Link>}
          {kind === "quote" && paper.invoiceId && <Link href={`/books/${slug}/sales/invoice/${encodeURIComponent(paper.invoiceId)}`} className={`${textLink} mt-2`}>Open {paper.invoiceId}</Link>}
          {owed && <Link href={entry(slug, "record_receipt", paper.id)} className="btn btn-primary mt-4">Record money received</Link>}
          {kind === "invoice" && open && (
            <div className="mt-2 flex flex-wrap gap-x-5">
              <Link href={entry(slug, "create_credit_note", paper.id)} className={textLink}>Credit note</Link>
              <Link href={entry(slug, "cancel_invoice", paper.id)} className={textLink}>Cancel invoice</Link>
            </div>
          )}
        </section>
        {paper.receipts.length + paper.creditNotes.length > 0 && (
          <List title="Received and credited" empty="">
            {[
              ...paper.receipts.map((r, i) => <Row key={`r${i}`} title={`Received in ${r.mode}`} sub={day(r.date, true)} amount={rupees(r.amount)} />),
              ...paper.creditNotes.map((c) => <Row key={c.id} title={c.id} sub={parts(day(c.date, true), c.reason)} amount={rupees(c.total)} />),
            ]}
          </List>
        )}
      </div>
    </div>
  );
}
