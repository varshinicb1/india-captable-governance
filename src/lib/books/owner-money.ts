import type { Answer } from "./answers";
import type { PassRole } from "./roles";
import { day, rupees } from "./format";

/** Starting balances and what the owner puts in, lends or takes out: who may touch them, and how they read. */

/** Changes MyCA refuses for some roles. We don't offer those, or ask. Every other change is open to each role. */
const ONLY: Record<string, readonly PassRole[]> = {
  record_opening_balance: ["owner", "accountant"],
  record_owner_money: ["owner", "accountant"],
  correct_owner_entry: ["owner", "accountant"],
  check_owner_entries: ["accountant"],
  set_business_address: ["owner"],
};
export const roleMay = (role: PassRole, change: string): boolean => !Object.hasOwn(ONLY, change) || ONLY[change]!.includes(role);

/** In MyCA's names. `side`: which way the money went. "Put in" and "lent" are booked differently, so both say which. */
export const OWNER_KINDS = [
  { value: "in", label: "The owner put money in, not to be paid back" },
  { value: "loan", label: "The owner lent money, to be paid back" },
  { value: "out", label: "The owner took money out" },
] as const;

export type OwnerEntry = Answer<"list_owner_entries">["entries"][number];

const WORDS: Record<string, string> = { opening: "Starting balance", in: "The owner put in", loan: "The owner lent", out: "The owner took out" };
export const ownerWords = (kind: string): string => (Object.hasOwn(WORDS, kind) ? WORDS[kind]! : kind);
export const inOneLine = (e: OwnerEntry): string => [`${ownerWords(e.kind)} ${rupees(e.amount)}`, e.accountLabel, day(e.date, true)].filter(Boolean).join(", ");

/** MyCA corrects an entry once, and never one that came from a bank line. */
export const canCorrect = (e: OwnerEntry): boolean => !e.reversed && e.source !== "bank_line";
export const awaitsCheck = (e: OwnerEntry): boolean => !e.reversed && e.caCheck === "waiting";
