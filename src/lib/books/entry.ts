import type { BooksResult, PassFor } from "./client";
import { askBooks } from "./daily";
import { findBill, findParty, NOT_FOUND, openBills } from "./find";
import { formOf, SETTLE, type ChangeName, type Choice } from "./forms";
import { day, rupees, todayIso } from "./format";

/** What a form starts with: looked up from MyCA by the row's id, so the address carries no name or amount. */
export interface Entry {
  /** The row it was opened from, in words. */
  about: string | null;
  /** A second line, such as MyCA's reason for raising an exception. */
  detail: string | null;
  fixed: Record<string, unknown>;
  values: Record<string, string>;
  choices: Record<string, Choice[]>;
}
const entry = (e: Partial<Entry> = {}): BooksResult<Entry> => ({
  ok: true,
  data: { about: null, detail: null, fixed: {}, choices: {}, ...e, values: { date: todayIso(), startDate: todayIso(), mode: "bank", side: "out", ...e.values } },
});

const accountChoice = (a: { id: string; label: string; maskedNumber: string }): Choice => ({ value: a.id, label: [a.label, a.maskedNumber].filter(Boolean).join(" ") });
const headChoice = (h: { code: string; name: string }): Choice => ({ value: h.code, label: h.name });
const SETTLED = ["paid", "cancelled", "credited"];

/** Every way to settle a bank line that went this way, each with its choices. One with nothing to choose is left out. */
async function waysToSettle(who: PassFor, side: "in" | "out", account: string): Promise<Entry["choices"]> {
  const [invoices, bills, heads, accounts] = await Promise.all([
    side === "in" ? askBooks(who, "sales", "list_invoices") : null,
    side === "out" ? openBills(who) : null,
    side === "out" ? askBooks(who, "purchases", "expense_heads") : null,
    askBooks(who, "bank", "list_bank_accounts"),
  ]);
  const lists: Record<string, Choice[]> = {
    invoiceId: invoices?.ok ? invoices.data.filter((i) => !SETTLED.includes(i.status)).map((i) => ({ value: i.id, label: `${i.id} to ${i.partyName}, ${rupees(i.total)}`, also: { partyName: i.partyName } })) : [],
    billId: bills?.ok ? bills.data.map((b) => ({ value: b.id, label: `Bill ${b.supplierInvoiceNo || b.id} from ${b.partyName}, ${rupees(b.outstanding)} left to pay` })) : [],
    head: heads?.ok ? heads.data.map(headChoice) : [],
    otherAccount: accounts.ok ? accounts.data.accounts.filter((a) => a.id !== account).map(accountChoice) : [],
  };
  const needs: Record<string, string> = { receipt: "invoiceId", payment: "billId", expense: "head", transfer: "otherAccount" };
  const kind = SETTLE.filter((w) => (w.side === side || w.side === "both") && (!needs[w.value] || lists[needs[w.value]!]!.length > 0));
  return { kind: kind.map(({ value, label }) => ({ value, label })), ...lists };
}

export async function prepareEntry(who: PassFor, name: ChangeName, id?: string, to?: string): Promise<BooksResult<Entry>> {
  if (formOf(name).needsRow && !id) return NOT_FOUND;
  switch (name) {
    case "create_credit_note":
    case "cancel_invoice":
    case "record_receipt": {
      const r = await askBooks(who, "sales", "invoice_document", { id });
      if (!r.ok) return r;
      const { data: inv } = r;
      return entry({
        about: `${inv.id} to ${inv.buyer.name}, ${rupees(inv.total)}`,
        fixed: { invoiceId: inv.id },
        values: name === "record_receipt" && inv.balance !== null ? { amount: String(inv.balance) } : {},
      });
    }
    case "convert_quote": {
      const r = await askBooks(who, "sales", "quote_document", { id });
      if (!r.ok) return r;
      const q = r.data;
      return entry({ about: `${q.id} to ${q.buyer.name}, ${rupees(q.total)}`, fixed: { id: q.id }, values: q.buyer.gstin ? {} : { gstin: "none", partyState: q.placeOfSupply.code } });
    }
    case "stop_recurring": {
      const r = await askBooks(who, "sales", "list_recurring");
      if (!r.ok) return r;
      const s = r.data.schedules.find((x) => x.id === id);
      return s ? entry({ about: `${rupees(s.amount)} to ${s.party} every ${s.every}, next on ${day(s.nextDate, true)}`, fixed: { id: s.id } }) : NOT_FOUND;
    }
    case "create_invoice":
    case "create_quote":
    case "add_recurring":
    case "set_payment_terms": {
      if (!id) return entry();
      const r = await findParty(who, "sales", "customer", id);
      if (!r.ok) return r;
      const party = { partyName: r.data.name, partyGstin: r.data.gstin };
      return name === "set_payment_terms" ? entry({ about: r.data.name, fixed: party }) : entry({ values: party });
    }
    case "create_purchase": {
      if (!id) return entry();
      const r = await findParty(who, "purchases", "supplier", id);
      return r.ok ? entry({ values: { partyName: r.data.name, partyGstin: r.data.gstin } }) : r;
    }
    case "record_payment":
    case "attach_document": {
      const r = await findBill(who, id!);
      if (!r.ok) return r;
      const about = `Bill ${r.data.supplierInvoiceNo || r.data.id} from ${r.data.partyName}, ${rupees(r.data.total)}`;
      return name === "attach_document" ? entry({ about, fixed: { id: r.data.id } }) : entry({ about, fixed: { billId: r.data.id }, values: { amount: String(r.data.outstanding) } });
    }
    case "post_expense": {
      const r = await askBooks(who, "purchases", "expense_heads");
      return r.ok ? entry({ choices: { head: r.data.map(headChoice) } }) : r;
    }
    case "import_bank":
    case "add_bank_rule":
      return entry();
    case "match_bank_line":
    case "unmatch_bank_line":
    case "book_bank_charges": {
      const r = await askBooks(who, "bank", "bank_reconciliation", { status: "all", limit: 200 });
      if (!r.ok) return r;
      const l = r.data.lines.find((x) => x.id === id);
      if (!l) return NOT_FOUND;
      const about = `${l.narration}, ${l.in > 0 ? `${rupees(l.in)} in` : `${rupees(l.out)} out`} on ${day(l.date, true)}`;
      if (name === "unmatch_bank_line") return entry({ about, fixed: { lineId: l.id } });
      if (name === "book_bank_charges") return entry({ about, fixed: { lineIds: [l.id] } });
      if (!to) return entry({ about, fixed: { lineId: l.id }, choices: await waysToSettle(who, l.in > 0 ? "in" : "out", r.data.account.id) });
      const s = l.suggestions.find((x) => (x.kind === "receipt" && x.invoiceIds.includes(to)) || (x.kind === "payment" && x.billIds.includes(to)));
      if (!s) return NOT_FOUND;
      const party = s.partyName && ` ${s.kind === "receipt" ? "to" : "from"} ${s.partyName}`;
      return entry({
        about,
        detail: [`With ${to}${party}.`, s.why].filter(Boolean).join(" "),
        fixed: { lineId: l.id, kind: s.kind, ...(s.kind === "receipt" ? { partyName: s.partyName, invoiceId: to } : { billId: to }) },
      });
    }
    case "record_transfer": {
      const r = await askBooks(who, "bank", "list_bank_accounts");
      if (!r.ok) return r;
      const accounts = r.data.accounts.map(accountChoice);
      return entry({ choices: { fromAccount: accounts, toAccount: accounts } });
    }
    case "remove_bank_rule": {
      const r = await askBooks(who, "bank", "list_bank_rules");
      if (!r.ok) return r;
      const rule = r.data.rules.find((x) => x.id === id);
      return rule ? entry({ about: `Text containing "${rule.contains}"`, fixed: { id: rule.id } }) : NOT_FOUND;
    }
    case "complete_reminder": {
      const r = await askBooks(who, "needs-you", "list_reminders");
      if (!r.ok) return r;
      const m = r.data.reminders.find((x) => x.id === id && !x.done);
      return m ? entry({ about: m.text, detail: `Due ${day(m.due, true)}.`, fixed: { id: m.id } }) : NOT_FOUND;
    }
    case "exception_decide": {
      const r = await askBooks(who, "needs-you", "exceptions", { scope: "client" });
      if (!r.ok) return r;
      const e = r.data.exceptions.find((x) => x.id === id);
      return e ? entry({ about: e.title, detail: e.why, fixed: { id: e.id } }) : NOT_FOUND;
    }
  }
}
