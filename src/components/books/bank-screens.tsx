import Link from "next/link";
import type { Answer } from "@/lib/books/answers";
import { day, plural, rupees } from "@/lib/books/format";
import { Figure } from "./books-screens";
import { inWords, List, More, parts, Row, textLink } from "./daily-parts";

export const BANK_PARTS = [
  { key: "statement", label: "Statement" },
  { key: "accounts", label: "Accounts" },
  { key: "rules", label: "Rules" },
  { key: "ahead", label: "Cash ahead" },
] as const;
export type BankPart = (typeof BANK_PARTS)[number]["key"];

const entry = (slug: string, change: string, id?: string, to?: string) =>
  `/books/${slug}/entry/${change}${id ? `?for=${encodeURIComponent(id)}` : ""}${to ? `&to=${encodeURIComponent(to)}` : ""}`;

export function BankAction({ slug, part }: { slug: string; part: BankPart }) {
  if (part === "ahead") return null;
  const [change, label] = part === "accounts" ? ["record_transfer", "Record a transfer"] : part === "rules" ? ["add_bank_rule", "New rule"] : ["import_bank", "Add a statement"];
  return <Link href={entry(slug, change!)} className="btn btn-primary self-start lg:self-end">{label}</Link>;
}

const known = (n: number | null) => (n === null ? "Not known yet" : rupees(n));

export function Statement({ slug, bank, more }: { slug: string; bank: Answer<"bank_reconciliation">; more: string | null }) {
  const { totals, lines, account } = bank;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Figure label="On the bank statement" value={known(totals.statementBalance)}>{totals.statementOn && `On ${day(totals.statementOn, true)}`}</Figure>
        <Figure label="In your books" value={known(totals.booksBalance)}>{account.label}</Figure>
        <Figure label="Difference" value={known(totals.difference)}>{totals.lines.unmatched > 0 ? `${plural(totals.lines.unmatched, "line")} not matched` : "Every line is matched"}</Figure>
      </div>
      <List title="Bank lines" empty="No bank lines yet. Add a statement to start." foot={<More href={more} />}>
        {lines.map((l) => {
          const matches = l.status === "unmatched" ? l.suggestions.flatMap((s) => (s.kind === "receipt" ? s.invoiceIds : s.kind === "payment" ? s.billIds : [])) : [];
          const charge = l.status === "unmatched" && l.suggestions.some((s) => s.kind === "charge");
          const why = l.status === "unmatched" ? l.suggestions.map((s) => s.why).filter(Boolean).join(" ") : "";
          return (
            <Row
              key={l.id}
              title={l.narration || l.id}
              sub={parts(day(l.date, true), inWords(l.status), l.match?.id && `with ${l.match.id}`)}
              amount={rupees(l.in > 0 ? l.in : l.out)}
              amountNote={l.in > 0 ? "In" : "Out"}
              actions={
                (l.status === "unmatched" || l.status === "matched") && (
                  <>
                    {[...new Set(matches)].map((id) => <Link key={id} href={entry(slug, "match_bank_line", l.id, id)} className={textLink}>Match to {id}</Link>)}
                    {charge && <Link href={entry(slug, "book_bank_charges", l.id)} className={textLink}>Book as a bank charge</Link>}
                    {l.status === "unmatched" && <Link href={entry(slug, "match_bank_line", l.id)} className={textLink}>{matches.length > 0 || charge ? "Something else" : "Say what this is"}</Link>}
                    {l.status === "matched" && <Link href={entry(slug, "unmatch_bank_line", l.id)} className={textLink}>Undo the match</Link>}
                  </>
                )
              }
            >
              {why && <p className="mt-1 text-[13px] text-fg-muted">{why}</p>}
            </Row>
          );
        })}
      </List>
    </div>
  );
}

export function Accounts({ accounts }: Answer<"list_bank_accounts">) {
  return (
    <List empty="No accounts yet.">
      {accounts.map((a) => <Row key={a.id} title={a.label || a.id} sub={a.maskedNumber || undefined} amount={known(a.balance)} />)}
    </List>
  );
}

export function Rules({ slug, rules }: { slug: string } & Answer<"list_bank_rules">) {
  return (
    <List empty="No rules yet. A rule tells Books which bank lines are charges.">
      {rules.map((r) => (
        <Row
          key={r.id}
          title={`Text containing "${r.contains}"`}
          sub={parts(r.side === "out" ? "Money going out" : r.side === "in" ? "Money coming in" : "", r.then.kind === "charge" ? "treated as a bank charge" : "", `used ${plural(r.hits, "time")}`)}
          actions={<Link href={entry(slug, "remove_bank_rule", r.id)} className={textLink}>Remove</Link>}
        />
      ))}
    </List>
  );
}

export function CashAhead(f: Answer<"cash_forecast">) {
  const rows = (list: Answer<"cash_forecast">["coming"]["rows"]) => list.map((r, i) => <Row key={i} title={r.label} sub={parts(day(r.date, true), r.basis)} amount={rupees(r.amount)} />);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Figure label={`Now, ${day(f.from)}`} value={rupees(f.start.amount)}>{f.start.note}</Figure>
        <Figure label={`Expected on ${day(f.until)}`} value={rupees(f.end)}>An estimate, not a promise</Figure>
        {f.lowest && <Figure label="Lowest point" value={rupees(f.lowest.amount)}>On {day(f.lowest.date, true)}</Figure>}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <List title={`Coming in, ${rupees(f.coming.total)}`} empty="Nothing expected.">{rows(f.coming.rows)}</List>
        <List title={`Going out, ${rupees(f.going.total)}`} empty="Nothing expected.">{rows(f.going.rows)}</List>
      </div>
      {f.overdue.rows.length > 0 && <List title={`Late from customers, ${rupees(f.overdue.total)}`} empty="">{rows(f.overdue.rows)}</List>}
      {f.risks.length + f.notes.length > 0 && (
        <details className="surface-card px-5 py-2 sm:px-6">
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-medium text-fg">How this was worked out</summary>
          <ul className="space-y-2 pb-3 text-[14px] text-fg-secondary">
            {[...f.risks.map((r) => r.text), ...f.notes].map((t) => <li key={t}>{t}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
