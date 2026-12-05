import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as healthGet } from "./health/route";
import { GET as startupsGet } from "./startups/route";
import { GET as startupGet } from "./startups/[slug]/route";
import { POST as createInstrument } from "./startups/[slug]/instruments/route";
import { PATCH as patchInstrument, DELETE as deleteInstrument } from "./instruments/[id]/route";
import { POST as createDraft } from "./startups/[slug]/drafts/route";
import { PATCH as patchDraft, DELETE as deleteDraft } from "./drafts/[id]/route";
import { POST as createLink } from "./startups/[slug]/links/route";
import { PATCH as patchLink, DELETE as deleteLink } from "./links/[id]/route";
import { GET as getShare } from "./share/[token]/route";

import { getDb } from "@/db";
import { requester, signIn } from "@/test/session";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-api-test-"));

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
  authed = requester(await signIn());
}, 60_000);

let authed: (url: string, init?: RequestInit) => Request;

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("API routes end-to-end", () => {
  it("reports healthy DB and returns 5 seeded synthetic startups", async () => {
    const hRes = await healthGet();
    expect(hRes.status).toBe(200);
    const hJson = (await hRes.json()) as { ok: boolean; startupsCount?: number };
    expect(hJson.ok).toBe(true);
    expect(hJson.startupsCount).toBeUndefined();

    const anon = await startupsGet(new Request("http://localhost/api/startups"));
    expect(anon.status).toBe(401);

    const sRes = await startupsGet(authed("http://localhost/api/startups"));
    expect(sRes.status).toBe(200);
    const sJson = (await sRes.json()) as { firm: { name: string }; clients: { startup: { slug: string } }[] };
    expect(sJson.firm.name).toContain("Sample");
    expect(sJson.clients).toHaveLength(5);
  });

  it("supports full CRUD on instruments and recalculates cap table", async () => {
    const postReq = authed("http://localhost/api/startups/kaveri-agritech/instruments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        holder: "Test Angel (synthetic)",
        holderType: "investor",
        kind: "ccps",
        series: "Seed Ext CCPS",
        shares: 250_000,
        investedInr: 10_000_000,
        conversionRatio: 1,
        liqMultiple: 1,
      }),
    });
    const createdRes = await createInstrument(postReq, { params: Promise.resolve({ slug: "kaveri-agritech" }) });
    expect(createdRes.status).toBe(201);
    const { instrument } = (await createdRes.json()) as { instrument: { id: string; shares: number } };
    expect(instrument.shares).toBe(250_000);

    const patchReq = authed(`http://localhost/api/instruments/${instrument.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shares: 300_000 }),
    });
    const patchedRes = await patchInstrument(patchReq, { params: Promise.resolve({ id: instrument.id }) });
    expect(patchedRes.status).toBe(200);
    const patchedJson = (await patchedRes.json()) as { instrument: { shares: number } };
    expect(patchedJson.instrument.shares).toBe(300_000);

    const getRes = await startupGet(authed("http://localhost/api/startups/kaveri-agritech"), {
      params: Promise.resolve({ slug: "kaveri-agritech" }),
    });
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as { instruments: { id: string }[] };
    expect(getJson.instruments.some((i) => i.id === instrument.id)).toBe(true);

    const delRes = await deleteInstrument(authed(`http://localhost/api/instruments/${instrument.id}`), {
      params: Promise.resolve({ id: instrument.id }),
    });
    expect(delRes.status).toBe(200);
  });

  it("generates secretarial draft, enforces reviewer name on review, and deletes draft", async () => {
    const createReq = authed("http://localhost/api/startups/kaveri-agritech/drafts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "filing_checklist",
        inputs: {
          meetingDate: "2026-12-20",
          instrument: "Series A CCPS",
          sharesOrAmount: "1,000,000 shares",
          allottee: "Demo Fund (synthetic)",
          issuePrice: "₹100",
        },
      }),
    });
    const cRes = await createDraft(createReq, { params: Promise.resolve({ slug: "kaveri-agritech" }) });
    expect(cRes.status).toBe(201);
    const { draft } = (await cRes.json()) as { draft: { id: string; body: string; status: string } };
    expect(draft.status).toBe("draft");
    expect(draft.body).toContain("PAS-3");

    // Rejects reviewed_by_human without reviewer name
    const badPatch = await patchDraft(
      authed(`http://localhost/api/drafts/${draft.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "reviewed_by_human" }),
      }),
      { params: Promise.resolve({ id: draft.id }) },
    );
    expect(badPatch.status).toBe(400);

    // Accepts reviewed_by_human with reviewer name
    const okPatch = await patchDraft(
      authed(`http://localhost/api/drafts/${draft.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "reviewed_by_human", reviewer: "CS Ananya Kulkarni (synthetic)" }),
      }),
      { params: Promise.resolve({ id: draft.id }) },
    );
    expect(okPatch.status).toBe(200);

    const del = await deleteDraft(authed(`http://localhost/api/drafts/${draft.id}`), {
      params: Promise.resolve({ id: draft.id }),
    });
    expect(del.status).toBe(200);
  });

  it("creates, views, revokes, and deletes a mock data-room share link", async () => {
    const cRes = await createLink(
      authed("http://localhost/api/startups/sutra-payments/links", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          recipientLabel: "External Auditor (synthetic)",
          role: "auditor",
          expiresInDays: 5,
        }),
      }),
      { params: Promise.resolve({ slug: "sutra-payments" }) },
    );
    expect(cRes.status).toBe(201);
    const { link } = (await cRes.json()) as { link: { id: string; token: string; state: string } };
    expect(link.state).toBe("active");

    const viewActive = await getShare(authed(`http://localhost/api/share/${link.token}`), {
      params: Promise.resolve({ token: link.token }),
    });
    expect(viewActive.status).toBe(200);
    const activeJson = (await viewActive.json()) as { state: string; documents: unknown[] };
    expect(activeJson.state).toBe("active");
    expect(activeJson.documents.length).toBeGreaterThan(0);

    const revokeRes = await patchLink(
      authed(`http://localhost/api/links/${link.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "revoke" }),
      }),
      { params: Promise.resolve({ id: link.id }) },
    );
    expect(revokeRes.status).toBe(200);

    const viewRevoked = await getShare(authed(`http://localhost/api/share/${link.token}`), {
      params: Promise.resolve({ token: link.token }),
    });
    const revokedJson = (await viewRevoked.json()) as { state: string; documents: unknown[] };
    expect(revokedJson.state).toBe("revoked");
    expect(revokedJson.documents).toHaveLength(0);

    const del = await deleteLink(authed(`http://localhost/api/links/${link.id}`), {
      params: Promise.resolve({ id: link.id }),
    });
    expect(del.status).toBe(200);
  });

  it("rejects anonymous writes", async () => {
    const res = await createInstrument(
      new Request("http://localhost/api/startups/kaveri-agritech/instruments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ holder: "X", holderType: "investor", kind: "equity", shares: 1, investedInr: 1 }),
      }),
      { params: Promise.resolve({ slug: "kaveri-agritech" }) },
    );
    expect(res.status).toBe(401);
  });
});
