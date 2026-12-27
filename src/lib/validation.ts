import { moneyAmount, realDate, wholeCount } from "@/lib/input";
import { z } from "zod";

/** An empty date box means "no date". */
const dateOrNone = z.preprocess((v) => (v === "" ? null : v), realDate().nullable().optional());

const instrumentFields = {
  holder: z.string().trim().min(1, "Stakeholder name is required").max(160),
  holderType: z.enum(["founder", "investor", "employee", "advisor", "pool"]),
  kind: z.enum(["equity", "ccps", "ccd", "isafe", "esop_pool", "esop_grant", "phantom", "rev_share", "warrant", "sar"]),
  series: z.string().trim().min(1, "Series or class label is required").max(80),
  shares: wholeCount("Shares"),
  vestedShares: wholeCount("Vested shares"),
  investedInr: moneyAmount("Amount invested"),
  conversionRatio: moneyAmount("Conversion ratio", 1e6),
  liqMultiple: moneyAmount("Liquidation multiple", 1000),
  participating: z.boolean(),
  participationCapMultiple: moneyAmount("Participation cap", 1000),
  seniority: z.coerce.number().int().min(1).max(20),
  strikeInr: moneyAmount("Exercise price"),
  interestPct: moneyAmount("Interest", 100),
  discountPct: moneyAmount("Discount", 99),
  capInr: moneyAmount("Valuation cap"),
  paidToDateInr: moneyAmount("Paid to date"),
  accruedYears: moneyAmount("Years accrued", 50),
  issueDate: dateOrNone,
  notes: z.string().trim().max(500).nullable().optional(),
};

export const instrumentInputSchema = z.object({
  ...instrumentFields,
  shares: instrumentFields.shares.default(0),
  vestedShares: instrumentFields.vestedShares.default(0),
  investedInr: instrumentFields.investedInr.default(0),
  conversionRatio: instrumentFields.conversionRatio.default(1),
  liqMultiple: instrumentFields.liqMultiple.default(1),
  participating: instrumentFields.participating.default(false),
  participationCapMultiple: instrumentFields.participationCapMultiple.default(0),
  seniority: instrumentFields.seniority.default(1),
  strikeInr: instrumentFields.strikeInr.default(0),
  interestPct: instrumentFields.interestPct.default(0),
  discountPct: instrumentFields.discountPct.default(0),
  capInr: instrumentFields.capInr.default(0),
  paidToDateInr: instrumentFields.paidToDateInr.default(0),
  accruedYears: instrumentFields.accruedYears.default(0),
});

/** An edit changes only the fields it sends. It has no defaults: those would reset every field left out. */
export const instrumentPatchSchema = z.object(instrumentFields).partial();

export const createDraftSchema = z.object({
  type: z.enum(["board_notice", "board_resolution", "shareholder_resolution", "minutes", "filing_checklist"]),
  useAiPolish: z.boolean().optional().default(false),
  inputs: z.object({
    companyName: z.string().trim().max(200).optional(),
    cin: z.string().trim().max(100).optional(),
    meetingDate: z.string().trim().max(40).default(""),
    meetingTime: z.string().trim().max(40).default(""),
    venue: z.string().trim().max(240).default(""),
    chair: z.string().trim().max(160).default(""),
    agenda: z.string().trim().max(2000).default(""),
    instrument: z.string().trim().max(160).default(""),
    sharesOrAmount: z.string().trim().max(160).default(""),
    allottee: z.string().trim().max(200).default(""),
    issuePrice: z.string().trim().max(120).default(""),
    signatory: z.string().trim().max(160).default(""),
    resolutionKind: z.enum(["Special", "Ordinary"]).optional(),
  }),
});

export const patchDraftSchema = z.object({
  status: z.enum(["draft", "in_review", "reviewed_by_human"]).optional(),
  reviewer: z.string().trim().max(160).nullable().optional(),
  reviewNotes: z.string().trim().max(1000).nullable().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  body: z.string().trim().min(20).max(25_000).optional(),
});

export const createLinkSchema = z.object({
  documentId: z.string().uuid().nullable().optional(),
  recipientLabel: z.string().trim().min(1, "Recipient label is required").max(160),
  role: z.enum(["founder", "ca_cs", "investor", "auditor"]),
  watermark: z.string().trim().max(220).optional(),
  expiresInDays: z.coerce.number().finite().min(0.05).max(365).default(7),
});

export const patchLinkSchema = z.object({
  action: z.enum(["revoke", "extend"]),
  extendDays: z.coerce.number().finite().min(1).max(365).optional().default(7),
});

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const importRowSchema = z.object({
  holder: z.string().trim().min(1).max(160),
  holderType: z.enum(["founder", "investor", "employee", "advisor", "pool"]),
  kind: z.enum(["equity", "ccps", "ccd", "isafe", "esop_pool", "esop_grant", "phantom", "rev_share", "warrant", "sar"]),
  series: z.string().trim().min(1).max(80),
  shares: wholeCount("Shares").default(0),
  vestedShares: wholeCount("Vested shares").default(0),
  investedInr: moneyAmount("Amount invested").default(0),
  strikeInr: moneyAmount("Exercise price").default(0),
  conversionRatio: z.coerce.number().finite().min(0).default(1),
  capInr: z.coerce.number().finite().min(0).default(0),
  discountPct: z.coerce.number().finite().min(0).max(99).default(0),
  interestPct: z.coerce.number().finite().min(0).max(100).default(0),
  issueDate: realDate()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  email: optionalText(200),
  pan: optionalText(20),
  address: optionalText(500),
  nationality: optionalText(80),
  residentStatus: z.enum(["resident", "non_resident", "unknown"]).default("unknown"),
  category: z.enum(["individual", "body_corporate"]).default("individual"),
  folio: optionalText(40),
  notes: optionalText(500),
});

export const importCommitSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  format: z.enum(["csv", "xlsx", "json"]),
  mode: z.enum(["append", "replace"]),
  rows: z.array(importRowSchema).min(1, "Nothing to import").max(5000, "Imports are limited to 5,000 rows at a time"),
});

export const createStartupSchema = z.object({
  name: z.string().trim().min(2, "Company name is required").max(200),
  cin: z.string().trim().max(40).default(""),
  sector: z.string().trim().max(80).default("Unspecified"),
  city: z.string().trim().max(80).default(""),
  state: z.string().trim().max(80).default(""),
  stage: z.string().trim().max(80).default("Private company"),
  incorporationYear: z.coerce.number().int().min(1900).max(2100).default(new Date().getFullYear()),
  faceValueInr: z.coerce.number().finite().positive().max(100_000).default(10),
  authorisedShares: z.coerce.number().int().min(1, "Authorised shares must be at least 1").max(1e12),
  founderName: z.string().trim().max(160).default(""),
  /** ISO country of registration; defaults to the organisation's country. */
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Choose a country from the list.").optional(),
});

export const stakeholderProfileSchema = z.object({
  name: z.string().trim().min(1).max(160),
  holderType: z.enum(["founder", "investor", "employee", "advisor", "pool"]).optional(),
  category: z.enum(["individual", "body_corporate"]).optional(),
  email: optionalText(200),
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .max(20)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => !v || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), "PAN should look like ABCDE1234F"),
  address: optionalText(500),
  nationality: optionalText(80),
  residentStatus: z.enum(["resident", "non_resident", "unknown"]).optional(),
  fatherOrSpouseName: optionalText(160),
  occupation: optionalText(120),
  folio: optionalText(40),
});

export const transferSchema = z.object({
  fromInstrumentId: z.string().uuid(),
  toHolder: z.string().trim().min(1, "Transferee name is required").max(160),
  toHolderType: z.enum(["founder", "investor", "employee", "advisor"]).default("investor"),
  quantity: z.coerce.number().int("Transfer whole shares").positive("Quantity must be more than zero"),
  date: realDate(),
  pricePerShare: z.coerce.number().finite().min(0).default(0),
  toResidentStatus: z.enum(["resident", "non_resident", "unknown"]).default("unknown"),
  toPan: optionalText(20),
  toAddress: optionalText(500),
});

export const filingStatusSchema = z.object({
  packKey: z.string().trim().min(3).max(120),
  form: z.enum(["PAS-3", "MGT-14", "FC-GPR", "FC-TRS", "SH-7", "FLA"]),
  status: z.enum(["to_prepare", "prepared", "filed"]),
  srn: optionalText(40),
  filedOn: realDate()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});
