import { pageOfChange, type BooksPage } from "./names";
import { OWNER_KINDS } from "./owner-money";
import { STATES } from "./setup";

/**
 * The form for each change: what to ask, and MyCA's name for it. Safe in the browser. Nothing is added up or worked
 * out here: MyCA does that in the preview.
 */

export interface FormField {
  name: string;
  label: string;
  kind: "text" | "date" | "money" | "number" | "choice" | "long" | "pin";
  optional?: boolean;
  /** The choices, when they are always the same. Others come from the books (see `entry.ts`). */
  choices?: ReadonlyArray<{ value: string; label: string }>;
  hint?: string;
  max?: number;
  /** Asked only while another answer is this one. */
  when?: { field: string; is: string };
}
/** One answer to choose. `also` holds what MyCA needs beside it, such as the invoice's customer. */
export interface Choice {
  value: string;
  label: string;
  also?: Record<string, unknown>;
}
export interface Line {
  description: string;
  hsn: string;
  qty: string;
  unit: string;
  rate: string;
  gstRate: string;
}
export interface ChangeForm {
  page: BooksPage;
  /** What it is, on a list. */
  label: string;
  title: string;
  /** The words on the last button: what happens. */
  confirm: string;
  fields: FormField[];
  lines?: boolean;
  /** A file to add. `papers`: a PDF or photo, and otherwise a text file. */
  file?: { label: string; hint: string; optional?: boolean; papers?: boolean };
  always?: Record<string, unknown>;
  /** Sends only the answers that differ from what the form opened with. */
  changesOnly?: boolean;
  /** Opened from a row, never empty. */
  needsRow?: boolean;
}

const PAID_BY = [
  { value: "bank", label: "Bank" },
  { value: "cash", label: "Cash" },
] as const;
/** GST's own unit codes. */
export const UNITS = [
  { value: "NOS", label: "Numbers" },
  { value: "PCS", label: "Pieces" },
  { value: "BOX", label: "Boxes" },
  { value: "SET", label: "Sets" },
  { value: "KGS", label: "Kilograms" },
  { value: "MTR", label: "Metres" },
  { value: "SQM", label: "Square metres" },
  { value: "LTR", label: "Litres" },
  { value: "OTH", label: "Other" },
] as const;
export const emptyLine = (): Line => ({ description: "", hsn: "", qty: "1", unit: "NOS", rate: "", gstRate: "" });

const date = (label = "Date"): FormField => ({ name: "date", label, kind: "date" });
const amount = (label: string): FormField => ({ name: "amount", label, kind: "money" });
const mode = (label: string): FormField => ({ name: "mode", label, kind: "choice", choices: PAID_BY });
/** The place of supply decides which GST MyCA charges. A GSTIN already carries the state. */
const stateOf = (whose: string): FormField => ({ name: "partyState", label: `${whose} state`, kind: "choice", choices: STATES, when: { field: "partyGstin", is: "" }, hint: "Asked because there is no GSTIN. It decides which GST applies." });
const customer: FormField[] = [
  { name: "partyName", label: "Customer", kind: "text", max: 160 },
  { name: "partyGstin", label: "Customer's GSTIN (if registered)", kind: "text", optional: true, max: 15 },
  stateOf("Customer's"),
];
const PAPER = "A PDF, JPG or PNG, up to 5 MB.";
/** The ways to settle a bank line, in MyCA's names. `side`: which way the money went. */
export const SETTLE = [
  { value: "receipt", label: "A customer paid an invoice", side: "in" },
  { value: "payment", label: "We paid a supplier's bill", side: "out" },
  { value: "expense", label: "An expense with no bill entered", side: "out" },
  { value: "charge", label: "A bank charge", side: "out" },
  { value: "interest", label: "Bank interest", side: "both" },
  { value: "transfer", label: "A move between our own accounts", side: "both" },
  { value: "owner", label: "The owner's own money", side: "both" },
  { value: "ignore", label: "Leave it out of the books", side: "both" },
] as const;
const paidBy: FormField = { name: "paidBy", label: "Bank or cash", kind: "choice" };
const ownerNote: FormField = { name: "note", label: "Note (optional)", kind: "text", optional: true, max: 200 };
const only = (is: string) => ({ when: { field: "kind", is } });

export const CHANGE_FORMS = {
  create_invoice: {
    page: "sales", label: "Invoice", title: "New invoice", confirm: "Post invoice", lines: true,
    fields: [...customer, date("Invoice date"), { name: "paymentTermsDays", label: "Days to pay (optional)", kind: "number", optional: true }],
  },
  create_quote: { page: "sales", label: "Quote", title: "New quote", confirm: "Save quote", lines: true, always: { kind: "quote" }, fields: [...customer, date("Quote date"), { name: "validDays", label: "Valid for how many days", kind: "number" }] },
  convert_quote: { page: "sales", label: "Invoice from a quote", title: "Turn the quote into an invoice", confirm: "Post invoice", needsRow: true, fields: [{ ...stateOf("Customer's"), when: { field: "gstin", is: "none" } }, date("Invoice date")] },
  create_credit_note: {
    page: "sales", label: "Credit note", title: "New credit note", confirm: "Post credit note", needsRow: true,
    fields: [amount("Amount, with GST"), date("Credit note date"), { name: "reason", label: "Reason", kind: "text", max: 200 }],
  },
  cancel_invoice: { page: "sales", label: "Cancelled invoice", title: "Cancel the invoice", confirm: "Cancel invoice", needsRow: true, fields: [{ name: "reason", label: "Reason", kind: "text", max: 200 }, date("Date of cancelling")] },
  record_receipt: { page: "sales", label: "Money received", title: "Record money received", confirm: "Record receipt", needsRow: true, fields: [amount("Amount received"), mode("Received in"), date("Date received")] },
  add_recurring: { page: "sales", label: "Monthly invoice", title: "New monthly invoice", confirm: "Start monthly invoice", lines: true, always: { kind: "invoice", every: "month" }, fields: [...customer, { name: "startDate", label: "First invoice on", kind: "date" }] },
  stop_recurring: { page: "sales", label: "Stopped monthly invoice", title: "Stop the monthly invoice", confirm: "Stop monthly invoice", needsRow: true, fields: [] },
  set_payment_terms: { page: "sales", label: "Payment terms", title: "Set payment terms", confirm: "Set payment terms", needsRow: true, fields: [{ name: "days", label: "Days to pay", kind: "number" }] },
  set_business_address: {
    page: "sales", label: "Invoice address", title: "Address on your invoices", confirm: "Save address",
    fields: [{ name: "address", label: "Building and street", kind: "text", max: 200 }, { name: "city", label: "City (optional)", kind: "text", optional: true, max: 80 }, { name: "pin", label: "PIN code", kind: "pin", max: 7 }],
  },
  create_purchase: {
    page: "purchases", label: "Bill", title: "New bill", confirm: "Post bill", lines: true,
    file: { label: "The supplier's bill (optional)", hint: PAPER, optional: true, papers: true },
    fields: [
      { name: "partyName", label: "Supplier", kind: "text", max: 160 },
      { name: "partyGstin", label: "Supplier's GSTIN (if registered)", kind: "text", optional: true, max: 15 },
      stateOf("Supplier's"),
      { name: "supplierInvoiceNo", label: "Supplier's bill number", kind: "text", max: 40 },
      date("Bill date"),
    ],
  },
  record_payment: { page: "purchases", label: "Payment made", title: "Record a payment you made", confirm: "Record payment", needsRow: true, fields: [amount("Amount paid"), mode("Paid from"), date("Date paid")] },
  post_expense: {
    page: "purchases", label: "Expense", title: "New expense", confirm: "Post expense",
    fields: [
      { name: "narration", label: "What it was for", kind: "text", max: 200 }, { name: "payee", label: "Paid to", kind: "text", max: 160 }, amount("Amount paid"),
      { name: "gstRate", label: "GST rate on the bill, %", kind: "number", hint: "0 if there was no GST" }, { name: "head", label: "Kind of expense", kind: "choice" }, mode("Paid from"), date(),
    ],
  },
  attach_document: { page: "purchases", label: "Paper for a bill", title: "Attach the supplier's bill", confirm: "Attach file", needsRow: true, file: { label: "The supplier's bill", hint: PAPER, papers: true }, fields: [] },
  import_bank: {
    page: "bank", label: "Bank statement", title: "Add a bank statement", confirm: "Add statement", always: { type: "csv", post: "hold" },
    file: { label: "Statement file", hint: "The CSV file from your bank's website, up to 1 MB. Books holds each line until you match it." }, fields: [],
  },
  match_bank_line: {
    page: "bank", label: "Bank match", title: "Match the bank line", confirm: "Match line", needsRow: true,
    fields: [
      { name: "kind", label: "What was it?", kind: "choice", choices: SETTLE },
      { name: "invoiceId", label: "Which invoice", kind: "choice", ...only("receipt") },
      { name: "billId", label: "Which bill", kind: "choice", ...only("payment") },
      { name: "head", label: "Kind of expense", kind: "choice", ...only("expense") },
      { name: "otherAccount", label: "The other account", kind: "choice", ...only("transfer") },
      { name: "ownerKind", label: "What happened", kind: "choice", hint: "Check this before you confirm. Once it is booked from a bank line, it can't be changed here.", ...only("owner") },
      { name: "note", label: "Why it stays out", kind: "text", max: 200, ...only("ignore") },
    ],
  },
  unmatch_bank_line: { page: "bank", label: "Undone bank match", title: "Undo the match", confirm: "Undo match", needsRow: true, fields: [] },
  book_bank_charges: { page: "bank", label: "Bank charges", title: "Book the bank charge", confirm: "Book charge", needsRow: true, fields: [] },
  record_transfer: {
    page: "bank", label: "Transfer", title: "Record a transfer between accounts", confirm: "Record transfer",
    fields: [{ name: "fromAccount", label: "From", kind: "choice" }, { name: "toAccount", label: "To", kind: "choice" }, amount("Amount moved"), date("Date moved"), { name: "reference", label: "Reference (optional)", kind: "text", optional: true, max: 60 }],
  },
  add_bank_rule: {
    page: "bank", label: "Bank rule", title: "New bank rule", confirm: "Add rule", always: { kind: "charge" },
    fields: [{ name: "contains", label: "When the bank's text contains", kind: "text", max: 80, hint: "Books then treats the line as a bank charge." }, { name: "side", label: "On money going", kind: "choice", choices: [{ value: "out", label: "Out" }, { value: "in", label: "In" }] }],
  },
  remove_bank_rule: { page: "bank", label: "Removed bank rule", title: "Remove the bank rule", confirm: "Remove rule", needsRow: true, fields: [] },
  record_opening_balance: {
    page: "bank", label: "Starting balance", title: "Set a starting balance", confirm: "Set starting balance",
    fields: [{ name: "account", label: "Account", kind: "choice", hint: "Set once for each account." }, amount("What it held"), { ...date("On which day"), hint: "The day your books start, such as 1 April." }],
  },
  record_owner_money: {
    page: "bank", label: "Owner's money", title: "Record the owner's money", confirm: "Record owner's money",
    fields: [{ name: "kind", label: "What happened", kind: "choice", choices: OWNER_KINDS }, amount("Amount"), paidBy, date(), ownerNote],
  },
  correct_owner_entry: {
    page: "bank", label: "Corrected entry", title: "Correct the entry", confirm: "Correct entry", needsRow: true, changesOnly: true,
    fields: [
      { name: "kind", label: "What happened", kind: "choice", choices: OWNER_KINDS, when: { field: "of", is: "money" } },
      amount("Amount"),
      { name: "account", label: "Account", kind: "choice", when: { field: "of", is: "opening" } },
      { ...paidBy, when: { field: "of", is: "money" } },
      date(),
      { ...ownerNote, when: { field: "of", is: "money" } },
    ],
  },
  check_owner_entries: { page: "bank", label: "Checked by the accountant", title: "Mark as checked", confirm: "Mark as checked", needsRow: true, fields: [ownerNote] },
  exception_decide: { page: "needs-you", label: "Sorted out", title: "Mark as sorted out", confirm: "Mark as sorted out", needsRow: true, always: { decision: "resolve" }, fields: [{ name: "note", label: "What you found", kind: "long", max: 300 }] },
  complete_reminder: { page: "needs-you", label: "Reminder done", title: "Mark the reminder as done", confirm: "Mark as done", needsRow: true, fields: [] },
} as const satisfies Record<string, ChangeForm>;

export type ChangeName = keyof typeof CHANGE_FORMS;
export const isChange = (name: string): name is ChangeName => Object.hasOwn(CHANGE_FORMS, name) && pageOfChange(name) !== null;
export const formOf = (name: ChangeName): ChangeForm => CHANGE_FORMS[name];
export const labelOf = (name: string): string => (isChange(name) ? CHANGE_FORMS[name].label : "Entry");

export type Built = { ok: true; args: Record<string, unknown> } | { ok: false; error: string; field?: string };

/** "₹1,20,000.50" -> 120000.5. Null when it isn't a plain number. */
function asNumber(text: string): number | null {
  const plain = text.replace(/[₹,\s]/g, "");
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
}

/** A label without its "(optional)" and similar, for a sentence. */
const plain = (label: string) => label.replace(/\s*\(.*\)$/, "");

/** The questions to ask now: not what the row already decides, and not what another answer rules out. */
export const fieldsNow = (form: ChangeForm, values: Record<string, string>, fixed: Record<string, unknown> = {}): FormField[] =>
  form.fields.filter((f) => !(f.name in fixed) && (!f.when || (values[f.when.field] ?? "").trim() === f.when.is));

const same = (f: FormField, a: string, b: string) => a === b || (f.kind === "money" && asNumber(a) !== null && asNumber(a) === asNumber(b));

/**
 * Puts the filled-in form into MyCA's own field names. `fixed` is what the row it was opened from decides, and `was`
 * what the form opened with, for a correction.
 */
export function buildArgs(name: ChangeName, values: Record<string, string>, lines: Line[] = [], fixed: Record<string, unknown> = {}, was: Record<string, string> = {}): Built {
  const form = formOf(name);
  const args: Record<string, unknown> = { ...fixed };
  if (form.file && !form.file.optional && !fixed.documentSha256) return { ok: false, error: "Add the file first." };
  for (const f of fieldsNow(form, values, fixed)) {
    const text = (values[f.name] ?? "").trim();
    if (form.changesOnly && same(f, text, (was[f.name] ?? "").trim())) continue;
    if (text === "") {
      if (!f.optional) return { ok: false, field: f.name, error: f.kind === "choice" ? `Choose an answer for "${plain(f.label)}".` : `Fill in "${plain(f.label)}".` };
      // MyCA's examples send an empty GSTIN for an unregistered party, and leave out other empty boxes.
      if (f.name === "partyGstin") args.partyGstin = "";
      if (form.changesOnly) args[f.name] = "";
      continue;
    }
    if (f.kind === "money" || f.kind === "number") {
      const n = asNumber(text);
      if (n === null) return { ok: false, field: f.name, error: `${plain(f.label)} must be a number.` };
      args[f.name] = n;
    } else if (f.kind === "pin") {
      const pin = text.replace(/\s/g, "");
      if (!/^[1-9]\d{5}$/.test(pin)) return { ok: false, field: f.name, error: `${plain(f.label)} must be 6 digits.` };
      args[f.name] = pin;
    } else {
      args[f.name] = f.name === "partyGstin" ? text.toUpperCase() : text;
    }
  }
  if (form.changesOnly && Object.keys(args).length === Object.keys(fixed).length) return { ok: false, error: "Nothing has changed yet. Change what was wrong first." };
  if (name === "import_bank") args.fileName = values.fileName ?? "";
  if (form.lines) {
    if (lines.length === 0) return { ok: false, error: "Add at least one line." };
    const built: Record<string, unknown>[] = [];
    for (const [i, l] of lines.entries()) {
      const [qty, rate, gstRate] = [asNumber(l.qty), asNumber(l.rate), asNumber(l.gstRate)];
      const missing = !l.description.trim() ? "a description" : qty === null ? "a quantity" : rate === null ? "a rate" : gstRate === null ? "a GST rate, or 0" : null;
      if (missing) return { ok: false, error: `Line ${i + 1} needs ${missing}.` };
      built.push({ description: l.description.trim(), hsn: l.hsn.trim(), qty, unit: l.unit, rate, gstRate });
    }
    args.lines = built;
  }
  return { ok: true, args: { ...args, ...form.always } };
}
