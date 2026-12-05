import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb, type Db } from "@/db";
import { logger } from "@/lib/logger";
import { SITE } from "@/lib/site";
import { financialYear, formatDocumentNumber, GST_STATES, isStateCode, taxOnTop } from "@/lib/billing/gst";
import { notesOf, razorpay, requireRazorpayCredentials, verifyOrderSignature, type RzpPayment } from "@/lib/billing/razorpay";
import { ensureBillingSchema, ensureOrg, getDocumentByPayment, insertDocument, nextSequence, rowsOf, withTx, type Executor } from "@/lib/billing/store";
import { getSupplier } from "@/lib/billing/supplier";
import { gstOn, TOPUP_MAX_PAISE, TOPUP_MIN_PAISE, type QuoteLine, type SigningQuote } from "./prices";

/**
 * Prepaid signing balance, one per company. Customers pay for their own Aadhaar eSign, DSC and
 * e-stamp use: they top up through Razorpay (a one-time order, with a GST invoice to the
 * organisation), and each agreement sent through Leegality is charged from the balance before it
 * goes out. Every movement is a ledger row, so the balance can always be explained.
 *
 * Every read and write names the company id; a company can never see or spend another's balance.
 * Money moves are idempotent by a unique `ref` per movement (one charge per envelope, one credit per
 * Razorpay payment), so retries, double clicks and webhook replays never charge or credit twice.
 */

export class WalletError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "WalletError";
  }
}

let ready: Promise<void> | null = null;
export function ensureWalletSchema(): Promise<void> {
  ready ??= (async () => {
    const db = await getDb();
    await ensureBillingSchema(db);
    for (const stmt of [
      sql`CREATE TABLE IF NOT EXISTS "signing_wallets" (
        "company_id" text PRIMARY KEY,
        "org_id" text NOT NULL,
        "balance_paise" bigint NOT NULL DEFAULT 0 CHECK ("balance_paise" >= 0),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )`,
      sql`CREATE TABLE IF NOT EXISTS "signing_wallet_ledger" (
        "id" text PRIMARY KEY,
        "company_id" text NOT NULL,
        "org_id" text NOT NULL,
        "kind" text NOT NULL,
        "amount_paise" bigint NOT NULL,
        "balance_after" bigint,
        "ref" text NOT NULL UNIQUE,
        "envelope_id" text,
        "description" text NOT NULL,
        "lines" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "document_id" text,
        "rzp_payment_id" text,
        "actor" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now()
      )`,
      sql`CREATE INDEX IF NOT EXISTS "signing_wallet_ledger_company_idx" ON "signing_wallet_ledger" ("company_id", "created_at")`,
      sql`CREATE TABLE IF NOT EXISTS "signing_topups" (
        "id" text PRIMARY KEY,
        "company_id" text NOT NULL,
        "org_id" text NOT NULL,
        "rzp_order_id" text NOT NULL UNIQUE,
        "credit_paise" bigint NOT NULL,
        "total_paise" bigint NOT NULL,
        "status" text NOT NULL DEFAULT 'created',
        "rzp_payment_id" text,
        "created_by" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "paid_at" timestamptz
      )`,
      sql`CREATE INDEX IF NOT EXISTS "signing_topups_company_idx" ON "signing_topups" ("company_id", "created_at")`,
    ]) {
      await db.execute(stmt);
    }
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(10).toString("hex")}`;

async function db(): Promise<Db> {
  await ensureWalletSchema();
  return getDb();
}

// ── Reading ─────────────────────────────────────────────────────────────────

export async function getBalance(companyId: string, conn?: Executor): Promise<number> {
  const d = conn ?? (await db());
  const r = rowsOf(await d.execute(sql`SELECT "balance_paise" FROM "signing_wallets" WHERE "company_id" = ${companyId}`))[0];
  return Number(r?.balance_paise ?? 0);
}

export interface LedgerEntry {
  id: string;
  kind: "topup" | "charge" | "refund" | "reversal";
  amountPaise: number;
  balanceAfter: number | null;
  description: string;
  lines: QuoteLine[];
  envelopeId: string | null;
  documentId: string | null;
  createdAt: string;
}

export async function listLedger(companyId: string, limit = 50): Promise<LedgerEntry[]> {
  const d = await db();
  const rows = rowsOf(
    await d.execute(sql`
      SELECT * FROM "signing_wallet_ledger" WHERE "company_id" = ${companyId}
      ORDER BY "created_at" DESC, "id" DESC LIMIT ${Math.min(Math.max(limit, 1), 200)}`),
  );
  return rows.map((r) => ({
    id: String(r.id),
    kind: String(r.kind) as LedgerEntry["kind"],
    amountPaise: Number(r.amount_paise),
    balanceAfter: r.balance_after === null || r.balance_after === undefined ? null : Number(r.balance_after),
    description: String(r.description),
    lines: (typeof r.lines === "string" ? JSON.parse(r.lines) : r.lines) as QuoteLine[],
    envelopeId: r.envelope_id ? String(r.envelope_id) : null,
    documentId: r.document_id ? String(r.document_id) : null,
    createdAt: (r.created_at instanceof Date ? r.created_at : new Date(String(r.created_at))).toISOString(),
  }));
}

// ── Moving money ────────────────────────────────────────────────────────────

async function addToBalance(conn: Executor, companyId: string, orgId: string, paise: number): Promise<number> {
  const r = rowsOf(
    await conn.execute(sql`
      INSERT INTO "signing_wallets" ("company_id", "org_id", "balance_paise") VALUES (${companyId}, ${orgId}, ${paise})
      ON CONFLICT ("company_id") DO UPDATE SET "balance_paise" = "signing_wallets"."balance_paise" + EXCLUDED."balance_paise", "updated_at" = now()
      RETURNING "balance_paise"`),
  )[0];
  return Number(r!.balance_paise);
}

export type ChargeResult = { ok: true; balancePaise: number } | { ok: false; balancePaise: number; shortPaise: number; message: string };

/**
 * Takes the price of sending an agreement from the balance, before it goes to Leegality.
 * One charge per envelope. Refuses (and changes nothing) when the balance is too low.
 */
export async function chargeForSend(input: {
  companyId: string;
  orgId: string;
  envelopeId: string;
  title: string;
  quote: SigningQuote;
  actor: string;
}): Promise<ChargeResult> {
  const d = await db();
  const amount = input.quote.totalPaise;
  if (amount <= 0) return { ok: true, balancePaise: await getBalance(input.companyId, d) };
  const ref = `charge:${input.envelopeId}`;
  const inserted = rowsOf(
    await d.execute(sql`
      INSERT INTO "signing_wallet_ledger" ("id", "company_id", "org_id", "kind", "amount_paise", "ref", "envelope_id", "description", "lines", "actor")
      VALUES (${newId("swl")}, ${input.companyId}, ${input.orgId}, 'charge', ${-amount}, ${ref}, ${input.envelopeId},
        ${`Sent "${input.title.slice(0, 120)}"`}, ${JSON.stringify(input.quote.lines)}::jsonb, ${input.actor.slice(0, 200)})
      ON CONFLICT ("ref") DO NOTHING RETURNING "id"`),
  )[0];
  if (!inserted) {
    // Already charged for this envelope (a retry of the same send).
    return { ok: true, balancePaise: await getBalance(input.companyId, d) };
  }
  const debited = rowsOf(
    await d.execute(sql`
      UPDATE "signing_wallets" SET "balance_paise" = "balance_paise" - ${amount}, "updated_at" = now()
      WHERE "company_id" = ${input.companyId} AND "balance_paise" >= ${amount}
      RETURNING "balance_paise"`),
  )[0];
  if (!debited) {
    await d.execute(sql`DELETE FROM "signing_wallet_ledger" WHERE "id" = ${String(inserted.id)} AND "company_id" = ${input.companyId}`);
    const balance = await getBalance(input.companyId, d);
    return {
      ok: false,
      balancePaise: balance,
      shortPaise: amount - balance,
      message: `This needs ${rupeesText(amount)} from the signing balance and ${balance > 0 ? `only ${rupeesText(balance)} is left` : "the balance is empty"}. Add money to the signing balance, or send it with the free simple e-signature.`,
    };
  }
  const balance = Number(debited.balance_paise);
  await d.execute(sql`UPDATE "signing_wallet_ledger" SET "balance_after" = ${balance} WHERE "id" = ${String(inserted.id)}`);
  return { ok: true, balancePaise: balance };
}

/** Puts a charge back when Leegality refused the document, so the agreement can be sent again. */
export async function reverseCharge(companyId: string, envelopeId: string, reason: string): Promise<void> {
  const d = await db();
  const row = rowsOf(
    await d.execute(sql`
      UPDATE "signing_wallet_ledger" SET "ref" = ${`charge:${envelopeId}:failed:${Date.now()}`}
      WHERE "ref" = ${`charge:${envelopeId}`} AND "company_id" = ${companyId}
      RETURNING "org_id", "amount_paise"`),
  )[0];
  if (!row) return;
  const amount = -Number(row.amount_paise);
  const balance = await addToBalance(d, companyId, String(row.org_id), amount);
  await d.execute(sql`
    INSERT INTO "signing_wallet_ledger" ("id", "company_id", "org_id", "kind", "amount_paise", "balance_after", "ref", "envelope_id", "description", "actor")
    VALUES (${newId("swl")}, ${companyId}, ${String(row.org_id)}, 'reversal', ${amount}, ${balance}, ${`reversal:${envelopeId}:${Date.now()}`},
      ${envelopeId}, ${`Not sent: ${reason.slice(0, 160)}`}, 'Stakethread')`);
}

/**
 * When an agreement is withdrawn, gives back the signature price for each signer who had not signed
 * (Leegality uses a signing credit only when someone signs). E-stamp paper and duty are not refunded:
 * the paper is already issued in the company's name. Once per envelope.
 */
export async function refundUnsigned(companyId: string, envelopeId: string, unsigned: number, actor: string): Promise<number> {
  if (unsigned <= 0) return 0;
  const d = await db();
  const charge = rowsOf(
    await d.execute(sql`SELECT "org_id", "lines" FROM "signing_wallet_ledger" WHERE "ref" = ${`charge:${envelopeId}`} AND "company_id" = ${companyId}`),
  )[0];
  if (!charge) return 0;
  const lines = (typeof charge.lines === "string" ? JSON.parse(charge.lines) : charge.lines) as QuoteLine[];
  const signer = lines.find((l) => l.key === "signer");
  if (!signer) return 0;
  const qty = Math.min(unsigned, signer.quantity);
  const amount = qty * signer.unitPaise;
  if (amount <= 0) return 0;
  return withTx(d, async (tx) => {
    const ins = rowsOf(
      await tx.execute(sql`
        INSERT INTO "signing_wallet_ledger" ("id", "company_id", "org_id", "kind", "amount_paise", "ref", "envelope_id", "description", "lines", "actor")
        VALUES (${newId("swl")}, ${companyId}, ${String(charge.org_id)}, 'refund', ${amount}, ${`refund:${envelopeId}`}, ${envelopeId},
          ${`Withdrawn: ${qty} unsigned ${qty === 1 ? "signature" : "signatures"} returned`},
          ${JSON.stringify([{ ...signer, quantity: qty, amountPaise: amount }])}::jsonb, ${actor.slice(0, 200)})
        ON CONFLICT ("ref") DO NOTHING RETURNING "id"`),
    )[0];
    if (!ins) return 0;
    const balance = await addToBalance(tx, companyId, String(charge.org_id), amount);
    await tx.execute(sql`UPDATE "signing_wallet_ledger" SET "balance_after" = ${balance} WHERE "id" = ${String(ins.id)}`);
    return amount;
  });
}

// ── Top-ups through Razorpay ────────────────────────────────────────────────

export interface TopupCompany {
  companyId: string;
  orgId: string;
  name: string;
  /** Company's state name (e.g. "Karnataka"), used as place of supply when the organisation has no billing profile. */
  state: string;
}

export interface TopupSession {
  keyId: string;
  orderId: string;
  creditPaise: number;
  gstPaise: number;
  totalPaise: number;
  description: string;
  prefill: { name: string; email: string };
}

function stateCodeFor(name: string): string | null {
  const n = name.trim().toLowerCase();
  return Object.entries(GST_STATES).find(([, v]) => v.toLowerCase() === n)?.[0] ?? null;
}

export async function startTopup(company: TopupCompany, creditPaise: number, actor: { userId: string; email: string; name: string }): Promise<TopupSession> {
  if (!Number.isInteger(creditPaise) || creditPaise < TOPUP_MIN_PAISE || creditPaise > TOPUP_MAX_PAISE) {
    throw new WalletError(`Add between ${rupeesText(TOPUP_MIN_PAISE)} and ${rupeesText(TOPUP_MAX_PAISE)} at a time, in whole rupees.`, 400, "bad_amount");
  }
  if (creditPaise % 100 !== 0) throw new WalletError("Add a whole number of rupees.", 400, "bad_amount");
  const { keyId } = requireRazorpayCredentials();
  const d = await db();
  const org = await ensureOrg(d, company.orgId);
  const gst = gstOn(creditPaise);
  const total = creditPaise + gst;
  const id = newId("stu");
  const order = await razorpay.createOrder({
    amountPaise: total,
    receipt: id.slice(0, 40),
    notes: { kind: "signing_topup", topup_ref: id, company_id: company.companyId, org_id: company.orgId, credit_paise: String(creditPaise) },
  });
  await d.execute(sql`
    INSERT INTO "signing_topups" ("id", "company_id", "org_id", "rzp_order_id", "credit_paise", "total_paise", "created_by")
    VALUES (${id}, ${company.companyId}, ${company.orgId}, ${order.id}, ${creditPaise}, ${total}, ${actor.userId})`);
  return {
    keyId,
    orderId: order.id,
    creditPaise,
    gstPaise: gst,
    totalPaise: total,
    description: `Signing balance for ${company.name}`.slice(0, 250),
    prefill: { name: org.legalName || company.name, email: org.billingEmail || actor.email },
  };
}

/** The browser's confirmation after Razorpay Checkout. The webhook does the same; both are idempotent. */
export async function confirmTopup(companyId: string, input: { orderId: string; paymentId: string; signature: string }): Promise<number> {
  const { keySecret } = requireRazorpayCredentials();
  if (!verifyOrderSignature(input.orderId, input.paymentId, input.signature, keySecret)) {
    throw new WalletError("We couldn't verify this payment. If you were charged, the balance updates automatically in a few minutes.", 400, "bad_signature");
  }
  const d = await db();
  const topup = rowsOf(await d.execute(sql`SELECT "id" FROM "signing_topups" WHERE "rzp_order_id" = ${input.orderId} AND "company_id" = ${companyId}`))[0];
  if (!topup) throw new WalletError("Top-up not found.", 404, "not_found");
  const payment = await razorpay.fetchPayment(input.paymentId);
  await creditFromPayment(payment);
  return getBalance(companyId, d);
}

/**
 * Credits the balance for a captured Razorpay payment on one of our top-up orders and issues the GST
 * invoice. Checks the payment against the order we created (amount, order id), never against notes alone.
 * Returns "credited", "duplicate" or "ignored".
 */
export async function creditFromPayment(payment: RzpPayment): Promise<"credited" | "duplicate" | "ignored"> {
  if (payment.status !== "captured" || !payment.order_id) return "ignored";
  const d = await db();
  const topup = rowsOf(await d.execute(sql`SELECT * FROM "signing_topups" WHERE "rzp_order_id" = ${payment.order_id}`))[0];
  if (!topup) return "ignored";
  if (Number(topup.total_paise) !== payment.amount || payment.currency !== "INR") {
    logger.error("Signing top-up amount does not match its order", { orderId: payment.order_id, paymentId: payment.id });
    return "ignored";
  }
  const companyId = String(topup.company_id);
  const orgId = String(topup.org_id);
  const credit = Number(topup.credit_paise);
  return withTx(d, async (tx) => {
    const ins = rowsOf(
      await tx.execute(sql`
        INSERT INTO "signing_wallet_ledger" ("id", "company_id", "org_id", "kind", "amount_paise", "ref", "description", "rzp_payment_id", "actor")
        VALUES (${newId("swl")}, ${companyId}, ${orgId}, 'topup', ${credit}, ${`topup:${payment.id}`}, 'Added to the signing balance', ${payment.id}, 'Razorpay')
        ON CONFLICT ("ref") DO NOTHING RETURNING "id"`),
    )[0];
    if (!ins) return "duplicate" as const;
    const balance = await addToBalance(tx, companyId, orgId, credit);
    const documentId = await issueTopupInvoice(tx, { orgId, companyId, credit, payment });
    await tx.execute(sql`UPDATE "signing_wallet_ledger" SET "balance_after" = ${balance}, "document_id" = ${documentId} WHERE "id" = ${String(ins.id)}`);
    await tx.execute(sql`
      UPDATE "signing_topups" SET "status" = 'paid', "rzp_payment_id" = ${payment.id}, "paid_at" = now()
      WHERE "rzp_order_id" = ${payment.order_id!} AND "company_id" = ${companyId}`);
    return "credited" as const;
  });
}

/** For the Razorpay webhook: true when this payment belongs to a signing top-up. */
export function isTopupPayment(payment: RzpPayment | null | undefined): payment is RzpPayment {
  return Boolean(payment && notesOf(payment).kind === "signing_topup" && payment.order_id);
}

async function issueTopupInvoice(tx: Executor, p: { orgId: string; companyId: string; credit: number; payment: RzpPayment }): Promise<string | null> {
  const existing = await getDocumentByPayment(tx, p.payment.id);
  if (existing) return existing.id;
  const org = await ensureOrg(tx, p.orgId);
  const startupId = p.companyId.startsWith("startup:") ? p.companyId.slice("startup:".length) : p.companyId;
  const company = rowsOf(await tx.execute(sql`SELECT "name", "state" FROM "startups" WHERE "id" = ${startupId}`))[0];
  const supplier = getSupplier();
  const hasProfile = Boolean(org.legalName && org.stateCode);
  const stateCode = hasProfile ? org.stateCode! : (stateCodeFor(String(company?.state ?? "")) ?? supplier.stateCode!);
  const placeOfSupply = isStateCode(stateCode) ? stateCode : supplier.stateCode!;
  const tax = taxOnTop(p.credit, supplier.stateCode!, placeOfSupply, supplier.registered);
  if (tax.totalPaise !== p.payment.amount) {
    // GST was worked out the same way at checkout; a mismatch means the rate changed in between.
    logger.warn("Top-up GST differs from the amount paid", { paymentId: p.payment.id });
  }
  const issuedAt = new Date(p.payment.created_at * 1000);
  const fy = financialYear(issuedAt);
  const seq = await nextSequence(tx, `invoice:${fy}`);
  const id = `bdoc_${crypto.randomBytes(10).toString("hex")}`;
  await insertDocument(tx, {
    id,
    orgId: p.orgId,
    kind: "invoice",
    number: formatDocumentNumber(supplier.invoicePrefix, fy, seq),
    fy,
    subscriptionId: null,
    relatedDocumentId: null,
    rzpPaymentId: p.payment.id,
    rzpRefundId: null,
    planCode: "starter",
    companies: 1,
    description: `${SITE.name} prepaid signing balance (Aadhaar eSign, DSC and e-stamp through Leegality) for ${String(company?.name ?? "your company")}`,
    periodStart: null,
    periodEnd: null,
    taxablePaise: tax.taxablePaise,
    cgstPaise: tax.cgstPaise,
    sgstPaise: tax.sgstPaise,
    igstPaise: tax.igstPaise,
    totalPaise: tax.totalPaise,
    placeOfSupply,
    customer: hasProfile
      ? { name: org.legalName, gstin: org.gstin, stateCode: org.stateCode, address: org.address, email: org.billingEmail }
      : { name: String(company?.name ?? ""), gstin: null, stateCode: placeOfSupply, address: "", email: org.billingEmail },
    supplier: { name: supplier.name, gstin: supplier.gstin, stateCode: supplier.stateCode, address: supplier.address, sac: supplier.sac, registered: supplier.registered },
    status: "paid",
    issuedAt,
  });
  return id;
}

function rupeesText(paise: number) {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
