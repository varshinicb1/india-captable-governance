import type { Answer } from "./answers";
import type { BooksResult, PassFor } from "./client";
import { askBooks } from "./daily";

/**
 * Looks one thing up again by its id. Addresses here carry only MyCA's ids, never a name or an amount, because
 * addresses end up in server logs.
 */
const MOST_PAGES = 10;
export const NOT_FOUND = { ok: false, error: "REFUSED", code: "NOT_FOUND", message: "It isn't in these books any more." } as const;

type Party = Answer<"list_parties">["parties"][number];
type Bill = Answer<"list_bills">["bills"][number];

async function search<T>(page: (cursor?: string) => Promise<BooksResult<{ rows: T[]; next: string | null }>>, is: (row: T) => boolean): Promise<BooksResult<T>> {
  let cursor: string | undefined;
  for (let i = 0; i < MOST_PAGES; i++) {
    const r = await page(cursor);
    if (!r.ok) return r;
    const hit = r.data.rows.find(is);
    if (hit) return { ok: true, data: hit };
    if (!r.data.next) break;
    cursor = r.data.next;
  }
  return NOT_FOUND;
}

export const findParty = (who: PassFor, from: "sales" | "purchases", kind: "customer" | "supplier", accountId: string): Promise<BooksResult<Party>> =>
  search(async (cursor) => {
    const r = await askBooks(who, from, "list_parties", { kind, ...(cursor ? { cursor } : {}) });
    return r.ok ? { ok: true, data: { rows: r.data.parties, next: r.data.next } } : r;
  }, (p) => p.accountId === accountId && p.kind === kind);

export const findBill = (who: PassFor, id: string): Promise<BooksResult<Bill>> =>
  search(async (cursor) => {
    const r = await askBooks(who, "purchases", "list_bills", cursor ? { cursor } : {});
    return r.ok ? { ok: true, data: { rows: r.data.bills, next: r.data.next } } : r;
  }, (b) => b.id === id);

/** The bills with something left to pay. */
export async function openBills(who: PassFor): Promise<BooksResult<Bill[]>> {
  const open: Bill[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MOST_PAGES; i++) {
    const r = await askBooks(who, "purchases", "list_bills", cursor ? { cursor } : {});
    if (!r.ok) return r;
    open.push(...r.data.bills.filter((b) => b.outstanding > 0));
    if (!r.data.next) break;
    cursor = r.data.next;
  }
  return { ok: true, data: open };
}
