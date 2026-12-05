import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// These tests cover the GST-registered flow (prices +18%, tax invoices). COMPANY reads the GSTIN at import,
// so it is set before any module loads. The unregistered flow has its own tests in gst-unregistered.test.ts.
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_COMPANY_GSTIN = "29AAGCM1234A1ZY"; // sample Karnataka GSTIN (valid check digit)
});
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as agGet, PATCH as agPatch, POST as agPost } from "@/app/api/startups/[slug]/agreements/route";
import { POST as hook } from "@/app/api/esign/leegality/webhook/route";
import { GET as balGet, POST as balPost } from "@/app/api/startups/[slug]/signing-balance/route";
import { POST as rzpHook } from "@/app/api/billing/webhook/route";
import crypto from "node:crypto";
import { readTrail } from "@/lib/audit/trail";
import { normaliseSignType, parseLeegalityDate, parseStampChoice, safeSignUrl, verificationFor, verifyWebhookMac, webhookDocumentId, webhookMac } from "./leegality";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-leegality-"));
const SLUG = "kaveri-agritech";
const sp = { params: Promise.resolve({ slug: SLUG }) };
const json = { "content-type": "application/json" };
const SALT = "test-salt-not-secret";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF").toString("base64");

/** A fake Leegality: one document, whose invitee states the test changes. */
type InviteeState = "signed" | "rejected" | "pending" | "expired";
const fake = {
  docs: new Map<string, { invitees: { name: string; email: string }[]; state: Record<string, InviteeState>; active: Record<string, boolean>; deleted: Set<string>; stamped: boolean }>(),
  requests: [] as { url: string; method: string; token: string | null; body: unknown }[],
  /** When true, new documents use a signing order: only the first invitee is active. */
  ordered: false,
  wallet: 500,
  /** Razorpay: orders we created and payments "made" against them. */
  orders: new Map<string, { amount: number; notes: Record<string, string> }>(),
  payments: new Map<string, { id: string; amount: number; currency: string; status: string; order_id: string; notes: Record<string, string>; created_at: number }>(),
};
const RZP_SECRET = "test-key-secret-not-real";
const RZP_HOOK_SECRET = "test-hook-secret-not-real";
const urlFor = (id: string, email: string) => `https://sandbox.leegality.com/sign/${id}-${email.replace(/[^a-z0-9]/g, "")}`;
const docFromUrl = (u: string) => [...fake.docs.entries()].find(([id, d]) => d.invitees.some((i) => urlFor(id, i.email) === u));

const realFetch = globalThis.fetch;
function leegalityFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.host === "api.razorpay.com") {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.pathname === "/v1/orders" && init?.method === "POST") {
      const id = `order_TEST${fake.orders.size + 1}abcdef`;
      fake.orders.set(id, { amount: body.amount, notes: body.notes });
      return Promise.resolve(Response.json({ id, amount: body.amount, amount_paid: 0, currency: "INR", receipt: body.receipt, status: "created", notes: body.notes }));
    }
    const pay = url.pathname.match(/^\/v1\/payments\/(pay_[A-Za-z0-9]+)$/);
    if (pay && fake.payments.has(pay[1]!)) return Promise.resolve(Response.json(fake.payments.get(pay[1]!)));
    return Promise.resolve(Response.json({ error: { code: "BAD_REQUEST_ERROR", description: "not found" } }, { status: 400 }));
  }
  if (url.host !== "sandbox.leegality.com") return realFetch(input, init);
  const token = new Headers(init?.headers).get("x-auth-token");
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const method = init?.method ?? "GET";
  fake.requests.push({ url: url.pathname, method, token, body });
  const ok = (data: unknown) => Promise.resolve(Response.json({ status: 1, messages: [], data }));
  const no = (code: string, message: string) => Promise.resolve(Response.json({ status: 0, messages: [{ code, message }], data: {} }));
  if (url.pathname === "/api/v3.0/wallet/balance/details") return ok({ unused: fake.wallet, total: fake.wallet });
  if (url.pathname === "/api/v3.0/series/groups/list") return ok({ seriesGroups: [{ groupName: "TS", groupNumber: "TS01", maximumValuePermitted: "25000", state: "Telangana", series: [] }] });
  if (url.pathname === "/api/v3.1/series/list") return ok({ seriesList: [{ seriesNumber: "03", state: "Telangana", denomination: 100, unused: 28 }] });
  if (url.pathname === "/api/v3.0/sign/request" && method === "POST") {
    if (!["wf-123", "wf-stamp"].includes(body.profileId)) return no("workflow.not.found", "No such workflow");
    if (String(body.file?.name ?? "").includes("Refuse")) return no("file.invalid", "The file could not be read");
    const id = `LG${fake.docs.size + 1}abc`;
    const emails: string[] = body.invitees.map((i: { email: string }) => i.email);
    fake.docs.set(id, {
      invitees: body.invitees,
      state: Object.fromEntries(emails.map((e) => [e, "pending"])),
      active: Object.fromEntries(emails.map((e, n) => [e, !fake.ordered || n === 0])),
      deleted: new Set(),
      stamped: Boolean(body.seriesGroup || body.stampSeries),
    });
    return ok({ documentId: id, irn: body.irn, invitees: body.invitees.map((i: { name: string; email: string }) => ({ ...i, signUrl: urlFor(id, i.email), active: !fake.ordered || i.email === emails[0] })) });
  }
  if (url.pathname === "/api/v3.0/sign/request/resend") {
    return ok({ invitations: (body.signUrls as string[]).map((u) => ({ status: docFromUrl(u) ? 1 : 0, signUrl: u, message: docFromUrl(u) ? "Invitation(s) sent successfully." : "Invalid" })) });
  }
  if (url.pathname === "/api/v3.1/invitation/activate") {
    const u = url.searchParams.get("signUrl") ?? "";
    const hit = docFromUrl(u);
    if (!hit) return no("invitation.not.found", "No invitation");
    const inv = hit[1].invitees.find((i) => urlFor(hit[0], i.email) === u)!;
    hit[1].active[inv.email] = true;
    return Promise.resolve(Response.json({ status: 1, data: {}, messages: [{ code: "invitation.activate.success", message: "Activated" }] }));
  }
  if (url.pathname === "/api/v3.0/sign/request/invitation" && method === "DELETE") {
    const u = url.searchParams.get("signUrl") ?? "";
    const hit = docFromUrl(u);
    if (!hit) return no("invitation.not.found", "No invitation");
    hit[1].deleted.add(u);
    return ok({});
  }
  if (url.pathname === "/api/v3.0/sign/request/reactivate") {
    const d = fake.docs.get(body.documentId);
    if (!d) return no("no.document.found", "No document");
    for (const [e, st] of Object.entries(d.state)) if (st === "expired") d.state[e] = "pending";
    return ok({});
  }
  const documentId = url.searchParams.get("documentId") ?? "";
  const doc = fake.docs.get(documentId);
  if (!doc) return Promise.resolve(Response.json({ status: 0, messages: [{ code: "document.not.found", message: "No document" }], data: null }));
  if (url.pathname === "/api/v3.3/document/details") {
    const all = Object.values(doc.state).every((s) => s === "signed");
    return ok({
      document: { status: all ? "COMPLETED" : "SENT", requestSigningOrder: url.searchParams.get("document_requestSigningOrder") === "true" ? Object.values(doc.active).some((a) => !a) : undefined },
      stampDetails: doc.stamped && url.searchParams.get("stampDetails") === "true" ? { state: "Telangana", stampValue: "500", stamps: [{ series: "03", amount: "500.0", serialNumber: "IN-TS12345678" }] } : undefined,
      invitations: doc.invitees.map((i) => ({
        name: i.name,
        email: i.email,
        invitationUrl: urlFor(documentId, i.email),
        // The Details API spells sign types out ("Aadhaar eSign"), unlike webhooks ("AADHAAR").
        usedSignatureType: doc.state[i.email] === "signed" ? "Aadhaar eSign" : null,
        certificateData: doc.state[i.email] === "signed" ? { name: i.name.toUpperCase() } : undefined,
        invitationStatus: {
          active: doc.active[i.email],
          signed: doc.state[i.email] === "signed",
          rejected: doc.state[i.email] === "rejected",
          expired: doc.state[i.email] === "expired",
          signDate: "04-12-2026 15:30:00",
          expiryDate: "11-12-2026 23:59:59",
          failureReason: doc.state[i.email] === "expired" ? "Name did not match the Aadhaar certificate" : null,
          signRejectionMessage: doc.state[i.email] === "rejected" ? "Clause 4 is wrong" : null,
        },
      })),
    });
  }
  if (url.pathname === "/api/v3.1/document/fetchDocument") {
    return Promise.resolve(new Response(Buffer.from(PDF, "base64"), { headers: { "content-type": "application/pdf" } }));
  }
  return Promise.resolve(new Response("not found", { status: 404 }));
}

let owner: ReturnType<typeof requester>;
let outsider: ReturnType<typeof requester>;

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  process.env.WEBHOOKS_DISABLED = "1";
  process.env.LEEGALITY_AUTH_TOKEN = "sandbox-token";
  process.env.LEEGALITY_PRIVATE_SALT = SALT;
  process.env.LEEGALITY_WORKFLOW_ID = "wf-123";
  process.env.LEEGALITY_WORKFLOW_ESTAMP = "wf-stamp";
  process.env.FILE_STORAGE_DIR = path.join(tmpDir, "files");
  delete process.env.LEEGALITY_WORKFLOW_DSC;
  delete process.env.LEEGALITY_MONTHLY_SIGNER_CAP;
  delete process.env.LEEGALITY_ENV;
  process.env.RAZORPAY_KEY_ID = "rzp_test_notreal";
  process.env.RAZORPAY_KEY_SECRET = RZP_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = RZP_HOOK_SECRET;
  vi.stubGlobal("fetch", leegalityFetch);
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
  owner = requester(await signIn());
  const reg = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "cf-connecting-ip": "192.0.2.92" },
      body: JSON.stringify({ email: "lg-outsider@example.com", name: "Lee Outsider", password: "Str0ngPassphrase!", acceptTerms: true, organisationName: "Elsewhere" }),
    }),
  );
  outsider = requester(readCookie(reg, "stakethread_session")!);
}, 90_000);

afterAll(() => {
  vi.unstubAllGlobals();
  for (const k of ["LEEGALITY_AUTH_TOKEN", "LEEGALITY_PRIVATE_SALT", "LEEGALITY_WORKFLOW_ID", "LEEGALITY_WORKFLOW_ESTAMP", "LEEGALITY_MONTHLY_SIGNER_CAP", "FILE_STORAGE_DIR", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"]) delete process.env[k];
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Leegality helpers", () => {
  it("checks the webhook MAC (hex HMAC-SHA1 of the document id) and reads both webhook shapes", () => {
    const mac = webhookMac(SALT, "DOC1");
    expect(mac).toMatch(/^[0-9a-f]{40}$/);
    expect(verifyWebhookMac(SALT, "DOC1", mac)).toBe(true);
    expect(verifyWebhookMac(SALT, "DOC2", mac)).toBe(false);
    expect(verifyWebhookMac("other", "DOC1", mac)).toBe(false);
    expect(verifyWebhookMac(SALT, "DOC1", undefined)).toBe(false);
    expect(webhookDocumentId({ documentId: "abc123" })).toBe("abc123");
    expect(webhookDocumentId({ document: { documentId: "abc123" } })).toBe("abc123");
    expect(webhookDocumentId({ documentId: "../x" })).toBeNull();
    expect(parseLeegalityDate("04-12-2026 15:30:00")).toBe("2026-12-04T10:00:00.000Z");
  });

  it("reads sign types from both webhooks and the Details API", () => {
    expect(normaliseSignType("Aadhaar eSign")).toBe("AADHAAR");
    expect(normaliseSignType("DSC Token")).toBe("DSC");
    expect(normaliseSignType("Cloud DSC")).toBe("DSC");
    expect(normaliseSignType("DOC_SIGNER")).toBe("DOC_SIGNER");
    expect(verificationFor("Aadhaar eSign")).toBe("aadhaar_esign");
    expect(verificationFor("AADHAAR")).toBe("aadhaar_esign");
    expect(verificationFor("DSC Token")).toBe("dsc");
    expect(verificationFor("Virtual Sign")).toBe("provider_esign");
  });

  it("only keeps signing links on Leegality's own hosts, and checks stamp choices", () => {
    expect(safeSignUrl("https://sandbox.leegality.com/sign/2bdcc3ef-661f-440c-b059-82c0ff6ce4d8")).toMatch(/^https:\/\/sandbox/);
    expect(safeSignUrl("https://evil.example/sign/2bdcc3ef-661f")).toBeNull();
    expect(safeSignUrl("javascript:alert(1)")).toBeNull();
    expect(parseStampChoice({ kind: "group", group: "TS01", value: 500 })).toEqual({ kind: "group", group: "TS01", value: 500 });
    expect(parseStampChoice({ kind: "group", group: "TS01", value: 0 })).toMatch(/whole rupees/);
    expect(parseStampChoice({ kind: "group", group: "../x", value: 5 })).toMatch(/state/);
    expect(parseStampChoice({ kind: "series", series: "03", quantity: 100 })).toMatch(/99/);
    expect(parseStampChoice(null)).toBeNull();
  });
});

describe("agreements signed through Leegality", () => {
  let id: string;
  let docId: string;
  const signers = [
    { name: "Asha Investor", email: "asha@investor.example", role: "Shareholder" },
    { name: "Ravi Director", email: "ravi@kaveri.example", role: "Director" },
  ];
  const webhook = (documentId: string, mac: string) =>
    hook(new Request("http://localhost/api/esign/leegality/webhook", { method: "POST", headers: { ...json, "cf-connecting-ip": "13.0.0.1" }, body: JSON.stringify({ webhookType: "Success", documentId, mac }) }));

  it("offers the simple e-signature plus the Leegality methods that have a workflow, and refuses Leegality without a PDF", async () => {
    const list = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements`), sp)).json()) as { provider: string; providerSandbox: boolean; methods: string[]; usage: { used: number; cap: number } };
    expect(list).toMatchObject({ provider: "leegality", providerSandbox: true, methods: ["simple", "aadhaar", "aadhaar_estamp"], usage: { used: 0, cap: 0 }, wallet: { balancePaise: 0 } });
    const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "SHA", body: "Clause 1. Clause 2.", signers, send: true, method: "aadhaar" }) }), sp);
    const j = (await res.json()) as { id: string; error?: string };
    expect(j.error).toMatch(/PDF/);
    const draft = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${j.id}`), sp)).json()) as { envelope: { status: string } };
    expect(draft.envelope.status).toBe("draft");
  });

  it("refuses a paid signature while the signing balance is empty, without calling Leegality", async () => {
    const before = fake.requests.filter((r) => r.url === "/api/v3.0/sign/request").length;
    const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "Unpaid", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar" }) }), sp);
    const j = (await res.json()) as { id: string; error: string };
    expect(j.error).toMatch(/needs ₹70 from the signing balance/);
    expect(fake.requests.filter((r) => r.url === "/api/v3.0/sign/request").length).toBe(before);
    const d = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${j.id}`), sp)).json()) as { envelope: { status: string } };
    expect(d.envelope.status).toBe("draft");
    // Re-sending the same draft answers 402 (payment needed).
    const again = await agPatch(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${j.id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "send", method: "aadhaar", pdf: PDF }) }), sp);
    expect(again.status).toBe(402);
  });

  it("adds money through a Razorpay order, credits it once and issues a GST invoice", async () => {
    const start = await balPost(owner(`http://localhost/api/startups/${SLUG}/signing-balance`, { method: "POST", headers: json, body: JSON.stringify({ action: "topup", rupees: 5000 }) }), sp);
    expect(start.status).toBe(200);
    const order = (await start.json()) as { orderId: string; creditPaise: number; gstPaise: number; totalPaise: number; keyId: string };
    expect(order).toMatchObject({ creditPaise: 500000, gstPaise: 90000, totalPaise: 590000, keyId: "rzp_test_notreal" });
    expect(fake.orders.get(order.orderId)!.amount).toBe(590000);
    // Too small or fractional amounts are refused.
    expect((await balPost(owner(`http://localhost/api/startups/${SLUG}/signing-balance`, { method: "POST", headers: json, body: JSON.stringify({ action: "topup", rupees: 50 }) }), sp)).status).toBe(400);

    const paymentId = "pay_TESTtopup0001";
    fake.payments.set(paymentId, { id: paymentId, amount: 590000, currency: "INR", status: "captured", order_id: order.orderId, notes: fake.orders.get(order.orderId)!.notes, created_at: Math.floor(Date.now() / 1000) });
    const sig = crypto.createHmac("sha256", RZP_SECRET).update(`${order.orderId}|${paymentId}`).digest("hex");
    // A forged signature changes nothing.
    const bad = await balPost(owner(`http://localhost/api/startups/${SLUG}/signing-balance`, { method: "POST", headers: json, body: JSON.stringify({ action: "confirm", orderId: order.orderId, paymentId, signature: "0".repeat(64) }) }), sp);
    expect(bad.status).toBe(400);
    const ok = await balPost(owner(`http://localhost/api/startups/${SLUG}/signing-balance`, { method: "POST", headers: json, body: JSON.stringify({ action: "confirm", orderId: order.orderId, paymentId, signature: sig }) }), sp);
    expect(((await ok.json()) as { balancePaise: number }).balancePaise).toBe(500000);
    // The browser confirming twice and Razorpay's webhook both leave the balance as it is.
    await balPost(owner(`http://localhost/api/startups/${SLUG}/signing-balance`, { method: "POST", headers: json, body: JSON.stringify({ action: "confirm", orderId: order.orderId, paymentId, signature: sig }) }), sp);
    const raw = JSON.stringify({ event: "payment.captured", created_at: Math.floor(Date.now() / 1000), payload: { payment: { entity: fake.payments.get(paymentId) } } });
    const wh = await rzpHook(
      new Request("http://localhost/api/billing/webhook", {
        method: "POST",
        headers: { ...json, "x-razorpay-signature": crypto.createHmac("sha256", RZP_HOOK_SECRET).update(raw).digest("hex"), "x-razorpay-event-id": "evt_topup_1" },
        body: raw,
      }),
    );
    expect(wh.status).toBe(200);
    const bal = (await (await balGet(owner(`http://localhost/api/startups/${SLUG}/signing-balance`), sp)).json()) as {
      balancePaise: number;
      ledger: Array<{ kind: string; amountPaise: number; documentId: string | null }>;
    };
    expect(bal.balancePaise).toBe(500000);
    expect(bal.ledger.filter((l) => l.kind === "topup")).toHaveLength(1);
    const docId = bal.ledger[0]!.documentId!;
    expect(docId).toMatch(/^bdoc_/);
    const db = await getDb();
    const inv = (await db.execute(sql`SELECT "taxable_paise", "total_paise", "subscription_id" FROM "billing_documents" WHERE "id" = ${docId}`)) as unknown as { rows: Array<Record<string, unknown>> };
    expect(inv.rows[0]).toMatchObject({ taxable_paise: 500000, total_paise: 590000, subscription_id: null });
  });

  it("sends the PDF to Leegality with the workflow id and returns Leegality's signing links", async () => {
    const res = await agPost(
      owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ type: "shareholders_agreement", title: "SHA - Kaveri", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar" }) }),
      sp,
    );
    expect(res.status).toBe(201);
    const j = (await res.json()) as { id: string; provider: string; delivery: { email: string; url: string }[] };
    id = j.id;
    expect(j.provider).toBe("leegality");
    expect(j.delivery.find((d) => d.email === "asha@investor.example")!.url).toMatch(/^https:\/\/sandbox\.leegality\.com\/sign\//);
    const sent = fake.requests.find((r) => r.url === "/api/v3.0/sign/request")!;
    expect(sent.token).toBe("sandbox-token");
    expect(sent.body).toMatchObject({
      profileId: "wf-123",
      file: { file: PDF },
      invitees: [
        { email: "asha@investor.example", aadhaarConfig: { verifySmartName: true } },
        { email: "ravi@kaveri.example", aadhaarConfig: { verifySmartName: true } },
      ],
    });
    expect((sent.body as { stampSeries?: string; seriesGroup?: string }).seriesGroup).toBeUndefined();
    // The sender gets the signed copy, and signers come back to Stakethread after signing.
    expect((sent.body as { cc: { email: string }[] }).cc[0]!.email).toMatch(/@/);
    expect(j.delivery[0]!.url).toContain("redirectUrl=");
    docId = [...fake.docs.keys()].pop()!;
  });

  it("ignores a webhook with a wrong MAC, and records a signature from a good one after re-reading Leegality", async () => {
    fake.docs.get(docId)!.state["asha@investor.example"] = "signed";
    expect((await webhook(docId, webhookMac("wrong", docId))).status).toBe(401);
    let d = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`), sp)).json()) as { envelope: { signers: { email: string; decision: string | null; verification: string | null }[] } };
    expect(d.envelope.signers.every((s) => !s.decision)).toBe(true);

    expect((await webhook(docId, webhookMac(SALT, docId))).status).toBe(200);
    d = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`), sp)).json()) as typeof d & { chain: { valid: boolean }; provider: { documentId: string } };
    expect(d.envelope.signers.find((s) => s.email === "asha@investor.example")).toMatchObject({ decision: "sign", verification: "aadhaar_esign" });
    const prov = (d as unknown as { provider: { invites: { email: string; turn: string; certificateName: string | null }[] } }).provider;
    expect(prov.invites.find((i) => i.email === "asha@investor.example")).toMatchObject({ turn: "done", certificateName: "ASHA INVESTOR" });
    // Signing links never reach the browser.
    expect(JSON.stringify(d)).not.toContain("sandbox.leegality.com/sign/");
    expect((d as unknown as { chain: { valid: boolean } }).chain.valid).toBe(true);

    const db = await getDb();
    const rows = await db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.resourceId, id), eq(schema.auditLogs.action, "esign.signed")));
    expect(rows).toHaveLength(1);
    const kaveri = (await db.select().from(schema.startups).where(eq(schema.startups.slug, SLUG)))[0]!;
    expect(rows[0]!.startupId).toBe(kaveri.id);
    expect(readTrail(rows[0]!.metadata)!.actor).toMatchObject({ email: "asha@investor.example", guestVia: "leegality" });

    // A repeated webhook records nothing new.
    await webhook(docId, webhookMac(SALT, docId));
    expect(await db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.resourceId, id), eq(schema.auditLogs.action, "esign.signed")))).toHaveLength(1);
  });

  it("acknowledges webhooks for documents it doesn't know", async () => {
    const res = await webhook("UNKNOWN1", webhookMac(SALT, "UNKNOWN1"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ignored: true });
  });

  it("has Leegality resend the invitation to whoever hasn't signed", async () => {
    const res = await agPatch(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "remind" }) }), sp);
    expect(res.status).toBe(200);
    const resend = fake.requests.filter((r) => r.url === "/api/v3.0/sign/request/resend").pop()!;
    expect(resend.body).toEqual({ signUrls: [urlFor(docId, "ravi@kaveri.example")] });
  });

  it("completes when the last signer signs (picked up by 'check for new signatures'), files the signed PDF and audit trail in Documents, and serves the signed PDF", async () => {
    fake.docs.get(docId)!.state["ravi@kaveri.example"] = "signed";
    const res = await agPatch(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "sync" }) }), sp);
    expect(await res.json()).toMatchObject({ ok: true, changes: 1, filed: true });
    const db = await getDb();
    const kaveri = (await db.select().from(schema.startups).where(eq(schema.startups.slug, SLUG)))[0]!;
    const { listFiles } = await import("@/lib/files/vault");
    const files = (await listFiles(kaveri.id)).filter((f) => f.name.startsWith("SHA - Kaveri"));
    expect(files.map((f) => f.name).sort()).toEqual(["SHA - Kaveri - Leegality audit trail.pdf", "SHA - Kaveri - signed.pdf"]);
    expect(files.every((f) => f.category === "agreement")).toBe(true);
    // A second sync does not file it twice.
    await agPatch(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "sync" }) }), sp);
    expect((await listFiles(kaveri.id)).filter((f) => f.name.startsWith("SHA - Kaveri"))).toHaveLength(2);
    const d = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`), sp)).json()) as { envelope: { status: string } };
    expect(d.envelope.status).toBe("completed");
    const pdf = await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}&download=signed`), sp);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("a rejection on Leegality marks the agreement declined", async () => {
    const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "Deal memo", body: "Clause 1. Clause 2.", signers: signers.slice(0, 1), send: true, pdf: PDF, method: "aadhaar" }) }), sp);
    const j = (await res.json()) as { id: string };
    const doc2 = [...fake.docs.keys()].pop()!;
    fake.docs.get(doc2)!.state["asha@investor.example"] = "rejected";
    expect((await webhook(doc2, webhookMac(SALT, doc2))).status).toBe(200);
    const d = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${j.id}`), sp)).json()) as { envelope: { status: string; signers: { comment: string }[] } };
    expect(d.envelope.status).toBe("failed");
    expect(d.envelope.signers[0]!.comment).toBe("Clause 4 is wrong");
  });

  it("without a method, sends with the free simple e-signature (Leegality costs money, so it is opt-in)", async () => {
    const before = fake.requests.filter((r) => r.url === "/api/v3.0/sign/request").length;
    const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "NDA", body: "Clause 1. Clause 2.", signers: signers.slice(0, 1), send: true }) }), sp);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ provider: "builtin" });
    expect(fake.requests.filter((r) => r.url === "/api/v3.0/sign/request").length).toBe(before);
  });

  it("refuses a method whose workflow isn't set up", async () => {
    const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "Cert", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "dsc" }) }), sp);
    expect((await res.json()) as { error: string }).toMatchObject({ error: expect.stringMatching(/not set up/) });
  });

  it("e-stamps: lists the state stamp groups, needs a stamp choice, sends it to the e-stamp workflow and records the stamp certificate", async () => {
    const opts = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?stamps=1`), sp)).json()) as { groups: { number: string; state: string; max: number }[] };
    expect(opts.groups[0]).toMatchObject({ number: "TS01", state: "Telangana", max: 25000 });
    const noStamp = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ type: "share_transfer", title: "SH-4", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar_estamp" }) }), sp);
    expect(((await noStamp.json()) as { error: string }).error).toMatch(/stamp/i);
    const res = await agPost(
      owner(`http://localhost/api/startups/${SLUG}/agreements`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({ type: "share_transfer", title: "SH-4 Asha to Ravi", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar_estamp", stamp: { kind: "group", group: "TS01", value: 500 } }),
      }),
      sp,
    );
    expect(res.status).toBe(201);
    const j = (await res.json()) as { id: string };
    const sent = fake.requests.filter((r) => r.url === "/api/v3.0/sign/request").pop()!;
    expect(sent.body).toMatchObject({ profileId: "wf-stamp", seriesGroup: "TS01", stampValue: "500" });
    const doc = [...fake.docs.keys()].pop()!;
    for (const s of signers) fake.docs.get(doc)!.state[s.email] = "signed";
    expect((await webhook(doc, webhookMac(SALT, doc))).status).toBe(200);
    const d = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${j.id}`), sp)).json()) as {
      envelope: { status: string };
      provider: { method: string; stamp: { state: string; papers: { serialNumber: string }[] }; filed: boolean };
      events: { action: string }[];
    };
    expect(d.envelope.status).toBe("completed");
    expect(d.provider).toMatchObject({ method: "aadhaar_estamp", filed: true, stamp: { state: "Telangana", papers: [{ serialNumber: "IN-TS12345678" }] } });
    expect(d.events.map((e) => e.action)).toEqual(expect.arrayContaining(["sent", "responded", "stamped", "closed", "filed"]));
  });

  it("signing order: a later signer waits, can be let in out of turn, and an expired invitation can be re-opened", async () => {
    fake.ordered = true;
    const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "Board resolution", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar" }) }), sp);
    fake.ordered = false;
    const j = (await res.json()) as { id: string };
    const doc = [...fake.docs.keys()].pop()!;
    const url = `http://localhost/api/startups/${SLUG}/agreements?id=${j.id}`;
    await agPatch(owner(url, { method: "PATCH", headers: json, body: JSON.stringify({ action: "sync" }) }), sp);
    type P = { provider: { signingOrder: boolean; invites: { email: string; turn: string; failureReason: string | null }[] } };
    let d = (await (await agGet(owner(url), sp)).json()) as P;
    expect(d.provider.signingOrder).toBe(true);
    expect(d.provider.invites.map((i) => i.turn)).toEqual(["can_sign", "waiting"]);

    const act = await agPatch(owner(url, { method: "PATCH", headers: json, body: JSON.stringify({ action: "activate", email: "ravi@kaveri.example" }) }), sp);
    expect(act.status).toBe(200);
    d = (await (await agGet(owner(url), sp)).json()) as P;
    expect(d.provider.invites.map((i) => i.turn)).toEqual(["can_sign", "can_sign"]);

    fake.docs.get(doc)!.state["asha@investor.example"] = "expired";
    await webhook(doc, webhookMac(SALT, doc));
    d = (await (await agGet(owner(url), sp)).json()) as P;
    expect(d.provider.invites[0]).toMatchObject({ turn: "expired", failureReason: "Name did not match the Aadhaar certificate" });
    const reopen = await agPatch(owner(url, { method: "PATCH", headers: json, body: JSON.stringify({ action: "reopen", days: 5 }) }), sp);
    expect(reopen.status).toBe(200);
    expect(fake.requests.filter((r) => r.url === "/api/v3.0/sign/request/reactivate").pop()!.body).toEqual({ documentId: doc, expiryDays: 5 });
    d = (await (await agGet(owner(url), sp)).json()) as P;
    expect(d.provider.invites[0]!.turn).toBe("can_sign");

    // Withdrawing removes the unsigned invitations on Leegality, so nobody can sign a withdrawn document.
    const v = await agPatch(owner(url, { method: "PATCH", headers: json, body: JSON.stringify({ action: "void" }) }), sp);
    expect(v.status).toBe(200);
    expect(fake.docs.get(doc)!.deleted.size).toBe(2);
  });

  it("caps Aadhaar eSign and DSC signers per company per month", async () => {
    process.env.LEEGALITY_MONTHLY_SIGNER_CAP = "1";
    try {
      const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "Over cap", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar" }) }), sp);
      expect(((await res.json()) as { error: string }).error).toMatch(/this month/);
    } finally {
      delete process.env.LEEGALITY_MONTHLY_SIGNER_CAP;
    }
  });

  it("stops before Leegality when the shared wallet is out of credits", async () => {
    fake.wallet = 1;
    try {
      const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "No credits", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar" }) }), sp);
      expect(((await res.json()) as { error: string }).error).toMatch(/signing credits/);
    } finally {
      fake.wallet = 500;
    }
  });

  it("charges per signer and for e-stamp paper plus duty, puts a refused send back, and refunds unsigned signers on withdrawal", async () => {
    const balance = async () => ((await (await balGet(owner(`http://localhost/api/startups/${SLUG}/signing-balance`), sp)).json()) as { balancePaise: number }).balancePaise;
    const start = await balance();
    const stamped = await agPost(
      owner(`http://localhost/api/startups/${SLUG}/agreements`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({ type: "share_transfer", title: "SH-4 paid", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar_estamp", stamp: { kind: "group", group: "TS01", value: 500 } }),
      }),
      sp,
    );
    expect(stamped.status).toBe(201);
    // 2 × ₹35 + ₹75 paper + ₹500 duty.
    expect(await balance()).toBe(start - (7000 + 7500 + 50000));

    const refused = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "Refuse this", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar" }) }), sp);
    const rj = (await refused.json()) as { id: string; error: string };
    expect(rj.error).toMatch(/Nothing was taken/);
    expect(await balance()).toBe(start - 64500);

    const paid = (await (await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "Withdraw me", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF, method: "aadhaar" }) }), sp)).json()) as { id: string };
    expect(await balance()).toBe(start - 64500 - 7000);
    const doc = [...fake.docs.keys()].pop()!;
    fake.docs.get(doc)!.state["asha@investor.example"] = "signed";
    const v = await agPatch(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${paid.id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "void" }) }), sp);
    expect(((await v.json()) as { refundedPaise: number }).refundedPaise).toBe(3500);
    expect(await balance()).toBe(start - 64500 - 3500);
    // Withdrawing twice refunds once.
    await agPatch(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${paid.id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "void" }) }), sp);
    expect(await balance()).toBe(start - 64500 - 3500);
    const ledger = ((await (await balGet(owner(`http://localhost/api/startups/${SLUG}/signing-balance`), sp)).json()) as { ledger: Array<{ kind: string }> }).ledger.map((l) => l.kind);
    expect(ledger.slice(0, 4)).toEqual(["refund", "charge", "reversal", "charge"]);
  });

  it("another organisation can't see or top up this company's signing balance", async () => {
    expect((await balGet(outsider(`http://localhost/api/startups/${SLUG}/signing-balance`), sp)).status).toBe(404);
    const order = [...fake.orders.keys()][0]!;
    const res = await balPost(
      outsider(`http://localhost/api/startups/${SLUG}/signing-balance`, { method: "POST", headers: json, body: JSON.stringify({ action: "confirm", orderId: order, paymentId: "pay_TESTtopup0001", signature: "a".repeat(64) }) }),
      sp,
    );
    // Refused before anything is looked up (unverified email or not a member), and nothing is credited.
    expect([403, 404]).toContain(res.status);
    expect([403, 404]).toContain((await balPost(outsider(`http://localhost/api/startups/${SLUG}/signing-balance`, { method: "POST", headers: json, body: JSON.stringify({ action: "topup", rupees: 500 }) }), sp)).status);
  });

  it("another organisation can't download, sync, remind, let in, re-open, list stamps or send", async () => {
    expect((await agGet(outsider(`http://localhost/api/startups/${SLUG}/agreements?id=${id}&download=signed`), sp)).status).toBe(404);
    for (const body of [{ action: "sync" }, { action: "remind" }, { action: "activate", email: "ravi@kaveri.example" }, { action: "reopen" }, { action: "void" }]) {
      expect((await agPatch(outsider(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`, { method: "PATCH", headers: json, body: JSON.stringify(body) }), sp)).status).toBe(404);
    }
    expect((await agGet(outsider(`http://localhost/api/startups/${SLUG}/agreements?stamps=1`), sp)).status).toBe(404);
  });
});
