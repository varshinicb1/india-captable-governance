import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, schema } from "@/db";
import { annualValuePaise, firmBillingUnits, gatewayPricing, periodPricePaise } from "./catalog";
import { checkFeature, checkLimit, getEntitlements } from "./entitlements";
import { financialYear, formatDocumentNumber, taxFromInclusive, taxOnTop, unusedValuePaise, validateGstin } from "./gst";
import { verifyCheckoutSignature, verifyWebhookSignature, type RzpSubscription } from "./razorpay";
import {
  BillingError,
  cancelPlan,
  cancelScheduledChange,
  confirmCheckout,
  handleWebhook,
  listOrgDocuments,
  loadState,
  previewChange,
  saveProfile,
  startCheckout,
  startTrial,
  type BillingActor,
} from "./service";
import { setComp } from "./store";

// ---------------------------------------------------------------------------
// Pure maths

describe("plan pricing", () => {
  it("prices the Firm plan at ₹500 per company up to 50, then ₹250", () => {
    expect(periodPricePaise("firm", 1)).toBe(500_00);
    expect(periodPricePaise("firm", 50)).toBe(25_000_00);
    expect(periodPricePaise("firm", 51)).toBe(25_250_00);
    expect(periodPricePaise("firm", 120)).toBe(25_000_00 + 70 * 250_00);
    for (const n of [1, 7, 50, 51, 300]) {
      const { unitPaise, quantity } = gatewayPricing("firm", n);
      expect(unitPaise * quantity).toBe(periodPricePaise("firm", n));
    }
    expect(firmBillingUnits(10)).toBe(20);
  });

  it("prices Startup and Growth yearly in rupees", () => {
    expect(periodPricePaise("startup")).toBe(40_000_00);
    expect(periodPricePaise("growth")).toBe(1_50_000_00);
    expect(annualValuePaise("firm", 10)).toBe(60_000_00);
  });
});

describe("GST", () => {
  it("validates GSTIN format and check digit", () => {
    expect(validateGstin("27aapfu0939f1zv")).toEqual({ ok: true, gstin: "27AAPFU0939F1ZV", stateCode: "27" });
    expect(validateGstin("27AAPFU0939F1ZX").ok).toBe(false);
    expect(validateGstin("99AAPFU0939F1ZV").ok).toBe(false);
    expect(validateGstin("hello").ok).toBe(false);
  });

  it("splits intra-state tax into CGST and SGST and inter-state into IGST", () => {
    const intra = taxOnTop(40_000_00, "29", "29");
    expect(intra).toMatchObject({ cgstPaise: 3_600_00, sgstPaise: 3_600_00, igstPaise: 0, totalPaise: 47_200_00 });
    const inter = taxFromInclusive(5_900_00, "29", "27");
    expect(inter).toMatchObject({ taxablePaise: 5_000_00, igstPaise: 900_00, cgstPaise: 0 });
    const odd = taxFromInclusive(12_345, "29", "29");
    expect(odd.taxablePaise + odd.cgstPaise + odd.sgstPaise).toBe(12_345);
  });

  it("numbers documents per Indian financial year within 16 characters", () => {
    expect(financialYear(new Date("2026-03-31T18:29:00Z"))).toBe("2025-26"); // 23:59 IST
    expect(financialYear(new Date("2026-03-31T18:31:00Z"))).toBe("2026-27"); // 00:01 IST
    expect(formatDocumentNumber("SL", "2026-27", 42)).toBe("SL/2627/000042");
    expect(() => formatDocumentNumber("TOOLONG", "2026-27", 1)).toThrow();
  });

  it("prorates the unused part of a period", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const end = new Date("2026-01-31T00:00:00Z");
    expect(unusedValuePaise(30_000, start, end, new Date("2026-01-16T00:00:00Z"))).toBe(15_000);
    expect(unusedValuePaise(30_000, start, end, new Date("2026-02-16T00:00:00Z"))).toBe(0);
  });
});

describe("signatures", () => {
  it("verifies webhook and checkout signatures in constant time", () => {
    const body = '{"event":"subscription.charged"}';
    const sig = crypto.createHmac("sha256", "whsec").update(body).digest("hex");
    expect(verifyWebhookSignature(body, sig, "whsec")).toBe(true);
    expect(verifyWebhookSignature(body + " ", sig, "whsec")).toBe(false);
    expect(verifyWebhookSignature(body, sig, undefined)).toBe(false);
    expect(verifyWebhookSignature(body, "zz", "whsec")).toBe(false);
    const cs = crypto.createHmac("sha256", "key_secret").update("pay_1|sub_1").digest("hex");
    expect(verifyCheckoutSignature("pay_1", "sub_1", cs, "key_secret")).toBe(true);
    expect(verifyCheckoutSignature("pay_2", "sub_1", cs, "key_secret")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// End to end against a fake Razorpay API

interface FakeSub extends RzpSubscription {
  notes: Record<string, string>;
}

const fake = {
  plans: [] as Array<{ id: string; period: string; interval: number; item: { amount: number; currency: string; name: string }; notes: Record<string, string> }>,
  subs: new Map<string, FakeSub>(),
  refunds: [] as Array<{ id: string; payment_id: string; amount: number }>,
  calls: [] as string[],
  seq: 0,
};

function fakeId(prefix: string) {
  fake.seq += 1;
  return `${prefix}_${String(fake.seq).padStart(10, "0")}`;
}

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const p = url.pathname.replace("/v1", "");
  fake.calls.push(`${method} ${p}`);
  const ok = (data: unknown) => Promise.resolve(new Response(JSON.stringify(data), { status: 200 }));
  if (method === "GET" && p === "/plans") return ok({ items: fake.plans, count: fake.plans.length });
  if (method === "POST" && p === "/plans") {
    const plan = { id: fakeId("plan"), period: body.period, interval: 1, item: body.item, notes: body.notes };
    fake.plans.push(plan);
    return ok(plan);
  }
  if (method === "POST" && p === "/subscriptions") {
    const s: FakeSub = {
      id: fakeId("sub"),
      plan_id: body.plan_id,
      quantity: body.quantity,
      status: "created",
      current_start: null,
      current_end: null,
      charge_at: null,
      start_at: body.start_at ?? null,
      end_at: null,
      ended_at: null,
      paid_count: 0,
      total_count: body.total_count,
      short_url: `https://rzp.io/i/${fake.seq}`,
      notes: body.notes,
    };
    fake.subs.set(s.id, s);
    return ok(s);
  }
  const subMatch = p.match(/^\/subscriptions\/([^/]+)(\/cancel)?$/);
  if (subMatch) {
    const s = fake.subs.get(subMatch[1]!);
    if (!s) return Promise.resolve(new Response(JSON.stringify({ error: { code: "BAD_REQUEST_ERROR", description: "not found" } }), { status: 400 }));
    if (subMatch[2]) {
      if (body.cancel_at_cycle_end !== 1) {
        s.status = "cancelled";
        s.ended_at = Math.floor(Date.now() / 1000);
      }
    }
    return ok(s);
  }
  const payMatch = p.match(/^\/payments\/([^/]+)(\/refund)?$/);
  if (payMatch && payMatch[2]) {
    const r = { id: fakeId("rfnd"), payment_id: payMatch[1]!, amount: body.amount, status: "processed" };
    fake.refunds.push(r);
    return ok(r);
  }
  if (payMatch) return ok(payments.get(payMatch[1]!) ?? { id: payMatch[1], amount: 0, status: "failed", created_at: 0 });
  return Promise.resolve(new Response(JSON.stringify({ error: { code: "NOT_FOUND", description: p } }), { status: 404 }));
}

const payments = new Map<string, { id: string; amount: number; currency: string; status: string; created_at: number }>();

const WEBHOOK_SECRET = "test_webhook_secret_value";
let eventSeq = 0;

/** Simulates Razorpay moving a subscription and sending the signed webhook. */
async function gatewayEvent(subId: string, event: string, patch: Partial<FakeSub>, amountPaise?: number, opts: { eventId?: string; at?: number } = {}) {
  const s = fake.subs.get(subId)!;
  Object.assign(s, patch);
  let payment: { id: string; amount: number; currency: string; status: string; created_at: number } | undefined;
  if (amountPaise) {
    payment = { id: fakeId("pay"), amount: amountPaise, currency: "INR", status: "captured", created_at: opts.at ?? Math.floor(Date.now() / 1000) };
    payments.set(payment.id, payment);
  }
  const raw = JSON.stringify({
    entity: "event",
    event,
    created_at: opts.at ?? Math.floor(Date.now() / 1000) + eventSeq++,
    payload: { subscription: { entity: s }, ...(payment ? { payment: { entity: payment } } : {}) },
  });
  const sig = crypto.createHmac("sha256", WEBHOOK_SECRET).update(raw).digest("hex");
  const res = await handleWebhook(raw, sig, opts.eventId ?? `evt_${fake.seq}_${eventSeq++}`);
  return { res, payment, raw, sig };
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "billing-test-"));
let orgId = "";
let actor: BillingActor;
const now = () => Math.floor(Date.now() / 1000);

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete (globalThis as { __db?: unknown }).__db;
  process.env.RAZORPAY_KEY_ID = "rzp_test_abc123";
  process.env.RAZORPAY_KEY_SECRET = "key_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.BILLING_DEMO_COMP = "off";
  process.env.BILLING_SUPPLIER_GSTIN = "29AAGCM1234A1Z0"; // invalid check digit → treated as unregistered
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  const db = await getDb();
  const [firm] = await db.insert(schema.firms).values({ name: "Billing Test Practice", city: "Pune" }).returning();
  orgId = firm!.id;
  actor = { orgId, userId: "user-1", email: "owner@example.com", name: "Owner", role: "owner" };
}, 60_000);

afterAll(() => {
  vi.unstubAllGlobals();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  fake.calls = [];
});

describe("subscription lifecycle", () => {
  it("starts on Free with Free limits", async () => {
    const ent = await getEntitlements(orgId);
    expect(ent.plan).toBe("free");
    expect(checkLimit(ent, "companies", 0)).toBeNull();
    expect(checkLimit(ent, "companies", 1)).toMatchObject({ code: "plan_limit", upgradeTo: "growth" });
    expect(checkLimit(ent, "stakeholdersPerCompany", 25)).toMatchObject({ upgradeTo: "startup" });
    expect(checkFeature(ent, "filingPacks")).toMatchObject({ code: "plan_feature", upgradeTo: "growth" });
  });

  it("requires billing details before checkout and validates GSTIN", async () => {
    await expect(startCheckout(actor, "startup")).rejects.toMatchObject({ code: "profile_incomplete" });
    await expect(
      saveProfile(actor, { legalName: "Acme Advisors LLP", billingEmail: "bills@acme.example", gstin: "27AAPFU0939F1ZX", stateCode: "27" }),
    ).rejects.toBeInstanceOf(BillingError);
    const org = await saveProfile(actor, {
      legalName: "Acme Advisors LLP",
      billingEmail: "Bills@Acme.example",
      gstin: "27aapfu0939f1zv",
      stateCode: "29", // overridden by the GSTIN's state
      address: "Pune",
    });
    expect(org).toMatchObject({ gstin: "27AAPFU0939F1ZV", stateCode: "27", billingEmail: "bills@acme.example" });
  });

  it("gives one 14-day trial per organisation", async () => {
    await startTrial(actor, "firm", 10);
    const ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "firm", source: "trial", companies: 10 });
    await expect(startTrial(actor, "growth")).rejects.toMatchObject({ code: "already_subscribed" });
  });

  it("converts a trial without charging during it", async () => {
    const preview = await previewChange(orgId, "firm", 10);
    expect(preview).toMatchObject({ kind: "new", dueTodayPaise: 0, recurringPaise: 5_900_00 });
    const checkout = await startCheckout(actor, "firm", 10);
    expect(checkout.startsAt).not.toBeNull();
    const s = fake.subs.get(checkout.subscriptionId)!;
    expect(s.quantity).toBe(20);
    expect(s.start_at).toBeGreaterThan(now() + 13 * 86_400);
    expect(fake.plans[0]!.item.amount).toBe(295_00); // ₹250 + 18% GST per unit

    // Checkout signature from Razorpay's handler.
    await gatewayEvent(checkout.subscriptionId, "subscription.authenticated", { status: "authenticated" });
    let state = await loadState(orgId);
    expect(state.scheduled?.planCode).toBe("firm");
    expect((await getEntitlements(orgId)).source).toBe("trial");

    // Trial ends; Razorpay charges and activates.
    const start = now();
    await gatewayEvent(
      checkout.subscriptionId,
      "subscription.charged",
      { status: "active", current_start: start, current_end: start + 30 * 86_400, paid_count: 1 },
      5_900_00,
    );
    state = await loadState(orgId);
    expect(state.current?.status).toBe("active");
    const ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "firm", source: "subscription", companies: 10 });
  });

  it("issues a GST invoice per payment, exactly once, with consecutive numbers", async () => {
    const docs = await listOrgDocuments(orgId);
    expect(docs).toHaveLength(1);
    const inv = docs[0]!;
    expect(inv.number).toMatch(/^SL\/\d{4}\/000001$/);
    // Supplier in Karnataka (default), buyer in Maharashtra → IGST.
    expect(inv).toMatchObject({ kind: "invoice", totalPaise: 5_900_00, taxablePaise: 5_000_00, igstPaise: 900_00, cgstPaise: 0, placeOfSupply: "27" });
    expect(inv.customer).toMatchObject({ name: "Acme Advisors LLP", gstin: "27AAPFU0939F1ZV" });
    expect(inv.supplier.registered).toBe(false);
  });

  it("ignores replayed webhooks and rejects bad signatures", async () => {
    const sub = fake.subs.get((await loadState(orgId)).current!.rzpSubscriptionId!)!;
    const first = await gatewayEvent(sub.id, "subscription.charged", {}, 5_900_00, { eventId: "evt_replay" });
    expect(first.res.status).toBe(200);
    const raw = first.raw;
    const again = await handleWebhook(raw, first.sig, "evt_replay");
    expect(again.body).toMatchObject({ duplicate: true });
    const bad = await handleWebhook(raw, "0".repeat(64), "evt_other");
    expect(bad.status).toBe(401);
    // A renewal adds a second invoice; the replay doesn't add a third.
    expect(await listOrgDocuments(orgId)).toHaveLength(2);
  });

  it("does not let an older webhook overwrite a newer state", async () => {
    const sub = fake.subs.get((await loadState(orgId)).current!.rzpSubscriptionId!)!;
    await gatewayEvent(sub.id, "subscription.pending", { status: "pending" }, undefined, { at: now() - 3600 });
    expect((await loadState(orgId)).current?.status).toBe("active");
  });

  it("keeps access while a payment is retried, then falls back to Free when halted", async () => {
    const sub = fake.subs.get((await loadState(orgId)).current!.rzpSubscriptionId!)!;
    await gatewayEvent(sub.id, "subscription.pending", { status: "pending" }, undefined, { at: now() + 100 });
    let ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "firm", pastDue: true });
    await expect(startCheckout(actor, "growth")).rejects.toMatchObject({ code: "past_due" });

    await gatewayEvent(sub.id, "subscription.halted", { status: "halted" }, undefined, { at: now() + 200 });
    ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "free", halted: true });
    expect(checkLimit(ent, "companies", 1)?.error).toMatch(/payment failed/);

    // Customer fixes the card on Razorpay's page; Razorpay reactivates.
    await gatewayEvent(sub.id, "subscription.activated", { status: "active" }, undefined, { at: now() + 300 });
    ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "firm", pastDue: false, halted: false });
  });

  it("upgrades immediately and refunds the unused part of the old plan with a credit note", async () => {
    const old = fake.subs.get((await loadState(orgId)).current!.rzpSubscriptionId!)!;
    // Put the old period half-used so the refund is predictable.
    const start = now() - 15 * 86_400;
    await gatewayEvent(old.id, "subscription.charged", { current_start: start, current_end: start + 30 * 86_400 }, 5_900_00, { at: now() + 400 });

    const preview = await previewChange(orgId, "firm", 60);
    expect(preview.kind).toBe("upgrade");
    expect(preview.creditPaise).toBeGreaterThan(2_900_00);
    expect(preview.creditPaise).toBeLessThan(3_000_00);

    const checkout = await startCheckout(actor, "firm", 60);
    expect(checkout.startsAt).toBeNull();
    expect(fake.subs.get(checkout.subscriptionId)!.quantity).toBe(110);

    // Browser confirms with the checkout signature.
    const t = now();
    Object.assign(fake.subs.get(checkout.subscriptionId)!, { status: "active", current_start: t, current_end: t + 30 * 86_400 });
    const payId = fakeId("pay");
    payments.set(payId, { id: payId, amount: 35_695_00, currency: "INR", status: "captured", created_at: t });
    const signature = crypto.createHmac("sha256", "key_secret").update(`${payId}|${checkout.subscriptionId}`).digest("hex");
    await expect(confirmCheckout(actor, { paymentId: payId, subscriptionId: checkout.subscriptionId, signature: "0".repeat(64) })).rejects.toMatchObject({
      code: "bad_signature",
    });
    await confirmCheckout(actor, { paymentId: payId, subscriptionId: checkout.subscriptionId, signature });

    expect(fake.subs.get(old.id)!.status).toBe("cancelled");
    expect(fake.refunds).toHaveLength(1);
    expect(Math.abs(fake.refunds[0]!.amount - preview.creditPaise)).toBeLessThan(1_000);
    const ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "firm", companies: 60 });

    // The webhook for the same activation must not refund again.
    await gatewayEvent(checkout.subscriptionId, "subscription.activated", {}, undefined, { at: now() + 500 });
    expect(fake.refunds).toHaveLength(1);
    const notes = (await listOrgDocuments(orgId)).filter((d) => d.kind === "credit_note");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ status: "refunded", totalPaise: fake.refunds[0]!.amount });
    expect(notes[0]!.number).toMatch(/^SLC\/\d{4}\/000001$/);
  });

  it("schedules a downgrade for the end of the paid period", async () => {
    const cur = (await loadState(orgId)).current!;
    const preview = await previewChange(orgId, "firm", 5);
    expect(preview).toMatchObject({ kind: "downgrade", dueTodayPaise: 0 });
    const checkout = await startCheckout(actor, "firm", 5);
    expect(new Date(checkout.startsAt!).getTime()).toBe(cur.currentEnd!.getTime());
    await gatewayEvent(checkout.subscriptionId, "subscription.authenticated", { status: "authenticated" }, undefined, { at: now() + 600 });
    const state = await loadState(orgId);
    expect(state.scheduled?.companies).toBe(5);
    expect(state.current?.cancelAtPeriodEnd).toBe(true);
    expect(fake.refunds).toHaveLength(1);
    // Only one change at a time.
    await expect(startCheckout(actor, "growth")).rejects.toMatchObject({ code: "change_scheduled" });
    await cancelScheduledChange(actor);
    expect((await loadState(orgId)).scheduled).toBeNull();
  });

  it("cancels at the end of the period, keeping access until then", async () => {
    await cancelPlan(actor);
    const state = await loadState(orgId);
    expect(state.current?.cancelAtPeriodEnd).toBe(true);
    expect((await getEntitlements(orgId)).plan).toBe("firm");
    const rzpId = state.current!.rzpSubscriptionId!;
    await gatewayEvent(rzpId, "subscription.cancelled", { status: "cancelled", ended_at: now() + 700 }, undefined, { at: now() + 700 });
    expect((await getEntitlements(orgId)).plan).toBe("free");
  });

  it("lets an operator comp a design partner", async () => {
    await setComp(await getDb(), orgId, { plan: "growth", companies: 1, until: new Date(Date.now() + 86_400_000), reason: "design partner" });
    expect(await getEntitlements(orgId)).toMatchObject({ plan: "growth", source: "comp" });
  });
});

describe("billing routes", () => {
  it("requires a session for billing pages and a valid signature for webhooks", async () => {
    const { GET: status } = await import("@/app/api/billing/status/route");
    const { POST: checkout } = await import("@/app/api/billing/checkout/route");
    const { POST: webhook } = await import("@/app/api/billing/webhook/route");
    expect((await status(new Request("http://localhost/api/billing/status"))).status).toBe(401);
    const co = await checkout(
      new Request("http://localhost/api/billing/checkout", { method: "POST", body: JSON.stringify({ planCode: "firm" }) }),
    );
    expect(co.status).toBe(401);
    const wh = await webhook(
      new Request("http://localhost/api/billing/webhook", {
        method: "POST",
        headers: { "x-razorpay-signature": "deadbeef" },
        body: JSON.stringify({ event: "subscription.charged" }),
      }),
    );
    expect(wh.status).toBe(401);
  });
});
