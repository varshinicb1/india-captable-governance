import type { Answer } from "@/lib/books/answers";
import { day, rupees } from "@/lib/books/format";
import { inWords, List, Row } from "./daily-parts";
import { DownloadButton } from "./download-button";

export const REPORT_PARTS = [
  { key: "profit", label: "Profit and loss" },
  { key: "balance-sheet", label: "Balance sheet" },
  { key: "cash-flow", label: "Cash flow" },
  { key: "trial-balance", label: "Trial balance" },
  { key: "history", label: "Change history" },
  { key: "tally", label: "For Tally" },
] as const;
export type ReportPart = (typeof REPORT_PARTS)[number]["key"];

/** Which dates a report covers. Dates are all the address carries. */
export function Dates({ base, show, from, to }: { base: string; show: ReportPart; from: string | null; to: string }) {
  return (
    <form action={base} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="show" value={show} />
      {from !== null && <label className="text-[13px] font-medium text-fg-secondary">From<input type="date" name="from" defaultValue={from} max={to} required className="field mt-1" /></label>}
      <label className="text-[13px] font-medium text-fg-secondary">{from === null ? "As on" : "To"}<input type="date" name="to" defaultValue={to} required className="field mt-1" /></label>
      <button type="submit" className="btn btn-secondary">Show</button>
    </form>
  );
}

interface Side {
  title: string;
  rows: Array<{ code: string; account: string; amount: number }>;
  totalLabel: string;
  total: number;
}
function SideCard({ title, rows, totalLabel, total }: Side) {
  return (
    <section className="surface-card p-5 sm:p-6">
      <h2 className="section-title">{title}</h2>
      <dl className="mt-3 text-[14px]">
        {rows.map((r) => (
          <div key={`${r.code}:${r.account}`} className="flex justify-between gap-4 border-t border-line py-2.5"><dt className="min-w-0 text-fg-secondary">{r.account}</dt><dd className="shrink-0 font-num text-fg">{rupees(r.amount)}</dd></div>
        ))}
        <div className="flex justify-between gap-4 border-t border-line-strong py-2.5 font-semibold text-fg"><dt>{totalLabel}</dt><dd className="shrink-0 font-num">{rupees(total)}</dd></div>
      </dl>
    </section>
  );
}

export function ProfitAndLoss({ slug, from, to, report: r }: { slug: string; from: string; to: string; report: Answer<"profit_and_loss"> }) {
  return (
    <div className="space-y-4">
      <p className="text-[17px] text-fg">{r.netProfit < 0 ? "Net loss" : "Net profit"} <span className="font-num font-semibold">{rupees(r.netProfit)}</span></p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SideCard title="Income" rows={r.income} totalLabel="Total income" total={r.totalIncome} />
        <SideCard title="Expenses" rows={r.expenses} totalLabel="Total expenses" total={r.totalExpenses} />
      </div>
      <DownloadButton slug={slug} query={`file=profit-and-loss&from=${from}&to=${to}`}>Download for Excel</DownloadButton>
    </div>
  );
}

export function BalanceSheet({ slug, to, report: r }: { slug: string; to: string; report: Answer<"balance_sheet"> }) {
  return (
    <div className="space-y-4">
      {!r.balanced && <p className="text-[15px] font-medium text-fg">The two sides don&apos;t agree yet. Ask your accountant to look in MyCA.</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SideCard title="What the company has" rows={r.assets} totalLabel="Total assets" total={r.totalAssets} />
        <div className="space-y-4">
          <SideCard title="What it owes" rows={r.liabilities} totalLabel="Total liabilities" total={r.totalLiabilities} />
          <SideCard title="What belongs to the owners" rows={r.equity} totalLabel="Total equity" total={r.totalEquity} />
        </div>
      </div>
      <DownloadButton slug={slug} query={`file=balance-sheet&to=${to}`}>Download for Excel</DownloadButton>
    </div>
  );
}

export function CashFlow({ slug, from, to, report: r }: { slug: string; from: string; to: string; report: Answer<"cash_flow_statement"> }) {
  const part = (title: string, f: Answer<"cash_flow_statement">["operating"]) => (
    <SideCard title={title} rows={f.lines.map((l) => ({ code: "", account: l.label, amount: l.net }))} totalLabel="In or out, overall" total={f.net} />
  );
  return (
    <div className="space-y-4">
      <p className="text-[15px] text-fg-secondary">
        Cash and bank went from <span className="font-num font-medium text-fg">{rupees(r.opening)}</span> to <span className="font-num font-medium text-fg">{rupees(r.closing)}</span>, a change of <span className="font-num font-medium text-fg">{rupees(r.netChange)}</span>.
      </p>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {part("Everyday business", r.operating)}
        {part("Buying and selling assets", r.investing)}
        {part("Loans and capital", r.financing)}
      </div>
      <DownloadButton slug={slug} query={`file=cash-flow&from=${from}&to=${to}`}>Download for Excel</DownloadButton>
    </div>
  );
}

export function TrialBalance({ slug, report: r }: { slug: string; report: Answer<"trial_balance"> }) {
  return (
    <div className="space-y-4">
      {!r.balanced && <p className="text-[15px] font-medium text-fg">Debits and credits don&apos;t agree yet. Ask your accountant to look in MyCA.</p>}
      <section className="surface-card overflow-x-auto px-5 py-3 sm:px-6">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="text-[13px] text-fg-muted"><th scope="col" className="py-2 text-left font-medium">Account</th><th scope="col" className="py-2 pl-3 text-right font-medium">Debit</th><th scope="col" className="py-2 pl-3 text-right font-medium">Credit</th></tr>
          </thead>
          <tbody>
            {r.rows.map((a) => (
              <tr key={a.id} className="border-t border-line">
                <th scope="row" className="py-2.5 text-left font-normal text-fg-secondary">{a.name}</th>
                <td className="whitespace-nowrap py-2.5 pl-3 text-right font-num text-fg">{rupees(a.debitsPosted)}</td>
                <td className="whitespace-nowrap py-2.5 pl-3 text-right font-num text-fg">{rupees(a.creditsPosted)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line-strong font-semibold text-fg"><th scope="row" className="py-2.5 text-left">Total</th><td className="whitespace-nowrap py-2.5 pl-3 text-right font-num">{rupees(r.debit)}</td><td className="whitespace-nowrap py-2.5 pl-3 text-right font-num">{rupees(r.credit)}</td></tr>
          </tfoot>
        </table>
      </section>
      <DownloadButton slug={slug} query="file=trial-balance">Download Excel file</DownloadButton>
    </div>
  );
}

const when = (iso: string) => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? day(iso, true) : at.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
};

export function History({ events, more, chain }: Answer<"audit_trail">) {
  return (
    <List
      title="Who changed what"
      empty="No changes this month."
      foot={
        <p className="border-t border-line py-3 text-[13px] text-fg-muted">
          {chain && (chain.ok ? "MyCA checked that no entry in this history was altered. " : "MyCA found a break in this history. Ask your accountant to look. ")}
          {more && "Older changes are in MyCA."}
        </p>
      }
    >
      {events.map((e) => <Row key={e.eventId} title={e.summary || inWords("change")} sub={`${e.actorName || "Someone"}, ${when(e.at)}`} />)}
    </List>
  );
}

export function ForTally({ slug }: { slug: string }) {
  return (
    <section className="surface-card max-w-2xl p-5 sm:p-6">
      <h2 className="section-title">A file for Tally</h2>
      <p className="mt-2 text-[15px] text-fg-secondary">MyCA makes a file with this month&apos;s ledgers and vouchers. Import the ledgers in Tally first, then the vouchers.</p>
      <DownloadButton slug={slug} query="file=tally" className="btn btn-primary mt-4">Download for Tally</DownloadButton>
    </section>
  );
}
