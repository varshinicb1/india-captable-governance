import { z } from "zod";
import type { BooksPage, ReadName } from "./names";

/**
 * What the pages read from each of MyCA's answers. Only the fields a page shows are kept, so nothing else travels.
 * Four names answer a plain list; the others answer an object. Amounts are rupees, exactly as MyCA sent them.
 */

const text = z.string().nullish().transform((v) => v ?? "");
const money = z.number();
const maybe = z.number().nullish().transform((v) => v ?? null);
const ids = z.array(z.string()).nullish().transform((v) => v ?? []);
const next = z.string().nullish().transform((v) => v ?? null);

const line = z.object({ description: text, hsn: text, qty: z.number(), rate: money, gstRate: z.number(), taxable: money, amount: money });
const taxes = { taxable: money, cgst: money, sgst: money, igst: money, total: money };
const party = z.object({ name: text, gstin: text, address: text });
const receipt = z.object({ date: text, mode: text, amount: money });
const paper = z.object({
  id: z.string(), date: text, documentTitle: text, seller: party, buyer: party, placeOfSupply: z.object({ code: text, name: text }), lines: z.array(line), ...taxes,
  missing: z.array(z.string()).default([]), receipts: z.array(receipt).default([]), creditNotes: z.array(z.object({ id: z.string(), date: text, reason: text, total: money })).default([]),
  status: text, dueDate: text, validUntil: text, invoiceId: text, balance: maybe,
});
const account = z.object({ code: text, account: text, amount: money });
const file = { fileName: text, csv: text, text };
const flow = z.object({ lines: z.array(z.object({ label: text, in: money, out: money, net: money })), net: money });
const ahead = z.object({ total: money, rows: z.array(z.object({ date: text, label: text, amount: money, basis: text })) });

export const ANSWERS = {
  list_invoices: z.array(z.object({ id: z.string(), date: text, partyName: text, total: money, status: text, dueDate: text })),
  invoice_document: paper,
  list_credit_notes: z.array(z.object({ id: z.string(), date: text, invoiceId: text, partyName: text, reason: text, total: money })),
  list_quotes: z.object({ quotes: z.array(z.object({ id: z.string(), date: text, validUntil: text, partyName: text, total: money, state: text, invoiceId: text })) }),
  quote_document: paper,
  customer_statement: z.object({
    customer: text, from: text, to: text, opening: money, closing: money, ...file,
    rows: z.array(z.object({ date: text, reference: text, entry: text, charged: money, paid: money, balance: money })),
  }),
  // The example has no customer in it, so the row is read by the likely names and shown only when both are there.
  collection_drafts: z.object({ customers: z.array(z.record(z.string(), z.unknown())), total: maybe }),
  list_recurring: z.object({ schedules: z.array(z.object({ id: z.string(), kind: text, every: text, party: text, amount: money, nextDate: text, status: text, lastError: text })) }),
  list_parties: z.object({ parties: z.array(z.object({ kind: text, name: z.string(), gstin: text, address: text, accountId: z.string() })), next }),
  list_bills: z.object({
    bills: z.array(z.object({ id: z.string(), supplierInvoiceNo: text, date: text, dueDate: text, partyName: text, total: money, outstanding: money, state: text, documentSha256: text })),
    next,
  }),
  supplier_dues: z.object({ msme: z.object({ count: z.number(), overdue: z.number(), overdueOutstanding: money, unreviewed: z.boolean().nullish() }).nullish() }),
  list_expenses: z.array(z.object({ id: z.string(), date: text, headName: text, description: text, payee: text, mode: text, amount: money })),
  expense_heads: z.array(z.object({ code: z.string(), name: text, blockedCredit: z.boolean().nullish() })),
  bank_reconciliation: z.object({
    account: z.object({ id: text, label: text }),
    lines: z.array(z.object({
      id: z.string(), date: text, narration: text, in: money, out: money, status: text,
      match: z.object({ id: text }).nullish(),
      suggestions: z.array(z.object({ kind: text, partyName: text, invoiceIds: ids, billIds: ids, why: text })).default([]),
      ownerMoney: ids,
    })),
    totals: z.object({ statementBalance: maybe, statementOn: text, booksBalance: maybe, difference: maybe, lines: z.object({ unmatched: z.number() }) }),
  }),
  list_bank_accounts: z.object({ accounts: z.array(z.object({ id: z.string(), label: text, kind: text, maskedNumber: text, balance: maybe, builtIn: z.boolean().nullish() })) }),
  list_bank_rules: z.object({ rules: z.array(z.object({ id: z.string(), side: text, contains: text, hits: z.number(), then: z.object({ kind: text }) })) }),
  cash_forecast: z.object({
    from: text, until: text, start: z.object({ amount: money, note: text }), coming: ahead, going: ahead, overdue: ahead, end: money,
    lowest: z.object({ date: text, amount: money }).nullish(), risks: z.array(z.object({ text })).default([]), notes: z.array(z.string()).default([]),
  }),
  list_owner_entries: z.object({
    entries: z.array(z.object({
      id: z.string(), kind: text, account: text, accountLabel: text, amount: money, date: text, note: text, caCheck: text, source: text,
      reversed: z.boolean().nullish(), replacedBy: text, checkedOn: text, checkNote: text,
    })),
    waitingForCa: z.number(),
  }),
  profit_and_loss: z.object({ income: z.array(account), totalIncome: money, expenses: z.array(account), totalExpenses: money, netProfit: money, ...file }),
  balance_sheet: z.object({
    assets: z.array(account), totalAssets: money, liabilities: z.array(account), totalLiabilities: money, equity: z.array(account), totalEquity: money, balanced: z.boolean(), ...file,
  }),
  cash_flow_statement: z.object({ opening: money, operating: flow, investing: flow, financing: flow, netChange: money, closing: money, ties: z.boolean().nullish(), ...file }),
  trial_balance: z.object({ rows: z.array(z.object({ id: z.string(), code: text, name: text, debitsPosted: money, creditsPosted: money })), debit: money, credit: money, balanced: z.boolean() }),
  audit_trail: z.object({
    label: text, events: z.array(z.object({ eventId: z.string(), at: text, actorName: text, summary: text })), more: z.boolean().nullish(),
    chain: z.object({ ok: z.boolean() }).nullish(),
  }),
  export_xlsx: z.object({ fileName: text, contentType: text, xlsxBase64: z.string() }),
  export_tally: z.object({ fileName: text, xml: z.string(), caveat: text }),
  exceptions: z.object({
    exceptions: z.array(z.object({ id: z.string(), source: text, severity: text, title: text, why: text, status: text, raisedAt: text, evidence: z.object({ lineId: text }).nullish().catch(null) })),
  }),
  list_reminders: z.object({ reminders: z.array(z.object({ id: z.string(), text, due: text, createdOn: text, done: z.unknown(), inDays: z.number() })) }),
  automation_status: z.object({ lastRun: text, warnings: z.array(z.unknown()).default([]) }),
} satisfies Record<ReadName<BooksPage>, z.ZodType>;

/** MyCA answers these beside `ok`, not inside `data`. */
export const BESIDE_OK: ReadonlySet<string> = new Set<ReadName<BooksPage>>(["list_owner_entries"]);

export type Answer<N extends ReadName<BooksPage>> = z.output<(typeof ANSWERS)[N]>;
