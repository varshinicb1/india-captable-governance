import { z } from "zod";

export const instrumentInputSchema = z.object({
  holder: z.string().trim().min(1, "Stakeholder name is required").max(160),
  holderType: z.enum(["founder", "investor", "employee", "advisor", "pool"]),
  kind: z.enum(["equity", "ccps", "ccd", "isafe", "esop_pool", "esop_grant", "phantom", "rev_share"]),
  series: z.string().trim().min(1, "Series or class label is required").max(80),
  shares: z.coerce.number().finite().min(0).default(0),
  vestedShares: z.coerce.number().finite().min(0).default(0),
  investedInr: z.coerce.number().finite().min(0).default(0),
  conversionRatio: z.coerce.number().finite().min(0).default(1),
  liqMultiple: z.coerce.number().finite().min(0).default(1),
  participating: z.boolean().default(false),
  participationCapMultiple: z.coerce.number().finite().min(0).default(0),
  seniority: z.coerce.number().int().min(1).max(20).default(1),
  strikeInr: z.coerce.number().finite().min(0).default(0),
  interestPct: z.coerce.number().finite().min(0).max(100).default(0),
  discountPct: z.coerce.number().finite().min(0).max(99).default(0),
  capInr: z.coerce.number().finite().min(0).default(0),
  paidToDateInr: z.coerce.number().finite().min(0).default(0),
  accruedYears: z.coerce.number().finite().min(0).max(50).default(0),
  issueDate: z.string().trim().max(32).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const instrumentPatchSchema = instrumentInputSchema.partial();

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
