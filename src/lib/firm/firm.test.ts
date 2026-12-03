import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as firmGet, POST as firmPost } from "@/app/api/firm/route";
import { PATCH as firmPatch } from "@/app/api/firm/[id]/route";
import { saveG2Record } from "@/lib/registers/g2-store";
import { GET as reqGet, POST as reqPost } from "@/app/api/startups/[slug]/requests/route";
import { parseCin, parseOnboardingInput } from "./cin";
import { checkUdin } from "./udin";
import { buildWorkload } from "./workspace";

describe("CIN parsing", () => {
  it("reads state, year, type and sector from a CIN", () => {
    const c = parseCin("u62099ts2025ptc197309", 2026)!;
    expect(c.state).toBe("Telangana");
    expect(c.year).toBe(2025);
    expect(c.type).toBe("Private limited company");
    expect(c.sector).toBe("Software and IT");
    expect(c.listed).toBe(false);
  });
  it("rejects malformed CINs, unknown states and future years", () => {
    expect(parseCin("U62099TS2025PTC19730")).toBeNull();
    expect(parseCin("U62099ZZ2025PTC197309")).toBeNull();
    expect(parseCin("U62099TS2099PTC197309", 2026)).toBeNull();
  });
  it("parses a plain CIN list and flags duplicates and missing names", () => {
    const rows = parseOnboardingInput("U62099TS2025PTC197309, ML Dynamic Solutions Pvt Ltd\nU62099TS2025PTC197309,Again\nU72900KA2019PTC123456", ["U72900KA2019PTC123456"], 2026);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ name: "ML Dynamic Solutions Pvt Ltd", state: "Telangana", incorporationYear: 2025, duplicate: false, problems: [] });
    expect(rows[1]!.duplicate).toBe(true);
    expect(rows[2]!.duplicate).toBe(true);
    expect(rows[2]!.problems).toContain("Add the company name");
  });
  it("parses a CSV with a header row and quoted names", () => {
    const rows = parseOnboardingInput('Company name,CIN,City,Authorised shares\n"Acme, Pvt Ltd",U72900KA2019PTC123456,Bengaluru,"1,000,000"', [], 2026);
    expect(rows[0]).toMatchObject({ name: "Acme, Pvt Ltd", city: "Bengaluru", authorisedShares: 1_000_000, state: "Karnataka" });
  });
});

describe("UDIN checks", () => {
  it("accepts an ICAI UDIN and checks the membership number inside it", () => {
    expect(checkUdin("24123456ABCDEF1234", "icai", "123456").ok).toBe(true);
    expect(checkUdin("24123456ABCDEF1234", "icai", "654321").ok).toBe(false);
    expect(checkUdin("2412345ABCDEF1234", "icai").ok).toBe(false);
  });
  it("accepts an ICSI UDIN", () => {
    expect(checkUdin("F012345C000123456", "icsi", "12345").ok).toBe(true);
    expect(checkUdin("X012345C000123456", "icsi").ok).toBe(false);
  });
});

describe("Workload", () => {
  it("counts clients and requests per lead, with unassigned last", () => {
    const rows = buildWorkload({
      staff: [
        { userId: "a", name: "Asha", role: "professional" },
        { userId: "b", name: "Bala", role: "professional" },
      ],
      clientIds: ["c1", "c2", "c3"],
      assignments: [
        { startupId: "c1", leadUserId: "a", reviewerUserId: "b" },
        { startupId: "c2", leadUserId: "a", reviewerUserId: null },
        { startupId: "other-firm", leadUserId: "b", reviewerUserId: null },
      ],
      requests: [
        { startupId: "c1", status: "open", dueDate: "2026-12-01" },
        { startupId: "c2", status: "submitted", dueDate: "2026-12-10" },
        { startupId: "c3", status: "open", dueDate: "2026-12-10" },
      ],
      today: "2026-12-03",
    });
    expect(rows.map((r) => r.name)).toEqual(["Asha", "Bala", "Unassigned"]);
    expect(rows[0]).toMatchObject({ leadClients: 2, openRequests: 1, overdueRequests: 1, awaitingReview: 1 });
    expect(rows[1]).toMatchObject({ leadClients: 0, reviewClients: 1 });
    expect(rows[2]).toMatchObject({ leadClients: 1, openRequests: 1 });
  });
});

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-firm-"));
// A throwaway passphrase made fresh on each run, so no fixed credential-like value sits in the repo.
const TEST_PASSPHRASE = `Firm-Test-${crypto.randomUUID()}`;
const json = { "content-type": "application/json" };
const noParams = { params: Promise.resolve({}) };
const slugP = (slug: string) => ({ params: Promise.resolve({ slug }) });
const idP = (id: string) => ({ params: Promise.resolve({ id }) });

async function register(email: string, name: string, organisationName: string) {
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "cf-connecting-ip": `192.0.2.${Math.floor(Math.random() * 200) + 20}` },
      body: JSON.stringify({ email, name, password: TEST_PASSPHRASE, acceptTerms: true, organisationName }),
    }),
  );
  expect(res.status).toBe(201);
  return requester(readCookie(res, "stakethread_session")!);
}

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  await getDb();
}, 60_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Firm workspace isolation", () => {
  it("keeps each firm to its own clients and each client user to their own company", async () => {
    const owner = requester(await signIn());
    const overview = await (await firmGet(owner("http://localhost/api/firm"))).json();
    const kaveri = overview.clients.find((c: { slug: string }) => c.slug === "kaveri-agritech");
    expect(kaveri).toBeTruthy();
    const other = overview.clients.find((c: { slug: string }) => c.slug !== "kaveri-agritech");
    expect(other).toBeTruthy();
    const me = overview.me.userId as string;

    // Firm assigns itself and sends a request.
    const assign = await firmPost(
      owner("http://localhost/api/firm", { method: "POST", headers: json, body: JSON.stringify({ action: "assign", startupIds: [kaveri.id], leadUserId: me }) }),
    );
    expect(assign.status).toBe(200);
    const created = await firmPost(
      owner("http://localhost/api/firm", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ action: "request", startupIds: [kaveri.id, other.id], title: "Bank statements FY 2025-26", dueDate: "2026-12-20" }),
      }),
    );
    expect(created.status).toBe(201);
    const reqs = (await created.json()).created as Array<{ id: string; startupId: string }>;
    const kaveriReq = reqs.find((r) => r.startupId === kaveri.id)!;
    const otherReq = reqs.find((r) => r.startupId === other.id)!;

    // A director on the firm's client shows in the firm's DSC & KYC view.
    const saved = await saveG2Record(kaveri.id, { kind: "director", data: { name: "Meera Rao", din: "01234567", designation: "director", appointedOn: "2024-04-01", dscExpiry: "2026-12-31" } }, me);
    expect(saved && !("error" in saved)).toBe(true);
    const withDirs = await (await firmGet(owner("http://localhost/api/firm"))).json();
    expect(withDirs.directors.some((d: { name: string; startupId: string }) => d.name === "Meera Rao" && d.startupId === kaveri.id)).toBe(true);
    expect(withDirs.directors.every((d: Record<string, unknown>) => !("email" in d))).toBe(true);

    // An outsider firm sees none of it and can change none of it.
    const outsider = await register("partner@outsider-firm.example", "Priya Partner", "Outsider & Co");
    const theirs = await (await firmGet(outsider("http://localhost/api/firm"))).json();
    expect(theirs.clients).toEqual([]);
    expect(theirs.requests).toEqual([]);
    expect(theirs.directors).toEqual([]);
    expect(JSON.stringify(theirs)).not.toMatch(/kaveri|Bank statements|Meera Rao/i);
    for (const body of [
      { action: "assign", startupIds: [kaveri.id], leadUserId: null },
      { action: "request", startupIds: [kaveri.id], title: "Give me everything", dueDate: "2026-12-20" },
      { action: "engagement", startupId: kaveri.id, itemKey: "kyc_directors", done: true },
      { action: "udin", udin: "24123456ABCDEF1234", body: "icai", certType: "Net worth certificate", issuedOn: "2026-12-01", memberName: "X Y", startupId: kaveri.id },
    ]) {
      const res = await firmPost(outsider("http://localhost/api/firm", { method: "POST", headers: json, body: JSON.stringify(body) }));
      expect(res.status, body.action).toBe(404);
    }
    for (const action of ["accept", "cancel", "remind"]) {
      const res = await firmPatch(outsider(`http://localhost/api/firm/${kaveriReq.id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action }) }), idP(kaveriReq.id));
      expect(res.status).toBe(404);
    }
    expect((await reqGet(outsider("http://localhost/api/startups/kaveri-agritech/requests"), slugP("kaveri-agritech"))).status).toBe(404);

    // A founder of Kaveri sees Kaveri's request only, and can answer it but not the other company's.
    const founder = await register("founder@kaveri.example", "Kavya Founder", "Kavya personal");
    const db = await getDb();
    await db.execute(sql`
      INSERT INTO "company_memberships" ("startup_id", "user_id", "role")
      SELECT ${kaveri.id}::uuid, u."id", 'founder' FROM "workspace_users" u WHERE u."email" = 'founder@kaveri.example'`);
    const list = await (await reqGet(founder("http://localhost/api/startups/kaveri-agritech/requests"), slugP("kaveri-agritech"))).json();
    expect(list.requests.map((r: { id: string }) => r.id)).toEqual([kaveriReq.id]);
    expect((await reqGet(founder(`http://localhost/api/startups/${other.slug}/requests`), slugP(other.slug))).status).toBe(404);
    const crossAnswer = await reqPost(
      founder("http://localhost/api/startups/kaveri-agritech/requests", { method: "POST", headers: json, body: JSON.stringify({ id: otherReq.id, note: "here" }) }),
      slugP("kaveri-agritech"),
    );
    expect(crossAnswer.status).toBe(404);
    const answer = await reqPost(
      founder("http://localhost/api/startups/kaveri-agritech/requests", { method: "POST", headers: json, body: JSON.stringify({ id: kaveriReq.id, note: "Uploaded to Drive folder" }) }),
      slugP("kaveri-agritech"),
    );
    expect(answer.status).toBe(200);
    // A file from another company's vault can't be attached.
    const bogusFile = await reqPost(
      founder("http://localhost/api/startups/kaveri-agritech/requests", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ id: kaveriReq.id, fileId: "00000000-0000-4000-8000-000000000000" }),
      }),
      slugP("kaveri-agritech"),
    );
    expect(bogusFile.status).toBe(400);
    // The founder's own organisation view has none of the firm's clients.
    const founderFirm = await (await firmGet(founder("http://localhost/api/firm"))).json();
    expect(founderFirm.clients).toEqual([]);

    // The firm sees the answer and accepts it.
    const after = await (await firmGet(owner("http://localhost/api/firm"))).json();
    expect(after.requests.find((r: { id: string }) => r.id === kaveriReq.id).status).toBe("submitted");
    const accept = await firmPatch(owner(`http://localhost/api/firm/${kaveriReq.id}`, { method: "PATCH", headers: json, body: JSON.stringify({ action: "accept" }) }), idP(kaveriReq.id));
    expect(accept.status).toBe(200);
  }, 120_000);

  it("validates staff and UDINs", async () => {
    const owner = requester(await signIn());
    const overview = await (await firmGet(owner("http://localhost/api/firm"))).json();
    const kaveri = overview.clients[0];
    const notStaff = await firmPost(
      owner("http://localhost/api/firm", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ action: "assign", startupIds: [kaveri.id], leadUserId: "00000000-0000-4000-8000-000000000000" }),
      }),
    );
    expect(notStaff.status).toBe(400);
    const udin = { action: "udin", udin: "24123456ABCDEF1234", body: "icai", certType: "Net worth certificate", issuedOn: "2026-12-01", memberName: "Asha Rao", membershipNo: "123456" };
    expect((await firmPost(owner("http://localhost/api/firm", { method: "POST", headers: json, body: JSON.stringify(udin) }))).status).toBe(201);
    expect((await firmPost(owner("http://localhost/api/firm", { method: "POST", headers: json, body: JSON.stringify(udin) }))).status).toBe(409);
    const bad = await firmPost(owner("http://localhost/api/firm", { method: "POST", headers: json, body: JSON.stringify({ ...udin, udin: "24999999ABCDEF1234" }) }));
    expect(bad.status).toBe(400);
  }, 60_000);
});
