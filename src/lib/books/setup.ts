import { z } from "zod";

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

const values = <T extends readonly { value: string }[]>(list: T) => list.map((x) => x.value) as [T[number]["value"], ...T[number]["value"][]];
const code = (re: RegExp, message: string) =>
  z.string().trim().toUpperCase().refine((v) => v === "" || re.test(v), message).optional().transform((v) => v || undefined);

export const setupSchema = z
  .object({
    state: z.string().trim().min(2, "Choose the state the company is registered in.").max(60),
    entityType: z.enum(values(ENTITY_TYPES), { message: "Choose the kind of business." }),
    gstScheme: z.enum(values(GST_SCHEMES), { message: "Choose how the company files GST." }),
    gstin: code(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, "Check the GSTIN. It has 15 letters and digits."),
    deductsTds: z.boolean({ message: "Say whether the company deducts TDS." }),
    tan: code(/^[A-Z]{4}\d{5}[A-Z]$/, "Check the TAN. It has 10 letters and digits, like HYDA12345B."),
    pf: z.boolean(),
    esi: z.boolean(),
  })
  .refine((v) => v.gstScheme === "none" || v.gstin, { message: "Enter the GSTIN, or choose “Not registered for GST”.", path: ["gstin"] })
  .refine((v) => !v.deductsTds || v.tan, { message: "Enter the TAN, or say the company doesn't deduct TDS.", path: ["tan"] })
  .transform((v) => ({ ...v, gstin: v.gstScheme === "none" ? undefined : v.gstin, tan: v.deductsTds ? v.tan : undefined }));

/** The person ticks this themselves. It covers MyCA's notice and that they are an adult. */
export const agreeSchema = z.object({ agree: z.literal(true, { message: "Read the privacy notice and tick the box to continue." }) });
