import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ANSWERS } from "@/lib/books/answers";
import examples from "@/lib/books/contract/release-2.json";
import type { NeedsRow, NeedsYou } from "@/lib/books/needs-you";
import { countLine } from "@/components/firm/client-books";
import { RetiredBooks } from "@/components/capital/retired-books";
import { Accounts, bankParts, OwnerMoney, Statement } from "./bank-screens";
import { Refused } from "./daily-page";
import { NeedsYouToday } from "./needs-list";
import { Bills } from "./purchase-screens";
import { ProfitAndLoss, TrialBalance } from "./report-screens";
import { Invoices, PaperScreen, ReminderWording } from "./sales-screens";

const access = { startupId: "s", slug: "acme", name: "Acme", role: "owner" as const, linked: true, linkedOn: null };
const show = (el: ReactElement) => renderToStaticMarkup(el);
const read = <N extends keyof typeof ANSWERS>(name: N) => ANSWERS[name].parse(examples.reads[name]) as ReturnType<(typeof ANSWERS)[N]["parse"]>;

describe("the daily pages", () => {
  it("show MyCA's figures to the paisa, and carry no name or amount in an address", () => {
    const html = [
      show(createElement(Invoices, { slug: "acme", rows: read("list_invoices") })),
      show(createElement(Bills, { slug: "acme", dues: read("supplier_dues"), ...read("list_bills") })),
      show(createElement(Statement, { slug: "acme", bank: read("bank_reconciliation"), more: null })),
      show(createElement(ProfitAndLoss, { slug: "acme", from: "2026-04-01", to: "2026-12-27", report: read("profit_and_loss") })),
      show(createElement(TrialBalance, { slug: "acme", report: read("trial_balance") })),
    ].join("");
    for (const text of ["₹11,800", "₹6,800 left to pay", "₹57,192", "₹9,292", "₹56,120"]) expect(html).toContain(text);
    for (const href of html.match(/href="[^"]*"/g) ?? []) expect(decodeURIComponent(href)).not.toMatch(/Kaveri|Kiran|₹|6800|11800/);
  });

  it("offer MyCA's suggestion first, then something else, on every line that isn't matched", () => {
    const html = show(createElement(Statement, { slug: "acme", bank: read("bank_reconciliation"), more: null }));
    expect(html).toContain("match_bank_line?for=BL-000006&amp;to=INV-0002");
    for (const id of ["BL-000006", "BL-000005", "BL-000002", "BL-000001"]) expect(html).toContain(`match_bank_line?for=${id}"`);
    for (const id of ["BL-000004", "BL-000003"]) expect(html).not.toContain(`/match_bank_line?for=${id}`);
    expect(html.match(/>Something else</g)).toHaveLength(2);
    expect(html.match(/>Say what this is</g)).toHaveLength(2);
    expect(html.indexOf("Match to INV-0002")).toBeLessThan(html.indexOf("Something else"));
    expect(html.match(/book_bank_charges\?for=BL-000005/g)).toHaveLength(1);
    expect(html.match(/unmatch_bank_line\?/g)).toHaveLength(2);
  });

  it("offer the bill MyCA suggests for money that went out", () => {
    const bank = read("bank_reconciliation");
    const [line] = ANSWERS.bank_reconciliation.parse({ ...examples.reads.bank_reconciliation, lines: [{ ...examples.reads.bank_reconciliation.lines[0], id: "BL-9", in: 0, out: 6800, suggestions: [{ kind: "payment", partyName: "Kaveri Papers", billIds: ["BILL-0001"], amount: 6800, why: "One open bill." }] }] }).lines;
    const html = show(createElement(Statement, { slug: "acme", bank: { ...bank, lines: [line!] }, more: null }));
    expect(html).toContain("match_bank_line?for=BL-9&amp;to=BILL-0001");
    expect(html).toContain("Match to BILL-0001");
  });

  it("say why something didn't open, without sending the person to an owner for a page that isn't there", () => {
    const refused = (failed: object) => show(createElement(Refused, { access, title: "Invoice", backHref: "/books/acme", failed: { error: "REFUSED", ...failed } as never }));
    expect(refused({ status: 404, code: "NOT_FOUND" })).toContain("It isn&#x27;t in these books");
    expect(refused({ status: 400 })).not.toContain("owner");
    expect(refused({ status: 403 })).toContain("An owner or your accountant");
  });

  it("say 'not known yet' instead of ₹0 when MyCA has no balance", () => {
    expect(show(createElement(Accounts, { accounts: [{ id: "1", label: "Bank", kind: "bank", maskedNumber: "", balance: null }] }))).toContain("Not known yet");
  });

  it("offer nothing to do on a cancelled invoice", () => {
    const paper = { ...read("invoice_document"), status: "cancelled" };
    expect(show(createElement(PaperScreen, { slug: "acme", kind: "invoice", paper }))).not.toContain("/entry/");
    expect(show(createElement(PaperScreen, { slug: "acme", kind: "invoice", paper: read("invoice_document") }))).toContain("record_receipt?for=INV-0001");
  });

  it("offer to correct only an entry MyCA still lets change, and to check only for the accountant", () => {
    const money = (role: "owner" | "accountant") => show(createElement(OwnerMoney, { slug: "acme", role, ...read("list_owner_entries") }));
    const owner = money("owner");
    expect(owner).toContain("The owner lent");
    expect(owner).toContain("correct_owner_entry?for=OM-0005");
    expect(owner).not.toContain("correct_owner_entry?for=OM-0001"); // corrected already
    expect(owner).toContain("Corrected, see OM-0004");
    expect(owner).not.toContain("check_owner_entries");
    const ca = money("accountant");
    expect(ca).toContain("check_owner_entries?for=OM-0005");
    expect(ca).toContain("check_owner_entries?for=all");
    expect(ca).not.toContain("check_owner_entries?for=OM-0002");
    expect(owner).not.toContain("8534979f"); // no ids of people
    expect(bankParts("staff").map((p) => p.key)).not.toContain("owner");
    expect(bankParts("owner").map((p) => p.key)).toContain("owner");
  });

  it("offer the invoice address to the owner when the paper has none", () => {
    const paper = { ...read("invoice_document"), missing: ["SELLER_ADDRESS"] };
    const at = (canSetAddress: boolean) => show(createElement(PaperScreen, { slug: "acme", kind: "invoice", paper, canSetAddress }));
    expect(at(true)).toContain("/entry/set_business_address");
    expect(at(false)).not.toContain("set_business_address");
  });

  it("never claim nobody owes when the reminder wording can't be read", () => {
    expect(show(createElement(ReminderWording, { customers: [], total: 0 }))).toContain("Nobody needs a reminder");
    expect(show(createElement(ReminderWording, { customers: [{ odd: 1 }], total: 5 }))).not.toContain("Nobody needs a reminder");
    expect(show(createElement(ReminderWording, { customers: [{ partyName: "Kiran", message: "Please pay" }], total: 5 }))).toContain("Please pay");
  });
});

describe("Needs you", () => {
  const row = (id: string): NeedsRow => ({ id, kind: "draft", what: "Bill", title: `Bill ${id}`, who: "Prepared by Farah Ali", source: "From Bill 119", note: "", href: `/books/acme/draft/${id}`, cta: "Review" });
  const today = (needs: NeedsYou) => show(createElement(NeedsYouToday, { slug: "acme", needs }));

  it("shows a few on Today and the rest behind a link, and nothing at all when it can't", () => {
    const html = today({ state: "ready", rows: ["1", "2", "3", "4", "5"].map(row), later: [], missing: [], next: null });
    expect(html.match(/Review/g)).toHaveLength(4);
    expect(html).toContain("See everything");
    expect(html).toContain("Prepared by Farah Ali. From Bill 119.");
    expect(today({ state: "down" }) + today({ state: "ready", rows: [], later: [], missing: [], next: null })).toBe("");
  });

  it("hides the counts for a firm while MyCA sends none", () => {
    expect(countLine(null)).not.toMatch(/\d/);
    expect(countLine({ drafts: 2, exceptions: 1, remindersDue: 0 })).toBe("Books: 2 drafts, 1 to sort out");
    expect(countLine({ drafts: 0, exceptions: 0, remindersDue: 0 })).toBe("Books: nothing waiting");
  });
});

describe("a bill's paper", () => {
  it("can be opened from the bill it belongs to", () => {
    const bill = read("list_bills").bills[0]!;
    const page = (documentSha256: string | null) => show(createElement(Bills, { slug: "acme", bills: [{ ...bill, documentSha256 } as typeof bill], next: null, dues: null }));
    expect(page("ab".repeat(32))).toContain("Get the paper");
    expect(page(null)).not.toContain("Get the paper");
  });
});

describe("the old invoice and cash pages", () => {
  it("stay read only, with a link to Books for a company that has them", () => {
    const page = (href: string | null) => show(createElement(RetiredBooks, { title: "Earlier invoices", rows: [], capitalHref: "/capital", door: href ? { linked: true, href } : null }));
    expect(page("/books/acme/sales")).toContain('href="/books/acme/sales"');
    expect(page(null)).not.toContain("/books/");
  });
});
