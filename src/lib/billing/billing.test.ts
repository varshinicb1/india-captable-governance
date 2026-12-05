import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// These tests cover the GST-registered flow (prices +18%, tax invoices). COMPANY reads the GSTIN at import,
// so it is set before any module loads. The unregistered flow has its own tests in gst-unregistered.test.ts.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_COMPANY_GSTIN = "29AAGCM1234A1ZY"; // sample Karnataka GSTIN (valid check digit)
});
import { getDb, schema } from "@/db";
import {
  annualValuePaise,
  canonicalPlanCode,
  cheapestPlanWith,
  gatewayPricing,
  gstPaise,
  nextPlanFor,
  normalizeCompanyCount,
  periodPricePaise,
  trialEndsAt,
  TRIAL_EPOCH,
} from "./catalog";
import { checkFeature, checkLimit, checkWritable, entitlementsFromState, getEntitlements } from "./entitlements";
import { financialYear, formatDocumentNumber, taxFromInclusive, taxOnTop, unusedValuePaise, validateGstin } from "./gst";
import { verifyCheckoutSignature, verifyWebhookSignature, type RzpSubscription } from "./razorpay";
import {
  BillingError,
  cancelPlan,
  cancelScheduledChange,
  confirmCheckout,
  deriveState,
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
  it("prices one-company and group plans monthly in rupees, before GST", () => {
    expect(periodPricePaise("starter")).toBe(399_00);
    expect(periodPricePaise("growth")).toBe(999_00);
    expect(periodPricePaise("scale")).toBe(2_499_00);
    expect(periodPricePaise("group_starter")).toBe(999_00);
    expect(periodPricePaise("group_scale")).toBe(4_999_00);
    expect(annualValuePaise("starter")).toBe(4_788_00);
    expect(gstPaise(399_00)).toBe(71_82);
  });

  it("prices practice plans as a base for included clients plus each extra client", () => {
    expect(periodPricePaise("practice", 1)).toBe(1_499_00); // never below the included 5
    expect(normalizeCompanyCount("practice", 3)).toBe(5);
    expect(periodPricePaise("practice", 30)).toBe(1_499_00 + 25 * 199_00);
    expect(periodPricePaise("practice_pro", 25)).toBe(4_999_00);
    expect(periodPricePaise("practice_scale", 100)).toBe(9_999_00 + 25 * 99_00);
    for (const n of [1, 10, 37, 300]) {
      const { unitPaise, quantity } = gatewayPricing("practice_pro", n);
      expect(unitPaise * quantity).toBe(periodPricePaise("practice_pro", n));
    }
  });

  it("maps legacy plan codes and points upgrades at the right plan", () => {
    expect(canonicalPlanCode("startup")).toBe("starter");
    expect(canonicalPlanCode("firm")).toBe("practice");
    expect(canonicalPlanCode("nonsense")).toBe("free");
    expect(nextPlanFor("starter", "teamMembers", 4)).toBe("growth");
    expect(nextPlanFor("growth", "companies", 2)).toBe("group_starter");
    expect(nextPlanFor("group_scale", "companies", 11)).toBe("practice");
    expect(cheapestPlanWith("femaWorkflows", "company")).toBe("growth");
    expect(cheapestPlanWith("clientPortal", "practice")).toBe("practice_pro");
  });

  it("starts every workspace on a 3-day trial, counted from launch for older ones, then goes read-only", () => {
    const old = new Date("2026-11-01T00:00:00Z");
    expect(trialEndsAt(old).getTime()).toBe(TRIAL_EPOCH.getTime() + 3 * 86_400_000);
    const created = new Date("2027-01-10T10:00:00Z");
    expect(trialEndsAt(created).toISOString()).toBe("2027-01-13T10:00:00.000Z");
    const org = { orgId: "o", legalName: "", billingEmail: "", gstin: null, stateCode: null, address: "", trialUsed: false, compPlan: null, compCompanies: null, compUntil: null, compReason: null };
    const during = entitlementsFromState(deriveState(org, [], new Date("2027-01-11T00:00:00Z"), created), false, new Date("2027-01-11T00:00:00Z"));
    expect(during).toMatchObject({ plan: "trial", source: "trial", readOnly: false });
    expect(checkWritable(during)).toBeNull();
    const after = entitlementsFromState(deriveState(org, [], new Date("2027-01-14T00:00:00Z"), created), false, new Date("2027-01-14T00:00:00Z"));
    expect(after).toMatchObject({ plan: "free", source: "free", readOnly: true });
    expect(checkWritable(after)).toMatchObject({ code: "plan_required" });
    expect(checkLimit(after, "companies", 0)).toMatchObject({ code: "plan_required" });
  });

  it("keeps an ended trial fully open while payments are not switched on", () => {
    const created = new Date("2027-01-10T10:00:00Z");
    const at = new Date("2027-01-14T00:00:00Z");
    const org = { orgId: "o", legalName: "", billingEmail: "", gstin: null, stateCode: null, address: "", trialUsed: false, compPlan: null, compCompanies: null, compUntil: null, compReason: null };
    const grace = entitlementsFromState(deriveState(org, [], at, created), false, at, false, false);
    expect(grace).toMatchObject({ plan: "trial", source: "trial", readOnly: false, trialEndsAt: null });
    expect(checkWritable(grace)).toBeNull();
    const paywall = entitlementsFromState(deriveState(org, [], at, created), false, at, false, true);
    expect(paywall).toMatchObject({ plan: "free", readOnly: true });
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
  delete process.env.BILLING_SUPPLIER_GSTIN; // the registered GSTIN set above applies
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
  it("starts on the automatic trial with every feature", async () => {
    const ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "trial", source: "trial", readOnly: false });
    expect(checkLimit(ent, "companies", 9)).toBeNull();
    expect(checkLimit(ent, "companies", 10)).toMatchObject({ code: "plan_limit" });
    expect(checkFeature(ent, "femaWorkflows")).toBeNull();
    await expect(startTrial(actor, "growth")).rejects.toMatchObject({ code: "trial_automatic" });
  });

  it("requires billing details before checkout and validates GSTIN", async () => {
    await expect(startCheckout(actor, "starter")).rejects.toMatchObject({ code: "profile_incomplete" });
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

  it("converts a trial without charging during it", async () => {
    const preview = await previewChange(orgId, "practice", 30);
    expect(preview).toMatchObject({ kind: "new", dueTodayPaise: 0, recurringPaise: 7_639_32 });
    const checkout = await startCheckout(actor, "practice", 30);
    expect(checkout.startsAt).not.toBeNull();
    const s = fake.subs.get(checkout.subscriptionId)!;
    expect(s.quantity).toBe(1);
    expect(s.start_at).toBe(Math.floor(new Date(checkout.startsAt!).getTime() / 1000));
    expect(fake.plans[0]!.item.amount).toBe(7_639_32); // ₹6,474 + 18% GST, one plan per price point

    // Checkout signature from Razorpay's handler.
    await gatewayEvent(checkout.subscriptionId, "subscription.authenticated", { status: "authenticated" });
    let state = await loadState(orgId);
    expect(state.scheduled?.planCode).toBe("practice");
    expect((await getEntitlements(orgId)).source).toBe("trial");

    // Trial ends; Razorpay charges and activates.
    const start = now();
    await gatewayEvent(
      checkout.subscriptionId,
      "subscription.charged",
      { status: "active", current_start: start, current_end: start + 30 * 86_400, paid_count: 1 },
      7_639_32,
    );
    state = await loadState(orgId);
    expect(state.current?.status).toBe("active");
    const ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "practice", source: "subscription", companies: 30 });
  });

  it("issues a GST invoice per payment, exactly once, with consecutive numbers", async () => {
    const docs = await listOrgDocuments(orgId);
    expect(docs).toHaveLength(1);
    const inv = docs[0]!;
    expect(inv.number).toMatch(/^SL\/\d{4}\/000001$/);
    // Supplier in Karnataka (default), buyer in Maharashtra → IGST.
    expect(inv).toMatchObject({ kind: "invoice", totalPaise: 7_639_32, taxablePaise: 6_474_00, igstPaise: 1_165_32, cgstPaise: 0, placeOfSupply: "27" });
    expect(inv.customer).toMatchObject({ name: "Acme Advisors LLP", gstin: "27AAPFU0939F1ZV" });
    expect(inv.supplier.registered).toBe(true);
  });

  it("ignores replayed webhooks and rejects bad signatures", async () => {
    const sub = fake.subs.get((await loadState(orgId)).current!.rzpSubscriptionId!)!;
    const first = await gatewayEvent(sub.id, "subscription.charged", {}, 7_639_32, { eventId: "evt_replay" });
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
    expect(ent).toMatchObject({ plan: "practice", pastDue: true });
    await expect(startCheckout(actor, "growth")).rejects.toMatchObject({ code: "past_due" });

    await gatewayEvent(sub.id, "subscription.halted", { status: "halted" }, undefined, { at: now() + 200 });
    ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "free", halted: true, readOnly: true });
    expect(checkLimit(ent, "companies", 1)?.error).toMatch(/payment failed/);

    // Customer fixes the card on Razorpay's page; Razorpay reactivates.
    await gatewayEvent(sub.id, "subscription.activated", { status: "active" }, undefined, { at: now() + 300 });
    ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "practice", pastDue: false, halted: false });
  });

  it("upgrades immediately and refunds the unused part of the old plan with a credit note", async () => {
    const old = fake.subs.get((await loadState(orgId)).current!.rzpSubscriptionId!)!;
    // Put the old period half-used so the refund is predictable.
    const start = now() - 15 * 86_400;
    await gatewayEvent(old.id, "subscription.charged", { current_start: start, current_end: start + 30 * 86_400 }, 7_639_32, { at: now() + 400 });

    const preview = await previewChange(orgId, "practice_pro", 60);
    expect(preview.kind).toBe("upgrade");
    expect(preview.creditPaise).toBeGreaterThan(3_750_00);
    expect(preview.creditPaise).toBeLessThan(3_900_00);

    const checkout = await startCheckout(actor, "practice_pro", 60);
    expect(checkout.startsAt).toBeNull();
    expect(fake.subs.get(checkout.subscriptionId)!.quantity).toBe(1);

    // Browser confirms with the checkout signature.
    const t = now();
    Object.assign(fake.subs.get(checkout.subscriptionId)!, { status: "active", current_start: t, current_end: t + 30 * 86_400 });
    const payId = fakeId("pay");
    payments.set(payId, { id: payId, amount: 12_052_52, currency: "INR", status: "captured", created_at: t });
    const signature = crypto.createHmac("sha256", "key_secret").update(`${payId}|${checkout.subscriptionId}`).digest("hex");
    await expect(confirmCheckout(actor, { paymentId: payId, subscriptionId: checkout.subscriptionId, signature: "0".repeat(64) })).rejects.toMatchObject({
      code: "bad_signature",
    });
    await confirmCheckout(actor, { paymentId: payId, subscriptionId: checkout.subscriptionId, signature });

    expect(fake.subs.get(old.id)!.status).toBe("cancelled");
    expect(fake.refunds).toHaveLength(1);
    expect(Math.abs(fake.refunds[0]!.amount - preview.creditPaise)).toBeLessThan(1_000);
    const ent = await getEntitlements(orgId);
    expect(ent).toMatchObject({ plan: "practice_pro", companies: 60 });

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
    const preview = await previewChange(orgId, "practice", 5);
    expect(preview).toMatchObject({ kind: "downgrade", dueTodayPaise: 0, companies: 5 });
    const checkout = await startCheckout(actor, "practice", 5);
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
    expect((await getEntitlements(orgId)).plan).toBe("practice_pro");
    const rzpId = state.current!.rzpSubscriptionId!;
    await gatewayEvent(rzpId, "subscription.cancelled", { status: "cancelled", ended_at: now() + 700 }, undefined, { at: now() + 700 });
    // Paid once, so cancelling doesn't bring the trial back: the workspace is read-only.
    expect(await getEntitlements(orgId)).toMatchObject({ plan: "free", readOnly: true });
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
      new Request("http://localhost/api/billing/checkout", { method: "POST", body: JSON.stringify({ planCode: "starter" }) }),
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
