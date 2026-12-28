/**
 * What each Books page may ask MyCA for, word for word from the contract ("What Stakethread may call"). Any other
 * name is refused here, before a call is made. "drafts" isn't a name to query, because it has its own address.
 */
const NAMES = {
  sales: {
    reads: ["list_invoices", "invoice_document", "list_credit_notes", "list_quotes", "quote_document", "customer_statement", "collection_drafts", "list_recurring", "list_parties"],
    changes: ["create_invoice", "create_credit_note", "cancel_invoice", "create_quote", "convert_quote", "record_receipt", "add_recurring", "stop_recurring", "set_payment_terms", "set_business_address"],
  },
  purchases: {
    reads: ["list_bills", "supplier_dues", "list_expenses", "expense_heads", "list_parties"],
    changes: ["create_purchase", "record_payment", "post_expense", "attach_document"],
  },
  bank: {
    reads: ["bank_reconciliation", "list_bank_accounts", "list_bank_rules", "cash_forecast", "list_owner_entries"],
    changes: [
      "import_bank", "match_bank_line", "unmatch_bank_line", "book_bank_charges", "record_transfer", "add_bank_rule", "remove_bank_rule",
      "record_opening_balance", "record_owner_money", "correct_owner_entry", "check_owner_entries",
    ],
  },
  reports: {
    reads: ["profit_and_loss", "balance_sheet", "cash_flow_statement", "trial_balance", "audit_trail", "export_xlsx", "export_tally"],
    changes: [],
  },
  "needs-you": {
    reads: ["exceptions", "list_reminders", "automation_status"],
    changes: ["exception_decide", "complete_reminder"],
  },
} as const;

export type BooksPage = keyof typeof NAMES;
export type ReadName<P extends BooksPage> = (typeof NAMES)[P]["reads"][number];
export const BOOKS_PAGES = Object.keys(NAMES) as [BooksPage, ...BooksPage[]];

export const mayRead = (page: BooksPage, name: string): boolean => (NAMES[page].reads as readonly string[]).includes(name);
export const mayChange = (page: BooksPage, name: string): boolean => (NAMES[page].changes as readonly string[]).includes(name);

/** The page a change belongs to, or null when it isn't on the list. */
export const pageOfChange = (name: string): BooksPage | null => BOOKS_PAGES.find((p) => mayChange(p, name)) ?? null;
