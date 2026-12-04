import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as agGet, PATCH as agPatch, POST as agPost } from "@/app/api/startups/[slug]/agreements/route";
import { GET as signGet, POST as signPost } from "@/app/api/sign/[token]/route";
import { readTrail } from "@/lib/audit/trail";
import { agreementTemplate } from "./agreements";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-agreements-"));
const SLUG = "kaveri-agritech";
const sp = { params: Promise.resolve({ slug: SLUG }) };
const json = { "content-type": "application/json" };

let owner: ReturnType<typeof requester>;
let outsider: ReturnType<typeof requester>;

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  process.env.WEBHOOKS_DISABLED = "1";
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
  owner = requester(await signIn());
  const reg = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "cf-connecting-ip": "192.0.2.91" },
      body: JSON.stringify({ email: "ag-outsider@example.com", name: "Ola Outsider", password: "Agree-Test-Passphrase-1234", acceptTerms: true, organisationName: "Elsewhere" }),
    }),
  );
  outsider = requester(readCookie(reg, "stakethread_session")!);
}, 90_000);

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe("agreement templates", () => {
  it("names the company and the parties and says it is a starter draft", () => {
    const t = agreementTemplate("shareholders_agreement", {
      companyName: "Kaveri Agritech Private Limited",
      cin: "U01100KA2021PTC123456",
      city: "Bengaluru",
      state: "Karnataka",
      dateLabel: "4 December 2026",
      parties: [{ name: "Anita Rao", email: "a@x.example", role: "Shareholder" }],
    });
    expect(t.title).toMatch(/Shareholders' agreement/);
    expect(t.body).toMatch(/STARTER DRAFT/);
    expect(t.body).toMatch(/stamped/);
    expect(t.body).toMatch(/1\. Anita Rao \(Shareholder\)/);
    expect(agreementTemplate("deal_memo", { companyName: "K", cin: "", city: "", state: "", dateLabel: "x", parties: [] }).body).toMatch(/non-binding/);
  });
});

describe("agreements for shareholders, directors and firms", () => {
  let id: string;
  let token: string;

  it("lists suggested signers from the cap table and director register", async () => {
    const res = await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements`), sp);
    expect(res.status).toBe(200);
    const j = (await res.json()) as { suggestions: { shareholders: unknown[]; directors: unknown[] }; canWrite: boolean };
    expect(j.canWrite).toBe(true);
    expect(Array.isArray(j.suggestions.shareholders)).toBe(true);
  });

  it("creates and sends a shareholders' agreement; without email the sender gets private links", async () => {
    const res = await agPost(
      owner(`http://localhost/api/startups/${SLUG}/agreements`, {
        method: "POST",
        headers: { ...json, "cf-connecting-ip": "49.36.20.20" },
        body: JSON.stringify({
          type: "shareholders_agreement",
          title: "Shareholders' agreement - Kaveri",
          body: "The parties agree to the terms below. Clause 1. Clause 2.",
          signers: [
            { name: "Asha Investor", email: "asha@investor.example", role: "Shareholder" },
            { name: "Mehta Firm", email: "partner@mehta.example", role: "Company secretary" },
          ],
          send: true,
        }),
      }),
      sp,
    );
    expect(res.status).toBe(201);
    const j = (await res.json()) as { id: string; delivery: { url: string | null; email: string }[] };
    id = j.id;
    expect(j.delivery).toHaveLength(2);
    token = new URL(j.delivery.find((d) => d.email === "asha@investor.example")!.url!).pathname.split("/").pop()!;
    expect(token.length).toBeGreaterThan(20);
  });

  it("the signer sees this company's name (never another company's letterhead) and the agreement legal notes", async () => {
    const res = await signGet(new Request(`http://localhost/api/sign/${token}`, { headers: { "cf-connecting-ip": "89.187.1.1" } }), { params: Promise.resolve({ token }) });
    expect(res.status).toBe(200);
    const j = (await res.json()) as { company: { name: string } | null; legal: { points: string[] }; envelope: { documentHash: string } };
    expect(j.company?.name).toMatch(/Kaveri/i);
    expect(j.legal.points.join(" ")).toMatch(/Stamp Act/);

    const signed = await signPost(
      new Request(`http://localhost/api/sign/${token}`, {
        method: "POST",
        headers: { ...json, "cf-connecting-ip": "49.36.30.30" },
        body: JSON.stringify({ action: "respond", decision: "sign", consent: true, documentHash: j.envelope.documentHash, signatureKind: "typed", signatureText: "Asha Investor" }),
      }),
      { params: Promise.resolve({ token }) },
    );
    expect(signed.status).toBe(200);

    const db = await getDb();
    const rows = await db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.resourceId, id), eq(schema.auditLogs.action, "esign.signed")));
    expect(rows).toHaveLength(1);
    const kaveri = (await db.select().from(schema.startups).where(eq(schema.startups.slug, SLUG)))[0]!;
    expect(rows[0]!.startupId).toBe(kaveri.id);
    const t = readTrail(rows[0]!.metadata)!;
    expect(t.actor).toMatchObject({ userId: null, email: "asha@investor.example", guestVia: "esign_link" });
    expect(t.network.ip).toBe("49.36.30.30");
  });

  it("shows signer status, verification and IP to the company", async () => {
    const res = await agGet(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`), sp);
    const j = (await res.json()) as { envelope: { signers: { email: string; decision: string | null; verification: string | null; ip: string | null }[] }; chain: { valid: boolean } };
    const asha = j.envelope.signers.find((s) => s.email === "asha@investor.example")!;
    expect(asha).toMatchObject({ decision: "sign", verification: "link_only", ip: "49.36.30.30" });
    expect(j.chain.valid).toBe(true);
  });

  it("another organisation can't list, open, create or change this company's agreements", async () => {
    expect((await agGet(outsider(`http://localhost/api/startups/${SLUG}/agreements`), sp)).status).toBe(404);
    expect((await agGet(outsider(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`), sp)).status).toBe(404);
    const post = await agPost(outsider(`http://localhost/api/startups/${SLUG}/agreements`, { method: "POST", headers: json, body: JSON.stringify({ title: "x", body: "xxxxxxxxxxxx", signers: [] }) }), sp);
    expect(post.status).toBe(404);
    const patch = await agPatch(outsider(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "void" }) }), sp);
    expect(patch.status).toBe(404);
  });

  it("withdraws an agreement", async () => {
    const res = await agPatch(owner(`http://localhost/api/startups/${SLUG}/agreements?id=${id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "void", reason: "test" }) }), sp);
    expect(res.status).toBe(200);
  });
});
