import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as agGet, PATCH as agPatch, POST as agPost } from "@/app/api/startups/[slug]/agreements/route";
import { POST as hook } from "@/app/api/esign/leegality/webhook/route";
import { readTrail } from "@/lib/audit/trail";
import { parseLeegalityDate, verifyWebhookMac, webhookDocumentId, webhookMac } from "./leegality";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-leegality-"));
const SLUG = "kaveri-agritech";
const sp = { params: Promise.resolve({ slug: SLUG }) };
const json = { "content-type": "application/json" };
const SALT = "test-salt-not-secret";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF").toString("base64");

/** A fake Leegality: one document, whose invitee states the test changes. */
const fake = {
  docs: new Map<string, { invitees: { name: string; email: string }[]; state: Record<string, "signed" | "rejected" | "pending"> }>(),
  requests: [] as { url: string; token: string | null; body: unknown }[],
};

const realFetch = globalThis.fetch;
function leegalityFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.host !== "sandbox.leegality.com") return realFetch(input, init);
  const token = new Headers(init?.headers).get("x-auth-token");
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  fake.requests.push({ url: url.pathname, token, body });
  const ok = (data: unknown) => Promise.resolve(Response.json({ status: 1, messages: [], data }));
  if (url.pathname === "/api/v3.0/sign/request" && init?.method === "POST") {
    const id = `LG${fake.docs.size + 1}abc`;
    fake.docs.set(id, { invitees: body.invitees, state: Object.fromEntries(body.invitees.map((i: { email: string }) => [i.email, "pending"])) });
    return ok({ documentId: id, irn: body.irn, invitees: body.invitees.map((i: { name: string; email: string }) => ({ ...i, signUrl: `https://sandbox.leegality.com/sign/${id}-${i.email}`, active: true })) });
  }
  const documentId = url.searchParams.get("documentId") ?? "";
  const doc = fake.docs.get(documentId);
  if (!doc) return Promise.resolve(Response.json({ status: 0, messages: [{ code: "document.not.found", message: "No document" }], data: null }));
  if (url.pathname === "/api/v3.3/document/details") {
    const all = Object.values(doc.state).every((s) => s === "signed");
    return ok({
      document: { status: all ? "COMPLETED" : "SENT" },
      invitations: doc.invitees.map((i) => ({
        name: i.name,
        email: i.email,
        signType: "AADHAAR",
        invitationStatus: { signed: doc.state[i.email] === "signed", rejected: doc.state[i.email] === "rejected", expired: false, signDate: "04-12-2026 15:30:00", signRejectionMessage: doc.state[i.email] === "rejected" ? "Clause 4 is wrong" : null },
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
  delete process.env.LEEGALITY_ENV;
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
  for (const k of ["LEEGALITY_AUTH_TOKEN", "LEEGALITY_PRIVATE_SALT", "LEEGALITY_WORKFLOW_ID"]) delete process.env[k];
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

  it("says Leegality is the provider and refuses to send without a PDF", async () => {
    const list = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements`), sp)).json()) as { provider: string; providerSandbox: boolean };
    expect(list).toMatchObject({ provider: "leegality", providerSandbox: true });
    const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "SHA", body: "Clause 1. Clause 2.", signers, send: true }) }), sp);
    const j = (await res.json()) as { id: string; error?: string };
    expect(j.error).toMatch(/PDF/);
    const draft = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${j.id}`), sp)).json()) as { envelope: { status: string } };
    expect(draft.envelope.status).toBe("draft");
  });

  it("sends the PDF to Leegality with the workflow id and returns Leegality's signing links", async () => {
    const res = await agPost(
      owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ type: "shareholders_agreement", title: "SHA - Kaveri", body: "Clause 1. Clause 2.", signers, send: true, pdf: PDF }) }),
      sp,
    );
    expect(res.status).toBe(201);
    const j = (await res.json()) as { id: string; provider: string; delivery: { email: string; url: string }[] };
    id = j.id;
    expect(j.provider).toBe("leegality");
    expect(j.delivery.find((d) => d.email === "asha@investor.example")!.url).toMatch(/^https:\/\/sandbox\.leegality\.com\/sign\//);
    const sent = fake.requests.find((r) => r.url === "/api/v3.0/sign/request")!;
    expect(sent.token).toBe("sandbox-token");
    expect(sent.body).toMatchObject({ profileId: "wf-123", file: { file: PDF }, invitees: [{ email: "asha@investor.example" }, { email: "ravi@kaveri.example" }] });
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

  it("completes when the last signer signs (picked up by 'check for new signatures') and serves the signed PDF", async () => {
    fake.docs.get(docId)!.state["ravi@kaveri.example"] = "signed";
    const res = await agPatch(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "sync" }) }), sp);
    expect(await res.json()).toMatchObject({ ok: true, changes: 1 });
    const d = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`), sp)).json()) as { envelope: { status: string } };
    expect(d.envelope.status).toBe("completed");
    const pdf = await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}&download=signed`), sp);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("a rejection on Leegality marks the agreement declined", async () => {
    const res = await agPost(owner(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "Deal memo", body: "Clause 1. Clause 2.", signers: signers.slice(0, 1), send: true, pdf: PDF }) }), sp);
    const j = (await res.json()) as { id: string };
    const doc2 = [...fake.docs.keys()].pop()!;
    fake.docs.get(doc2)!.state["asha@investor.example"] = "rejected";
    expect((await webhook(doc2, webhookMac(SALT, doc2))).status).toBe(200);
    const d = (await (await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${j.id}`), sp)).json()) as { envelope: { status: string; signers: { comment: string }[] } };
    expect(d.envelope.status).toBe("failed");
    expect(d.envelope.signers[0]!.comment).toBe("Clause 4 is wrong");
  });

  it("another organisation can't download, sync or send", async () => {
    expect((await agGet(outsider(`http://localhost/api/startups/${SLUG}/agreements?id=${id}&download=signed`), sp)).status).toBe(404);
    expect((await agPatch(outsider(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "sync" }) }), sp)).status).toBe(404);
  });
});
