import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import * as esignList from "@/app/api/board/esign/route";
import * as esignOne from "@/app/api/board/esign/[id]/route";
import * as board from "@/app/api/board/route";
import * as boardOne from "@/app/api/board/[id]/route";
import * as sign from "@/app/api/sign/[token]/route";

/**
 * End-to-end e-sign and board flows through the real routes: a circular resolution passes when the
 * majority approves, signers only see their own document, and another organisation can't read or change
 * anything (multi-tenant isolation).
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-esign-"));
const p = (o: Record<string, string>) => ({ params: Promise.resolve(o) }) as any;
const json = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });

let owner: ReturnType<typeof requester>;
let outsider: ReturnType<typeof requester>;

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
  owner = requester(await signIn());
  const reg = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.91" },
      body: JSON.stringify({ email: "outsider@esign-test.example", name: "Omar Outsider", password: ["Esign", "Test", "Passphrase", "82"].join("-"), acceptTerms: true, organisationName: "Outsider LLP" }),
    }),
  );
  expect(reg.status).toBe(201);
  outsider = requester(readCookie(reg, "stakethread_session")!);
}, 90_000);

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe("circular resolution by e-sign", () => {
  let envelopeId = "";
  const tokens: Record<string, string> = {};

  it("drafts, sends and hands out one private link per director", async () => {
    const res = await esignList.POST(
      owner(
        "http://localhost/api/board/esign",
        json({
          companyId: "mldynamic",
          rule: "sec175",
          title: "Open a current account with HDFC Bank",
          body: "RESOLVED THAT a current account be opened with HDFC Bank, Madhapur branch.",
          signers: [
            { name: "Asha Rao", email: "asha@example.com" },
            { name: "Vikram Iyer", email: "vikram@example.com" },
            { name: "Neha Gupta", email: "neha@example.com" },
          ],
        }),
      ),
    );
    expect(res.status).toBe(201);
    envelopeId = ((await res.json()) as { id: string }).id;
    const sent = await esignOne.PATCH(owner(`http://localhost/api/board/esign/${envelopeId}`, json({ action: "send" }, "PATCH")), p({ id: envelopeId }));
    expect(sent.status).toBe(200);
    const { delivery } = (await sent.json()) as { delivery: Array<{ email: string; url: string }> };
    expect(delivery).toHaveLength(3);
    for (const d of delivery) tokens[d.email] = d.url.split("/sign/")[1]!;
  });

  it("shows a signer only their own document, without other signers' emails", async () => {
    const res = await sign.GET(new Request(`http://localhost/api/sign/${tokens["asha@example.com"]}`), p({ token: tokens["asha@example.com"]! }));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("HDFC Bank");
    expect(text).not.toContain("vikram@example.com");
    const bad = await sign.GET(new Request("http://localhost/api/sign/x".padEnd(80, "x")), p({ token: "x".repeat(60) }));
    expect(bad.status).toBe(404);
  });

  it("passes when a majority approves, and records the evidence", async () => {
    const view = (await (await sign.GET(new Request("http://localhost/x"), p({ token: tokens["asha@example.com"]! }))).json()) as { envelope: { documentHash: string } };
    const respond = (email: string, decision: string, extra: Record<string, unknown> = {}) =>
      sign.POST(
        new Request(`http://localhost/api/sign/${tokens[email]}`, { ...json({ action: "respond", decision, consent: true, documentHash: view.envelope.documentHash, signatureKind: "typed", signatureText: email.split("@")[0], ...extra }), headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.5", "user-agent": "vitest" } }),
        p({ token: tokens[email]! }),
      );
    expect((await respond("asha@example.com", "approve", { consent: false })).status).toBe(400);
    expect((await respond("asha@example.com", "approve", { documentHash: "0".repeat(64) })).status).toBe(409);
    expect((await respond("asha@example.com", "approve")).status).toBe(200);
    expect((await respond("asha@example.com", "dissent")).status).toBe(409); // one answer per signer
    const after = (await (await respond("vikram@example.com", "approve")).json()) as { envelope: { status: string } };
    expect(after.envelope.status).toBe("passed");
    expect((await respond("neha@example.com", "dissent")).status).toBe(409); // closed

    const detail = (await (await esignOne.GET(owner(`http://localhost/api/board/esign/${envelopeId}`), p({ id: envelopeId }))).json()) as {
      envelope: { status: string; certificateHash: string; signers: Array<{ verification: string; ip: string }> };
      chain: { valid: boolean };
      events: Array<{ action: string }>;
    };
    expect(detail.envelope.status).toBe("passed");
    expect(detail.envelope.certificateHash).toMatch(/^[0-9a-f]{64}$/);
    expect(detail.chain.valid).toBe(true);
    expect(detail.envelope.signers[0]!.verification).toBe("link_only"); // no email provider in tests
    expect(detail.envelope.signers[0]!.ip).toBe("203.0.113.5");
    expect(detail.events.map((e) => e.action)).toEqual(expect.arrayContaining(["created", "sent", "viewed", "responded", "closed"]));
  });

  it("keeps other organisations out", async () => {
    const list = await esignList.GET(outsider("http://localhost/api/board/esign?company=mldynamic"));
    expect(list.status).toBe(404);
    for (const method of ["GET", "PATCH"] as const) {
      const h = esignOne[method] as (r: Request, c: unknown) => Promise<Response>;
      const res = await h(outsider(`http://localhost/api/board/esign/${envelopeId}`, method === "GET" ? {} : json({ action: "void" }, "PATCH")), p({ id: envelopeId }));
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain("HDFC");
    }
    // The outsider's own company list must not include the envelope either.
    const own = await esignList.GET(outsider("http://localhost/api/board/esign"));
    if (own.ok) expect(await own.text()).not.toContain(envelopeId);
  });
});

describe("meetings, minutes book and action items", () => {
  // Minutes lock 30 days after a meeting, so the dates move with today instead of going stale.
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  let meetingId = "";
  it("schedules a meeting, checks quorum and notice", async () => {
    await board.POST(owner("http://localhost/api/board", json({ companyId: "mldynamic", type: "director", name: "Asha Rao", email: "asha@example.com", din: "01234567" })));
    await board.POST(owner("http://localhost/api/board", json({ companyId: "mldynamic", type: "director", name: "Vikram Iyer", email: "vikram@example.com" })));
    const dirs = (await (await board.POST(owner("http://localhost/api/board", json({ companyId: "mldynamic", type: "director", name: "Neha Gupta" })))).json()) as { directors: Array<{ id: string; name: string }> };
    expect(dirs.directors.length).toBeGreaterThanOrEqual(3);
    const res = await board.POST(owner("http://localhost/api/board", json({ companyId: "mldynamic", type: "meeting", kind: "board", title: "Q4 board meeting", date: daysAgo(5), agenda: ["Allotment of shares"] })));
    expect(res.status).toBe(201);
    meetingId = ((await res.json()) as { id: string }).id;
    const patch = (body: unknown) => boardOne.PATCH(owner(`http://localhost/api/board/${meetingId}?type=meeting`, json(body, "PATCH")), p({ id: meetingId }));
    await patch({ action: "details", noticeDate: daysAgo(15), mode: "video", videoLink: "https://meet.example.com/abc", recordingLocation: "Company drive" });
    const att = (await (await patch({ action: "attendance", rows: dirs.directors.slice(0, 2).map((d) => ({ directorId: d.id, name: d.name, capacity: "Director", mode: "video" })) })).json()) as {
      checks: { quorum: { ok: boolean }; notice: { ok: boolean }; video: { ok: boolean } };
    };
    expect(att.checks.quorum.ok).toBe(true);
    expect(att.checks.notice.ok).toBe(true);
    expect(att.checks.video.ok).toBe(true);
  });

  it("numbers minute book pages, locks the text and extracts action items", async () => {
    const patch = (body: unknown) => boardOne.PATCH(owner(`http://localhost/api/board/${meetingId}?type=meeting`, json(body, "PATCH")), p({ id: meetingId }));
    const text = "MINUTES OF THE BOARD MEETING\n1. ALLOTMENT\nThe board allotted 1,000 equity shares.\nACTION: File PAS-3 @Asha Rao by 2026-12-15";
    expect((await patch({ action: "minutes_save", text })).status).toBe(200);
    const ex = (await (await patch({ action: "extract_actions" })).json()) as { added: number; actions: Array<{ title: string; owner: string }> };
    expect(ex.added).toBe(1);
    expect(ex.actions[0]).toMatchObject({ title: "File PAS-3", owner: "Asha Rao" });
    const fin = (await (await patch({ action: "minutes_finalise" })).json()) as { meeting: { minutesPageFrom: number; minutesPageTo: number; minutesHash: string } };
    expect(fin.meeting.minutesPageFrom).toBeGreaterThanOrEqual(1);
    expect(fin.meeting.minutesHash).toMatch(/^[0-9a-f]{64}$/);
    expect((await patch({ action: "minutes_save", text: `${text}\nEdited later, should be refused.` })).status).toBe(409);
  });

  it("keeps other organisations out of meetings, directors and actions", async () => {
    const get = await boardOne.GET(outsider(`http://localhost/api/board/${meetingId}?type=meeting`), p({ id: meetingId }));
    expect(get.status).toBe(404);
    const edit = await boardOne.PATCH(outsider(`http://localhost/api/board/${meetingId}?type=meeting`, json({ action: "details", title: "Hacked" }, "PATCH")), p({ id: meetingId }));
    expect(edit.status).toBe(404);
    const data = (await (await board.GET(owner("http://localhost/api/board?company=mldynamic"))).json()) as { directors: Array<{ id: string }>; actions: Array<{ id: string }> };
    const dirId = data.directors[0]!.id;
    const del = await boardOne.DELETE(outsider(`http://localhost/api/board/${dirId}?type=director`, { method: "DELETE" }), p({ id: dirId }));
    expect(del.status).toBe(404);
    const actId = data.actions[0]!.id;
    const done = await boardOne.PATCH(outsider(`http://localhost/api/board/${actId}?type=action`, json({ status: "done" }, "PATCH")), p({ id: actId }));
    expect(done.status).toBe(404);
    const theirs = await board.GET(outsider("http://localhost/api/board"));
    if (theirs.ok) expect(await theirs.text()).not.toContain("Asha Rao");
    // An action item can't be attached to another company's meeting.
    const cross = await board.POST(outsider("http://localhost/api/board", json({ type: "action", title: "Sneaky", meetingId })));
    expect([400, 403, 404]).toContain(cross.status);
  });
});
