import { boolean, doublePrecision, integer, pgTable, text, timestamp, uuid, jsonb } from "drizzle-orm/pg-core";

export const firms = pgTable("firms", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  registrationNote: text("registration_note").notNull().default("Synthetic demo CA/CS practice — not a real firm"),
});

export const startups = pgTable("startups", {
  id: uuid("id").primaryKey().defaultRandom(),
  firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  cin: text("cin").notNull(),
  sector: text("sector").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  stage: text("stage").notNull(),
  incorporationYear: integer("incorporation_year").notNull(),
  faceValueInr: doublePrecision("face_value_inr").notNull().default(10),
  authorisedShares: integer("authorised_shares").notNull(),
  latestValuationInr: doublePrecision("latest_valuation_inr").notNull().default(0),
  founderName: text("founder_name").notNull(),
  summary: text("summary").notNull(),
  nextAction: text("next_action").notNull(),
});

export const instruments = pgTable("instruments", {
  id: uuid("id").primaryKey().defaultRandom(),
  startupId: uuid("startup_id").notNull().references(() => startups.id, { onDelete: "cascade" }),
  holder: text("holder").notNull(),
  holderType: text("holder_type").notNull(),
  kind: text("kind").notNull(),
  series: text("series").notNull(),
  shares: doublePrecision("shares").notNull().default(0),
  vestedShares: doublePrecision("vested_shares").notNull().default(0),
  investedInr: doublePrecision("invested_inr").notNull().default(0),
  conversionRatio: doublePrecision("conversion_ratio").notNull().default(1),
  liqMultiple: doublePrecision("liq_multiple").notNull().default(1),
  participating: boolean("participating").notNull().default(false),
  participationCapMultiple: doublePrecision("participation_cap_multiple").notNull().default(0),
  seniority: integer("seniority").notNull().default(1),
  strikeInr: doublePrecision("strike_inr").notNull().default(0),
  interestPct: doublePrecision("interest_pct").notNull().default(0),
  discountPct: doublePrecision("discount_pct").notNull().default(0),
  capInr: doublePrecision("cap_inr").notNull().default(0),
  paidToDateInr: doublePrecision("paid_to_date_inr").notNull().default(0),
  accruedYears: doublePrecision("accrued_years").notNull().default(0),
  issueDate: text("issue_date"),
  notes: text("notes"),
});

export const drafts = pgTable("drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  startupId: uuid("startup_id").notNull().references(() => startups.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  inputs: jsonb("inputs").$type<Record<string, string>>().notNull(),
  body: text("body").notNull(),
  generator: text("generator").notNull().default("local-template"),
  status: text("status").notNull().default("draft"),
  reviewer: text("reviewer"),
  reviewNotes: text("review_notes"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  startupId: uuid("startup_id").notNull().references(() => startups.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  category: text("category").notNull(),
  sizeLabel: text("size_label").notNull(),
  description: text("description").notNull(),
});

export const shareLinks = pgTable("share_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  startupId: uuid("startup_id").notNull().references(() => startups.id, { onDelete: "cascade" }),
  documentId: uuid("document_id").references(() => documents.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  recipientLabel: text("recipient_label").notNull(),
  role: text("role").notNull(),
  watermark: text("watermark").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
