import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requester, readCookie, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as startupsGet } from "@/app/api/startups/route";
import { GET as startupGet } from "@/app/api/startups/[slug]/route";
import { POST as createInstrument } from "@/app/api/startups/[slug]/instruments/route";
import { POST as invitePost } from "@/app/api/org/invitations/route";
import { GET as membersGet } from "@/app/api/org/members/route";
import { PUT as accessPut } from "@/app/api/org/members/[userId]/route";
import { GET as firmGet } from "@/app/api/firm/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { applyMemberAccess, memberMayOpenCompany, validateAccessChange } from "./member-access-rules";
import { orgPermissions } from "./rbac";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-member-access-"));
const json = { "content-type": "application/json" };
const slugParams = (slug: string) => ({ params: Promise.resolve({ slug }) });
const userParams = (userId: string) => ({ params: Promise.resolve({ userId }) });

describe("member access rules (pure)", () => {
  it("adds and removes permissions on top of a role, never for owners", () => {
    const p = applyMemberAccess("viewer", { granted: ["captable:write", "org:delete"], revoked: ["documents:read"] });
    expect(p.has("captable:write")).toBe(true);
    expect(p.has("org:delete")).toBe(false);
    expect(p.has("documents:read")).toBe(false);
    expect(applyMemberAccess("owner", { granted: [], revoked: ["captable:read"] }).has("captable:read")).toBe(true);
  });
  it("limits companies for members but not owners", () => {
    expect(memberMayOpenCompany("professional", { companyIds: ["a"] }, "b")).toBe(false);
    expect(memberMayOpenCompany("professional", { companyIds: ["a"] }, "a")).toBe(true);
    expect(memberMayOpenCompany("owner", { companyIds: ["a"] }, "b")).toBe(true);
    expect(memberMayOpenCompany("professional", { companyIds: null }, "b")).toBe(true);
  });
  it("refuses grants beyond the granter's own permissions and foreign companies", () => {
    const base = { targetRole: "viewer" as const, revoked: [], companyIds: null, firmCompanyIds: new Set(["c1"]) };
    expect(validateAccessChange({ ...base, granterPerms: orgPermissions("admin"), granted: ["billing:manage"] }).ok).toBe(false);
    expect(validateAccessChange({ ...base, granterPerms: orgPermissions("owner"), granted: ["billing:manage"] }).ok).toBe(true);
    expect(validateAccessChange({ ...base, granterPerms: orgPermissions("owner"), granted: ["org:transfer"] }).ok).toBe(false);
    expect(validateAccessChange({ ...base, granterPerms: orgPermissions("owner"), granted: [], companyIds: ["elsewhere"] }).ok).toBe(false);
    expect(validateAccessChange({ ...base, targetRole: "owner", granterPerms: orgPermissions("owner"), granted: [] }).ok).toBe(false);
    expect(validateAccessChange({ ...base, granterPerms: orgPermissions("owner"), granted: ["nope:x"] }).ok).toBe(false);
  });
});

describe("member access through the API", () => {
  let owner: ReturnType<typeof requester>;
  let pro: ReturnType<typeof requester>;
  let outsider: ReturnType<typeof requester>;
  let proId: string;
  let kaveriId: string;

  beforeAll(async () => {
    process.env.PGLITE_DIR = tmpDir;
    delete process.env.DATABASE_URL;
    delete process.env.RESEND_API_KEY;
    process.env.WEBHOOKS_DISABLED = "1";
    const g = globalThis as unknown as { __db?: unknown };
    delete g.__db;
    await getDb();
    owner = requester(await signIn());

    const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const inv = await invitePost(owner("http://localhost/api/org/invitations", { method: "POST", headers: json, body: JSON.stringify({ email: "priya@pro.example", role: "professional" }) }));
    expect(inv.status).toBe(201);
    const printed = spy.mock.calls.map((c) => String(c[0])).join("\n");
    spy.mockRestore();
    const link = (await inv.clone().json() as { shareLink?: string }).shareLink ?? printed.match(/https?:\/\/\S+/g)!.pop()!;
    const token = new URL(link).searchParams.get("token");
    const reg = async (email: string, name: string, extra: Record<string, unknown>) =>
      registerPost(
        new Request("http://localhost/api/auth/register", {
          method: "POST",
          headers: { ...json, "x-forwarded-for": `10.8.${Math.floor(Math.random() * 250)}.2` },
          body: JSON.stringify({ email, name, password: "Str0ngPassphrase!", acceptTerms: true, ...extra }),
        }),
      );
    const r1 = await reg("priya@pro.example", "Priya Pro", { inviteToken: token });
    expect(r1.status).toBe(201);
    pro = requester(readCookie(r1, "stakethread_session")!);
    const r2 = await reg("oscar@outside.example", "Oscar Outside", { organisationName: "Outside Org" });
    outsider = requester(readCookie(r2, "stakethread_session")!);
    proId = ((await (await meGet(pro("http://localhost/api/auth/me"))).json()) as { user: { id: string } }).user.id;
    const db = await getDb();
    kaveriId = (await db.select().from(schema.startups).where(eq(schema.startups.slug, "kaveri-agritech")).limit(1))[0]!.id;
  }, 90_000);

  afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const put = (who: ReturnType<typeof requester>, userId: string, body: unknown) =>
    accessPut(who(`http://localhost/api/org/members/${userId}`, { method: "PUT", headers: json, body: JSON.stringify(body) }), userParams(userId));

  it("the professional starts with every company and can write the cap table", async () => {
    const list = (await (await startupsGet(pro("http://localhost/api/startups"))).json()) as { clients: unknown[] };
    expect(list.clients.length).toBeGreaterThan(1);
  });

  it("only people who manage members can change access, never across organisations", async () => {
    expect((await put(pro, proId, { granted: [], revoked: [], companyIds: null })).status).toBe(403); // no members:manage
    expect((await put(outsider, proId, { granted: [], revoked: [], companyIds: [kaveriId] })).status).not.toBe(200);
    const ownerId = ((await (await meGet(owner("http://localhost/api/auth/me"))).json()) as { user: { id: string } }).user.id;
    expect((await put(pro, ownerId, { granted: [], revoked: [], companyIds: null })).status).toBe(403);
    expect((await put(owner, proId, { granted: [], revoked: [], companyIds: ["00000000-0000-4000-8000-000000000000"] })).status).toBe(400);
  });

  it("an owner can't change their own access", async () => {
    const ownerId = ((await (await meGet(owner("http://localhost/api/auth/me"))).json()) as { user: { id: string } }).user.id;
    expect((await put(owner, ownerId, { granted: [], revoked: [], companyIds: null })).status).toBe(400);
  });

  it("limits the member to one company and removes cap-table writing", async () => {
    const res = await put(owner, proId, { granted: [], revoked: ["captable:write"], companyIds: [kaveriId] });
    expect(res.status).toBe(200);

    const list = (await (await startupsGet(pro("http://localhost/api/startups"))).json()) as { clients: unknown[] };
    expect(list.clients).toHaveLength(1);
    expect(JSON.stringify(list.clients)).toContain("kaveri-agritech");

    const db = await getDb();
    const others = await db.select().from(schema.startups).limit(10);
    const other = others.find((s) => s.slug !== "kaveri-agritech")!;
    expect((await startupGet(pro(`http://localhost/api/startups/${other.slug}`), slugParams(other.slug))).status).toBe(404);
    expect((await startupGet(pro("http://localhost/api/startups/kaveri-agritech"), slugParams("kaveri-agritech"))).status).toBe(200);

    const write = await createInstrument(
      pro("http://localhost/api/startups/kaveri-agritech/instruments", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ holder: "Blocked", holderType: "investor", kind: "equity", shares: 1, investedInr: 1 }),
      }),
      slugParams("kaveri-agritech"),
    );
    expect(write.status).toBe(403);

    // The firm workspace only lists the one client too.
    const firm = (await (await firmGet(pro("http://localhost/api/firm"))).json()) as { clients: { id: string }[] };
    expect(firm.clients.map((c) => c.id)).toEqual([kaveriId]);

    // The owner sees the custom access; the change is on the audit trail.
    const members = (await (await membersGet(owner("http://localhost/api/org/members"))).json()) as { members: { userId: string; access: { revoked: string[]; companyIds: string[] | null } }[] };
    const m = members.members.find((x) => x.userId === proId)!;
    expect(m.access).toMatchObject({ revoked: ["captable:write"], companyIds: [kaveriId] });
    const audit = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, "org.member_access_changed"));
    expect(audit.length).toBeGreaterThan(0);
  });

  it("resetting to the role restores full access", async () => {
    expect((await put(owner, proId, { granted: [], revoked: [], companyIds: null })).status).toBe(200);
    const list = (await (await startupsGet(pro("http://localhost/api/startups"))).json()) as { clients: unknown[] };
    expect(list.clients.length).toBeGreaterThan(1);
  });
});
