import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const firms = pgTable("firms", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  registrationNote: text("registration_note").notNull().default("Synthetic demo CA/CS practice — not a real firm"),
  /** "practice" = CA/CS firm managing many companies; "company" = a startup's own workspace. */
  kind: text("kind").notNull().default("practice"),
  /** Country picked at sign-up (ISO 3166-1 alpha-2): the default for companies this organisation adds. */
  country: text("country").notNull().default("IN"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Soft delete: set by the owner; every access check treats a deleted organisation as gone. */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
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
  /** ISO 3166-1 alpha-2 country of registration. Every row before countries existed is India. */
  country: text("country").notNull().default("IN"),
  /** Jurisdiction pack code (src/jurisdictions): "in", "us-de", "gb", "ca", or "basic-<cc>". */
  jurisdiction: text("jurisdiction").notNull().default("in"),
  /** ISO 4217 reporting currency for every amount on this company's records. */
  currency: text("currency").notNull().default("INR"),
  /** Entity type id from the pack ("private", "opc", "llp", "c-corp", "ltd"); null = pack default. */
  entityType: text("entity_type"),
  /**
   * Currency-neutral copies of the *_inr amounts (expand step of expand-then-contract). A database trigger keeps
   * them equal to the *_inr columns on every insert and update, so readers can move over one by one; the *_inr
   * columns are dropped only after every reader and writer uses these.
   */
  faceValue: doublePrecision("face_value"),
  latestValuation: doublePrecision("latest_valuation"),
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
  /** Currency-neutral copy of invested_inr, kept in sync by trigger (see startups.faceValue). */
  investedAmount: doublePrecision("invested_amount"),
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
  /** Currency-neutral copies of strike_inr, cap_inr and paid_to_date_inr, kept in sync by trigger. */
  strikePrice: doublePrecision("strike_price"),
  capAmount: doublePrecision("cap_amount"),
  paidToDate: doublePrecision("paid_to_date"),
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

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  seq: integer("seq").notNull().unique(),
  // No foreign key on purpose: the id is part of the entry's hash and must outlive a deleted company.
  startupId: uuid("startup_id"),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  resourceType: text("resource_type").notNull(),
  resourceId: text("resource_id").notNull(),
  summary: text("summary").notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  prevHash: text("prev_hash").notNull(),
  entryHash: text("entry_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceUsers = pgTable("workspace_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role").notNull().default("ca_cs"),
  authProvider: text("auth_provider").notNull().default("password"),
  googleSub: text("google_sub"),
  avatarUrl: text("avatar_url"),
  firmName: text("firm_name").notNull().default("Mehta & Kulkarni CA/CS Associates (Synthetic Demo)"),
  passwordHash: text("password_hash").notNull(),
  mfaSecretEnc: text("mfa_secret_enc"),
  mfaEnabled: boolean("mfa_enabled").notNull().default(false),
  sessionVersion: integer("session_version").notNull().default(1),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  /** Organisation the user is currently working in (they may belong to several). */
  activeFirmId: uuid("active_firm_id"),
  title: text("title"),
  phone: text("phone"),
  /** scrypt hashes of single-use MFA recovery codes. */
  mfaRecoveryCodes: jsonb("mfa_recovery_codes").$type<string[]>().notNull().default([]),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Per-company stakeholder profile: the details statutory registers and filing forms need
 * (PAN, address, residency) that the cap table itself does not hold.
 */
export const stakeholders = pgTable(
  "stakeholders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    startupId: uuid("startup_id").notNull().references(() => startups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    holderType: text("holder_type").notNull().default("investor"),
    category: text("category").notNull().default("individual"),
    email: text("email"),
    pan: text("pan"),
    address: text("address"),
    nationality: text("nationality"),
    residentStatus: text("resident_status").notNull().default("unknown"),
    fatherOrSpouseName: text("father_or_spouse_name"),
    occupation: text("occupation"),
    folio: text("folio"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("stakeholders_startup_name_idx").on(t.startupId, t.name)],
);

/**
 * Append-only ledger of securities events (allotments, transfers, grants, cancellations).
 * Statutory registers and filing packs are derived from it, so it is the company's history,
 * while `instruments` stays the current-state cap table.
 */
export const securitiesEvents = pgTable(
  "securities_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    startupId: uuid("startup_id").notNull().references(() => startups.id, { onDelete: "cascade" }),
    instrumentId: uuid("instrument_id").references(() => instruments.id, { onDelete: "set null" }),
    eventType: text("event_type").notNull(),
    eventDate: text("event_date").notNull(),
    kind: text("kind").notNull(),
    series: text("series").notNull(),
    holder: text("holder").notNull(),
    counterparty: text("counterparty"),
    quantity: doublePrecision("quantity").notNull().default(0),
    pricePerUnit: doublePrecision("price_per_unit").notNull().default(0),
    amountInr: doublePrecision("amount_inr").notNull().default(0),
    /** Currency-neutral copy of amount_inr, kept in sync by trigger (see startups.faceValue). */
    amount: doublePrecision("amount"),
    source: text("source").notNull().default("manual"),
    batchId: uuid("batch_id"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("securities_events_startup_idx").on(t.startupId, t.eventDate)],
);

export const importBatches = pgTable("import_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  startupId: uuid("startup_id").notNull().references(() => startups.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  format: text("format").notNull(),
  mode: text("mode").notNull(),
  rowsImported: integer("rows_imported").notNull().default(0),
  actor: text("actor").notNull(),
  summary: jsonb("summary").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Review status of a generated filing pack (packs themselves are derived from the ledger on every read). */
export const filingStatuses = pgTable(
  "filing_statuses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    startupId: uuid("startup_id").notNull().references(() => startups.id, { onDelete: "cascade" }),
    packKey: text("pack_key").notNull(),
    form: text("form").notNull(),
    status: text("status").notNull().default("to_prepare"),
    srn: text("srn"),
    filedOn: text("filed_on"),
    reviewer: text("reviewer"),
    updatedBy: text("updated_by").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("filing_statuses_pack_idx").on(t.startupId, t.packKey)],
);

/** Organisation-level role (owner, admin, professional, billing_admin, viewer). One row per user per organisation. */
export const orgMemberships = pgTable(
  "org_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => workspaceUsers.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    invitedBy: uuid("invited_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("org_memberships_firm_user_uq").on(t.firmId, t.userId), index("org_memberships_user_idx").on(t.userId)],
);

/** Company-level role (company_admin, founder, investor, employee, auditor). Scoped to one startup. */
export const companyMemberships = pgTable(
  "company_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    startupId: uuid("startup_id").notNull().references(() => startups.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => workspaceUsers.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    /** For investors / ESOP holders: the cap-table holder name whose holdings they may see. */
    holderName: text("holder_name"),
    invitedBy: uuid("invited_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("company_memberships_startup_user_uq").on(t.startupId, t.userId),
    index("company_memberships_user_idx").on(t.userId),
  ],
);

/** Pending invitations. Only a SHA-256 hash of the emailed token is stored. */
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firmId: uuid("firm_id").notNull().references(() => firms.id, { onDelete: "cascade" }),
    startupId: uuid("startup_id").references(() => startups.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role").notNull(),
    holderName: text("holder_name"),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: uuid("invited_by").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("invitations_firm_idx").on(t.firmId), index("invitations_email_idx").on(t.email)],
);

/** Single-use tokens for email verification, password reset and email change. Only hashes are stored. */
export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => workspaceUsers.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    payload: jsonb("payload").$type<Record<string, string>>().notNull().default({}),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("auth_tokens_user_idx").on(t.userId)],
);

/** Server-side session registry so individual devices can be listed and signed out. */
export const userSessions = pgTable(
  "user_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => workspaceUsers.id, { onDelete: "cascade" }),
    mfaVerified: boolean("mfa_verified").notNull().default(false),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    authMethod: text("auth_method").notNull().default("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("user_sessions_user_idx").on(t.userId)],
);
