import { z } from "zod";
import { GST_STATES, isStateCode, validateGstin } from "@/lib/billing/gst";

/**
 * The setup answers a person gives when adding books. Shared by the form and the route, so it imports nothing
 * server-only. The field names and values are MyCA's.
 */

export const ENTITY_TYPES = [
  { value: "company", label: "Company (private, public, one person)" },
  { value: "llp", label: "Limited liability partnership (LLP)" },
  { value: "partnership", label: "Partnership firm" },
  { value: "proprietor", label: "Sole proprietor" },
  { value: "huf", label: "Hindu undivided family (HUF)" },
  { value: "trust", label: "Trust" },
  { value: "other", label: "Something else" },
] as const;

export const GST_SCHEMES = [
  { value: "regular", label: "Regular, monthly returns" },
  { value: "qrmp", label: "Regular, quarterly returns (QRMP)" },
  { value: "composition", label: "Composition scheme" },
  { value: "none", label: "Not registered for GST" },
] as const;

/** The trade, in MyCA's words. Optional. */
export const TRADES = [
  { value: "retail", label: "Retail" },
  { value: "fashion", label: "Fashion" },
  { value: "food", label: "Food" },
  { value: "services", label: "Services" },
  { value: "wholesale", label: "Wholesale" },
  { value: "manufacturing", label: "Manufacturing" },
  { value: "other", label: "Something else" },
] as const;

/** MyCA takes the two-digit GST state code, never the name. 97 ("Other Territory") is not a place to register. */
export const STATES = Object.entries(GST_STATES)
  .filter(([value]) => value !== "97")
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label));

const values = <T extends readonly { value: string }[]>(list: T) => list.map((x) => x.value) as [T[number]["value"], ...T[number]["value"][]];
const code = (valid: (v: string) => boolean, message: string) =>
  z.string().trim().toUpperCase().refine((v) => v === "" || valid(v), message).optional().transform((v) => v || undefined);

export const setupSchema = z
  .object({
    state: z.string().refine(isStateCode, "Choose the state the company is registered in."),
    entityType: z.enum(values(ENTITY_TYPES), { message: "Choose the kind of business." }),
    gstScheme: z.enum(values(GST_SCHEMES), { message: "Choose how the company files GST." }),
    gstin: code((v) => validateGstin(v).ok, "Check the GSTIN, including the last character. It has 15 letters and digits."),
    businessType: z.enum(["", ...values(TRADES)], { message: "Choose the trade from the list, or leave it out." }).optional().transform((v) => v || undefined),
    deductsTds: z.boolean({ message: "Say whether the company deducts TDS." }),
    tan: code((v) => /^[A-Z]{4}\d{5}[A-Z]$/.test(v), "Check the TAN. It has 10 letters and digits, like HYDA12345B."),
    pf: z.boolean(),
    esi: z.boolean(),
  })
  .refine((v) => v.gstScheme === "none" || v.gstin, { message: "Enter the GSTIN, or choose “Not registered for GST”.", path: ["gstin"] })
  .refine((v) => !v.deductsTds || v.tan, { message: "Enter the TAN, or say the company doesn't deduct TDS.", path: ["tan"] })
  // An empty GSTIN tells MyCA the company has none, also when its books held one before.
  .transform((v) => ({ ...v, gstin: v.gstScheme === "none" ? "" : v.gstin, tan: v.deductsTds ? v.tan : undefined }));

/** What to tell a person about an answer MyCA turned down, by MyCA's code. */
const REASONS: Record<string, string> = {
  INVALID_STATE_CODE: "Choose the state again. This one wasn't recognised.",
  INVALID_GSTIN: "This GSTIN isn't right. Check every letter and digit, above all the last character.",
  INVALID_TAN: "This TAN isn't right. Check it on a TDS challan or certificate.",
  GST_SCHEME_CONFLICT: "These books already have a GSTIN, so “Not registered for GST” can't be right. Choose how the company files GST.",
};
const FIELD: Record<string, string> = { INVALID_STATE_CODE: "state", INVALID_GSTIN: "gstin", INVALID_TAN: "tan", GST_SCHEME_CONFLICT: "gstScheme" };
/** The same reason at the answer it is about, when the code says which one. */
export const refusedField = (code?: string): Record<string, string[]> | undefined => (FIELD[code ?? ""] ? { [FIELD[code!]!]: [REASONS[code!]!] } : undefined);
export const refusedReason = (code?: string, message?: string): string =>
  REASONS[code ?? ""] ??
  (message ? `One of these answers wasn't accepted: ${message}` : "One of these answers wasn't accepted. Check the state, GSTIN and TAN, then try again.");
export const unfinishedReason = (code?: string): string =>
  `The books are connected, but setup isn't finished. ${REASONS[code ?? ""] ?? "One of these answers couldn't be used. Check them and save again."}`;

/** The person ticks this themselves. It covers MyCA's notice and that they are an adult. */
export const agreeSchema = z.object({ agree: z.literal(true, { message: "Read the privacy notice and tick the box to continue." }) });
