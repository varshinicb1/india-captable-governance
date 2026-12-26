import type { BooksResult, PassFor } from "./client";
import { askBooks } from "./daily";
import { findParty } from "./find";

/** The files a person can take away. Each is MyCA's own, passed on untouched. */
export const DOWNLOADS = ["profit-and-loss", "balance-sheet", "cash-flow", "customer-statement", "trial-balance", "tally"] as const;
export interface DownloadAsk {
  file: (typeof DOWNLOADS)[number];
  from?: string;
  to?: string;
  /** The customer's account id, for a statement. */
  for?: string;
}
export interface BooksFile {
  name: string;
  type: string;
  body: string | Uint8Array<ArrayBuffer>;
}

/** A name that can't break out of the header it is sent in. */
const safeName = (name: string) => name.replace(/[^\w.-]+/g, "_").slice(0, 120) || "books";
const csv = (r: BooksResult<{ fileName: string; csv: string }>): BooksResult<BooksFile> =>
  // The mark in front makes Excel read the rupee sign and Indian names correctly.
  r.ok ? { ok: true, data: { name: safeName(r.data.fileName), type: "text/csv; charset=utf-8", body: `\uFEFF${r.data.csv}` } } : r;

export async function fetchDownload(who: PassFor, ask: DownloadAsk): Promise<BooksResult<BooksFile>> {
  const range = { from: ask.from, to: ask.to };
  switch (ask.file) {
    case "profit-and-loss":
      return csv(await askBooks(who, "reports", "profit_and_loss", range));
    case "cash-flow":
      return csv(await askBooks(who, "reports", "cash_flow_statement", range));
    case "balance-sheet":
      return csv(await askBooks(who, "reports", "balance_sheet", { asOf: ask.to }));
    case "customer-statement": {
      const party = await findParty(who, "sales", "customer", ask.for ?? "");
      return party.ok ? csv(await askBooks(who, "sales", "customer_statement", { party: party.data.name })) : party;
    }
    case "trial-balance": {
      const r = await askBooks(who, "reports", "export_xlsx", { report: "trial_balance" });
      return r.ok ? { ok: true, data: { name: safeName(r.data.fileName), type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body: new Uint8Array(Buffer.from(r.data.xlsxBase64, "base64")) } } : r;
    }
    case "tally": {
      const r = await askBooks(who, "reports", "export_tally");
      return r.ok ? { ok: true, data: { name: safeName(r.data.fileName), type: "application/xml; charset=utf-8", body: r.data.xml } } : r;
    }
  }
}
