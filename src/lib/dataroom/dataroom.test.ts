import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { createUserSession, SESSION_COOKIE_NAME } from "@/lib/security/auth";
import { MemoryStore, setObjectStoreForTests } from "@/lib/files/storage";
import { uploadFile } from "@/lib/files/vault";
import { buildDdIndex, DD_RULES } from "./dd-index";
import { deviceLabel } from "./store";
import { POST as createLink } from "@/app/api/startups/[slug]/links/route";
import { PATCH as patchLink, DELETE as deleteLink } from "@/app/api/links/[id]/route";
import { GET as roomGet } from "@/app/api/startups/[slug]/dataroom/route";
import { PATCH as roomLinkPatch } from "@/app/api/startups/[slug]/dataroom/links/[id]/route";
import { POST as answerPost } from "@/app/api/startups/[slug]/dataroom/questions/[id]/route";
import { POST as activityPost } from "@/app/api/share/[token]/activity/route";
import { GET as questionsGet, POST as questionsPost } from "@/app/api/share/[token]/questions/route";
import { GET as shareFileGet } from "@/app/api/share/[token]/files/[fileId]/route";

describe("due-diligence index", () => {
  const none = { capTable: false, registers: false, esop: false, valuation: false };

  it("is all missing for an empty company", () => {
    const idx = buildDdIndex([], none);
    expect(idx.covered).toBe(0);
    expect(idx.total).toBe(DD_RULES.length);
    expect(idx.lines.every((l) => l.source === "missing")).toBe(true);
  });

  it("ticks lines from matching vault files and from the app's own records", () => {
    const idx = buildDdIndex(
      [
        { id: "1", name: "Certificate of Incorporation.pdf", category: "incorporation" },
        { id: "2", name: "Board minutes Q1.pdf", category: "board" },
        { id: "3", name: "Random.pdf", category: "financial" },
      ],
      { capTable: true, registers: true, esop: false, valuation: false },
    );
    const by = new Map(idx.lines.map((l) => [l.id, l]));
    expect(by.get("coi")!.source).toBe("vault");
    expect(by.get("coi")!.files[0]!.name).toContain("Incorporation");
    expect(by.get("board_minutes")!.source).toBe("vault");
    expect(by.get("cap_table")!.source).toBe("app");
    expect(by.get("registers")!.source).toBe("app");
    // A file in the right folder but with an unrelated name does not count where keywords apply.
    expect(by.get("financials")!.source).toBe("missing");
    expect(idx.covered).toBe(4);
  });

  it("keeps a short device label and nothing else", () => {
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit Version/18.0 Mobile Safari/604.1")).toBe("Safari on iOS");
    expect(deviceLabel(null)).toBe("Browser on Other");
  });
});

describe("data room links: analytics, Q&A and download control", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-dataroom-test-"));
  const store = new MemoryStore();
  const slug = "kaveri-agritech";
  const otherSlug = "nilgiri-health-labs";
  let owner = "";
  let stranger = "";
  let fileId = "";
  let startupId = "";

  const params = <T,>(v: T) => ({ params: Promise.resolve(v) });
  const req = (url: string, cookie: string | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set("cookie", cookie);
    if (init.body) headers.set("content-type", "application/json");
    return new Request(`http://localhost${url}`, { ...init, headers });
  };

  beforeAll(async () => {
    process.env.PGLITE_DIR = tmpDir;
    delete process.env.DATABASE_URL;
    delete process.env.CLAMAV_HOST;
    delete (globalThis as { __db?: unknown }).__db;
    setObjectStoreForTests(store);
    const db = await getDb();
    const [user] = await db.select().from(schema.workspaceUsers).limit(1);
    const cookieFor = async (u: typeof user) =>
      `${SESSION_COOKIE_NAME}=${encodeURIComponent((await createUserSession({ user: u!, mfaVerified: true, authMethod: "test" })).token)}`;
    owner = await cookieFor(user);
    const [s] = await db
      .insert(schema.workspaceUsers)
      .values({ email: "stranger.dataroom@example.com", name: "Room Stranger", role: "ca_cs", passwordHash: "x", mfaEnabled: false, sessionVersion: 1 })
      .returning();
    stranger = await cookieFor(s);
    const [kaveri] = await db.select().from(schema.startups).where(eq(schema.startups.slug, slug)).limit(1);
    startupId = kaveri!.id;
    const up = await uploadFile({
      startup: { id: kaveri!.id, slug, name: kaveri!.name },
      filename: "Certificate of Incorporation.pdf",
      bytes: new Uint8Array(Buffer.from("%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\ntrailer\n%%EOF\n")),
      category: "incorporation",
      by: { actor: "test", userId: user!.id },
    });
    fileId = up.file.id;
  }, 60_000);

  afterAll(() => {
    setObjectStoreForTests(undefined);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function newLink(label: string, allowDownload = true) {
    const res = await createLink(
      req(`/api/startups/${slug}/links`, owner, {
        method: "POST",
        body: JSON.stringify({ recipientLabel: label, role: "investor", expiresInDays: 7, allowDownload }),
      }),
      params({ slug }),
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { link: { id: string; token: string; allowDownload: boolean } }).link;
  }

  it("blocks downloads on a view-only link but still allows viewing, and logs both", async () => {
    const link = await newLink("View-only fund", false);
    expect(link.allowDownload).toBe(false);
    const dl = await shareFileGet(req(`/api/share/${link.token}/files/${fileId}`, null), params({ token: link.token, fileId }));
    expect(dl.status).toBe(403);
    const view = await shareFileGet(req(`/api/share/${link.token}/files/${fileId}?view=1`, null), params({ token: link.token, fileId }));
    expect(view.status).toBe(200);
    expect(view.headers.get("content-disposition")).toBe("inline");

    // Turning downloads back on works; the company's view counts one view.
    const on = await roomLinkPatch(
      req(`/api/startups/${slug}/dataroom/links/${link.id}`, owner, { method: "PATCH", body: JSON.stringify({ allowDownload: true }) }),
      params({ slug, id: link.id }),
    );
    expect(on.status).toBe(200);
    const dl2 = await shareFileGet(req(`/api/share/${link.token}/files/${fileId}`, null), params({ token: link.token, fileId }));
    expect(dl2.status).toBe(200);

    const room = (await (await roomGet(req(`/api/startups/${slug}/dataroom`, owner), params({ slug }))).json()) as {
      analytics: Record<string, { views: number; downloads: number }>;
      ddIndex: { lines: { id: string; source: string }[] };
    };
    expect(room.analytics[link.id]).toMatchObject({ views: 1, downloads: 1 });
    expect(room.ddIndex.lines.find((l) => l.id === "coi")!.source).toBe("vault");
  });

  it("counts recipient visits but not the company's own preview", async () => {
    const link = await newLink("Visit counter");
    const sessionId = "abcdefghijklmnopqrstuv";
    const beat = (cookie: string | null) =>
      activityPost(req(`/api/share/${link.token}/activity`, cookie, { method: "POST", body: JSON.stringify({ sessionId }) }), params({ token: link.token }));
    expect((await (await beat(null)).json()) as { counted: boolean }).toMatchObject({ counted: true });
    expect((await (await beat(null)).json()) as { counted: boolean }).toMatchObject({ counted: true });
    expect((await (await beat(owner)).json()) as { counted: boolean }).toMatchObject({ counted: false });
    const bad = await activityPost(req(`/api/share/${link.token}/activity`, null, { method: "POST", body: JSON.stringify({ sessionId: "x" }) }), params({ token: link.token }));
    expect(bad.status).toBe(400);

    const room = (await (await roomGet(req(`/api/startups/${slug}/dataroom`, owner), params({ slug }))).json()) as {
      analytics: Record<string, { visits: number }>;
    };
    expect(room.analytics[link.id]!.visits).toBe(1);
  });

  it("keeps each recipient's questions private and lets only this company answer", async () => {
    const a = await newLink("Fund A");
    const b = await newLink("Fund B");
    const ask = await questionsPost(
      req(`/api/share/${a.token}/questions`, null, { method: "POST", body: JSON.stringify({ question: "Is the ESOP pool topped up?", fileId }) }),
      params({ token: a.token }),
    );
    expect(ask.status).toBe(201);
    const q = ((await ask.json()) as { question: { id: string; fileName: string } }).question;
    expect(q.fileName).toContain("Incorporation");

    const seenByB = (await (await questionsGet(req(`/api/share/${b.token}/questions`, null), params({ token: b.token }))).json()) as { questions: unknown[] };
    expect(seenByB.questions).toHaveLength(0);
    const seenByA = (await (await questionsGet(req(`/api/share/${a.token}/questions`, null), params({ token: a.token }))).json()) as { questions: unknown[] };
    expect(seenByA.questions).toHaveLength(1);

    // Another company in the same organisation cannot answer it.
    const wrongCompany = await answerPost(
      req(`/api/startups/${otherSlug}/dataroom/questions/${q.id}`, owner, { method: "POST", body: JSON.stringify({ answer: "nope" }) }),
      params({ slug: otherSlug, id: q.id }),
    );
    expect(wrongCompany.status).toBe(404);
    // Someone outside the organisation cannot see the company at all.
    const outsider = await answerPost(
      req(`/api/startups/${slug}/dataroom/questions/${q.id}`, stranger, { method: "POST", body: JSON.stringify({ answer: "nope" }) }),
      params({ slug, id: q.id }),
    );
    expect(outsider.status).toBe(404);
    expect((await roomGet(req(`/api/startups/${slug}/dataroom`, stranger), params({ slug }))).status).toBe(404);
    expect((await roomGet(req(`/api/startups/${slug}/dataroom`, null), params({ slug }))).status).toBe(401);

    const ok = await answerPost(
      req(`/api/startups/${slug}/dataroom/questions/${q.id}`, owner, { method: "POST", body: JSON.stringify({ answer: "Yes, in March." }) }),
      params({ slug, id: q.id }),
    );
    expect(ok.status).toBe(200);
    const after = (await (await questionsGet(req(`/api/share/${a.token}/questions`, null), params({ token: a.token }))).json()) as {
      questions: { answer: string; linkId?: string }[];
    };
    expect(after.questions[0]!.answer).toBe("Yes, in March.");
    expect(after.questions[0]!.linkId).toBeUndefined();
  });

  it("refuses a link's download setting from another company's address", async () => {
    const link = await newLink("Cross-company");
    const res = await roomLinkPatch(
      req(`/api/startups/${otherSlug}/dataroom/links/${link.id}`, owner, { method: "PATCH", body: JSON.stringify({ allowDownload: false }) }),
      params({ slug: otherSlug, id: link.id }),
    );
    expect(res.status).toBe(404);
  });

  it("shuts every recipient route once a link is revoked, and deleting a link removes its activity", async () => {
    const link = await newLink("Revoked fund");
    await questionsPost(
      req(`/api/share/${link.token}/questions`, null, { method: "POST", body: JSON.stringify({ question: "Before revoke?" }) }),
      params({ token: link.token }),
    );
    const rev = await patchLink(req(`/api/links/${link.id}`, owner, { method: "PATCH", body: JSON.stringify({ action: "revoke" }) }), params({ id: link.id }));
    expect(rev.status).toBe(200);
    expect((await questionsGet(req(`/api/share/${link.token}/questions`, null), params({ token: link.token }))).status).toBe(403);
    expect(
      (await activityPost(req(`/api/share/${link.token}/activity`, null, { method: "POST", body: JSON.stringify({ sessionId: "abcdefghijklmnopqrstuv" }) }), params({ token: link.token }))).status,
    ).toBe(403);
    expect((await shareFileGet(req(`/api/share/${link.token}/files/${fileId}?view=1`, null), params({ token: link.token, fileId }))).status).toBe(403);

    const del = await deleteLink(req(`/api/links/${link.id}`, owner, { method: "DELETE" }), params({ id: link.id }));
    expect(del.status).toBe(200);
    const room = (await (await roomGet(req(`/api/startups/${slug}/dataroom`, owner), params({ slug }))).json()) as {
      questions: { linkId: string }[];
    };
    expect(room.questions.some((q) => q.linkId === link.id)).toBe(false);
    expect(startupId).toBeTruthy();
  });
});
