import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { makePerson } from "@/test/people";
import { requester, readCookie, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { POST as passwordPost } from "@/app/api/auth/password/route";
import { POST as resetPost } from "@/app/api/auth/password/reset/route";
import { POST as invitePost } from "@/app/api/org/invitations/route";
import { PATCH as rolePatch, PUT as accessPut } from "@/app/api/org/members/[userId]/route";
import { GET as startupsGet, POST as startupsPost } from "@/app/api/startups/route";
import { POST as companyPost } from "@/app/api/onboarding/company/route";
import { POST as samplePost } from "@/app/api/onboarding/sample/route";
import { GET as investorGet } from "@/app/api/investor/route";
import { GET as investorOneGet } from "@/app/api/investor/[slug]/route";
import { GET as investorTableGet } from "@/app/api/investor/[slug]/captable/route";
import { POST as mcpPost } from "@/app/mcp/route";
import ExtensionsPage from "@/app/filings/extensions/page";
import InvestorHomePage from "@/app/investor/page";
import InvestorCompanyPage from "@/app/investor/[slug]/page";
import MyEquityPage from "@/app/me/page";
import OnboardingPage from "@/app/onboarding/page";
import PartnerDashboardPage from "@/app/partners/dashboard/page";
import PracticePage from "@/app/practice/page";
import PracticeTodayPage from "@/app/practice/today/page";
import RequestsPage from "@/app/requests/page";
import RolesPage from "@/app/settings/roles/page";
import SecuritySettingsPage from "@/app/settings/security/page";
import TeamPage from "@/app/settings/team/page";
import { GET as searchGet } from "@/app/api/search/route";
import { GET as auditGet } from "@/app/api/audit/route";
import { POST as auditVerify } from "@/app/api/audit/verify/route";
import { GET as statusGet } from "@/app/api/compliance/status/route";
import { GET as reportGet } from "@/app/api/compliance/report/route";
import { GET as streamGet } from "@/app/api/stream/route";
import { POST as clientPost } from "@/app/api/onboarding/client/route";
import { GET as kitGet, POST as kitPost } from "@/app/api/onboarding/kit/route";
import { GET as companiesGet, POST as companiesPost } from "@/app/api/ops/companies/route";
import { GET as hrGet } from "@/app/api/ops/hr/route";
import { POST as payrollPost } from "@/app/api/ops/hr/run-payroll/route";
import { GET as contractorsGet } from "@/app/api/ops/contractors/route";
import { GET as financeGet } from "@/app/api/ops/finance/route";
import { GET as letterheadGet, POST as letterheadPost } from "@/app/api/ops/letterhead/route";
import { GET as boardroomGet } from "@/app/api/ops/boardroom/route";
import { GET as calendarGet } from "@/app/api/ops/calendar/route";
import { POST as automationPost } from "@/app/api/ops/automations/run/route";
import { GET as boardGet, POST as boardPost } from "@/app/api/board/route";
import { GET as meetingGet } from "@/app/api/board/[id]/route";
import { GET as firmGet, POST as firmPost } from "@/app/api/firm/route";
import { PATCH as firmPatch } from "@/app/api/firm/[id]/route";
import { GET as portalGet, POST as portalPost } from "@/app/api/firm/portal/route";
import { GET as portalOneGet, POST as portalOnePost } from "@/app/api/firm/portal/[id]/route";
import { GET as portalDownload } from "@/app/api/client-portal/download/route";
import { GET as v1 } from "@/app/api/v1/[...path]/route";
import { POST as securityPost } from "@/app/api/security/[...path]/route";
import { PATCH as draftPatch } from "@/app/api/drafts/[id]/route";
import { POST as linksPost } from "@/app/api/startups/[slug]/links/route";
import { GET as shareGet } from "@/app/api/share/[token]/route";
import { POST as roomPost } from "@/app/api/share/[token]/room/route";
import { createPortalClient } from "@/lib/client-portal/store";
import { signDownload } from "@/lib/client-portal/files";
import { addUdin, createRequests } from "@/lib/firm/store";
import { collectDeadlines, notifyCompanyMembers } from "@/lib/notifications/sweep";
import { listNotifications } from "@/lib/notifications/store";
import { notifyClientUsers } from "@/lib/firm/notify";
import { publishGovernanceEvent } from "@/lib/realtime/bus";
import { saveOrgPolicy } from "@/lib/security/org-policy";
import { createApiKey, findActiveToken, rotateCalendarFeed } from "@/lib/security/tokens";
import { getLinkByToken } from "@/lib/queries";
import { issueAuthToken } from "./tokens";
import { saveMemberAccess } from "./member-access";
import { ensureOpsTenancy } from "./ops-guard";
import { companyLinksForFirm } from "@/lib/ops/company-link";
import type { Permission } from "./rbac";

// Pages read the visitor from next/headers; tests sign one in by setting this cookie header.
const visitor = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const hit = visitor.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
      return hit ? { name, value: decodeURIComponent(hit.slice(name.length + 1)) } : undefined;
    },
  }),
  headers: async () => new Headers(),
}));
// The wizard loads next/font, which only exists inside a Next build; these tests stop at the page's own check.
vi.mock("@/components/onboarding/setup-wizard", () => ({ SetupWizard: () => null }));

/**
 * Member rules (role, removed permissions, chosen companies, organisation sign-in rules) hold on every way in:
 * operations, the firm workspace, client portals, API keys, feeds, share links and live updates.
 */

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-member-rules-"));
const json = { "content-type": "application/json" };
const base = "http://localhost/api";
type Who = ReturnType<typeof requester>;
type Person = { req: Who; id: string; email: string };

const at = <T extends Record<string, string | string[]>>(params: T) => ({ params: Promise.resolve(params) });
const send = (who: Who, url: string, body: unknown, method = "POST") =>
  who(`${base}${url}`, { method, headers: { ...json, origin: "http://localhost" }, body: JSON.stringify(body) });

let owner: Person;
let firmId: string;
let pro: Person;
let admin: Person;
let alpha: { id: string; slug: string; name: string; ops: string };
let beta: { id: string; slug: string; name: string; ops: string };

async function register(email: string, name: string, extra: Record<string, unknown>): Promise<Person> {
  const res = await registerPost(
    new Request(`${base}/auth/register`, {
      method: "POST",
      headers: { ...json, "x-forwarded-for": `10.7.${crypto.randomInt(250)}.${crypto.randomInt(250)}` },
      body: JSON.stringify({ email, name, password: "Str0ngPassphrase!", acceptTerms: true, ...extra }),
    }),
  );
  expect(res.status).toBe(201);
  const req = requester(readCookie(res, "stakethread_session")!);
  const me = (await (await meGet(req(`${base}/auth/me`))).json()) as { user: { id: string } };
  return { req, id: me.user.id, email };
}

async function invite(from: Person, body: Record<string, unknown>) {
  const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    const res = await invitePost(send(from.req, "/org/invitations", body));
    const j = (await res.json()) as { shareLink?: string };
    return { status: res.status, token: j.shareLink ? new URL(j.shareLink).searchParams.get("token")! : null };
  } finally {
    spy.mockRestore();
  }
}

async function verify(p: Person) {
  const db = await getDb();
  await db.update(schema.workspaceUsers).set({ emailVerifiedAt: new Date() }).where(eq(schema.workspaceUsers.id, p.id));
}

async function join(email: string, name: string, role: string, startupId?: string): Promise<Person> {
  const inv = await invite(owner, { email, role, ...(startupId ? { startupId } : {}) });
  expect(inv.status).toBe(201);
  const p = await register(email, name, { inviteToken: inv.token });
  await verify(p);
  return p;
}

const setAccess = (p: Person, a: { granted?: Permission[]; revoked?: Permission[]; companyIds?: string[] | null }) =>
  saveMemberAccess({ firmId, userId: p.id, granted: a.granted ?? [], revoked: a.revoked ?? [], companyIds: a.companyIds ?? null, updatedBy: "test" });

async function addClient(name: string) {
  const res = await clientPost(send(owner.req, "/onboarding/client", { name }));
  expect(res.status).toBe(201);
  const c = ((await res.json()) as { client: { slug: string; opsCompanyId: string } }).client;
  const db = await getDb();
  const [s] = await db.select().from(schema.startups).where(eq(schema.startups.slug, c.slug)).limit(1);
  return { id: s!.id, slug: c.slug, name, ops: c.opsCompanyId };
}

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  process.env.WEBHOOKS_DISABLED = "1";
  delete (globalThis as unknown as { __db?: unknown }).__db;
  const db = await getDb();
  const req = requester(await signIn());
  const me = (await (await meGet(req(`${base}/auth/me`))).json()) as { user: { id: string; email: string } };
  owner = { req, id: me.user.id, email: me.user.email };
  const [m] = await db.select().from(schema.orgMemberships).where(and(eq(schema.orgMemberships.userId, owner.id), eq(schema.orgMemberships.role, "owner"))).limit(1);
  firmId = m!.firmId;
  await ensureOpsTenancy();
  alpha = await addClient("Alpha Foods Private Limited");
  beta = await addClient("Beta Mills Private Limited");
  pro = await join("pro@rules.example", "Priya Pro", "professional");
  admin = await join("admin@rules.example", "Arun Admin", "admin");
}, 120_000);

beforeEach(async () => {
  await setAccess(pro, {});
  await setAccess(admin, {});
  await saveOrgPolicy(firmId, { requireMfa: false, ipAllowlist: [] }, "test");
});

afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe("invitations and email proof", () => {
  it("joining with a link the inviter was shown leaves the address unproven", async () => {
    const inv = await invite(owner, { email: "someone@else.example", role: "viewer" });
    const p = await register("someone@else.example", "Some One", { inviteToken: inv.token });
    const db = await getDb();
    const [u] = await db.select().from(schema.workspaceUsers).where(eq(schema.workspaceUsers.id, p.id)).limit(1);
    expect(u!.activeFirmId).toBe(firmId);
    expect(u!.emailVerifiedAt).toBeNull();
  });

  it("a member limited to some companies can't add people who see every company", async () => {
    await setAccess(admin, { companyIds: [alpha.id] });
    expect((await invite(admin, { email: "wide@rules.example", role: "viewer" })).status).toBe(403);
    expect((await invite(admin, { email: "narrow@rules.example", role: "founder", startupId: alpha.id })).status).toBe(201);
    expect((await invite(admin, { email: "narrow2@rules.example", role: "founder", startupId: beta.id })).status).toBe(404);
  });

  it("nobody can invite or promote someone into permissions taken away from themselves", async () => {
    await setAccess(admin, { revoked: ["hr:read", "hr:write"] });
    expect((await invite(admin, { email: "hr@rules.example", role: "hr" })).status).toBe(403);
    expect((await invite(admin, { email: "legal@rules.example", role: "legal" })).status).toBe(201);
    expect((await invite(admin, { email: "co@rules.example", role: "company_admin", startupId: alpha.id })).status).toBe(403);
    const patch = (role: string) => rolePatch(send(admin.req, `/org/members/${pro.id}`, { role }, "PATCH"), at({ userId: pro.id }));
    expect((await patch("hr")).status).toBe(403);
  });

  it("a limited admin can't change the role of someone who sees more companies", async () => {
    await setAccess(admin, { companyIds: [alpha.id] });
    const res = await rolePatch(send(admin.req, `/org/members/${pro.id}`, { role: "viewer" }, "PATCH"), at({ userId: pro.id }));
    expect(res.status).toBe(403);
  });
});

describe("operations follow the chosen companies", () => {
  const reads = [
    ["payroll", hrGet, "/ops/hr"],
    ["contractors", contractorsGet, "/ops/contractors"],
    ["finance", financeGet, "/ops/finance"],
    ["letterhead", letterheadGet, "/ops/letterhead"],
    ["boardroom", boardroomGet, "/ops/boardroom"],
    ["board", boardGet, "/board"],
    ["calendar", calendarGet, "/ops/calendar"],
  ] as const;

  it.each(reads)("%s opens for a chosen company and is not found for another", async (_n, route, url) => {
    await setAccess(pro, { companyIds: [alpha.id] });
    expect((await route(pro.req(`${base}${url}?company=${alpha.ops}`))).status).toBe(200);
    expect((await route(pro.req(`${base}${url}?company=${beta.ops}`))).status).toBe(404);
  });

  it("writes and single records follow the limit too", async () => {
    const made = await boardPost(send(owner.req, "/board", { type: "meeting", companyId: beta.ops, title: "Beta board", kind: "board", date: "2027-02-01" }));
    expect(made.status).toBe(201);
    const { id } = (await made.json()) as { id: string };
    expect((await meetingGet(pro.req(`${base}/board/${id}`), at({ id }))).status).toBe(200);
    await setAccess(pro, { companyIds: [alpha.id] });
    expect((await meetingGet(pro.req(`${base}/board/${id}`), at({ id }))).status).toBe(404);
    expect((await payrollPost(send(pro.req, "/ops/hr/run-payroll", { companyId: beta.ops }))).status).toBe(404);
  });

  it("with no company named, picks one the member was given, and lists only those", async () => {
    await setAccess(pro, { companyIds: [beta.id] });
    const lh = (await (await letterheadGet(pro.req(`${base}/ops/letterhead`))).json()) as { letterhead: { id: string }; companies: { id: string }[] };
    expect(lh.letterhead.id).toBe(beta.ops);
    expect(lh.companies.map((c) => c.id)).toEqual([beta.ops]);
    const list = (await (await companiesGet(pro.req(`${base}/ops/companies`))).json()) as { companies: { id: string }[] };
    expect(list.companies.map((c) => c.id)).toEqual([beta.ops]);
  });

  it("a member with no companies gets none, and isn't given a new one", async () => {
    await setAccess(pro, { companyIds: [] });
    expect((await letterheadGet(pro.req(`${base}/ops/letterhead`))).status).toBe(404);
    expect((await companiesPost(send(pro.req, "/ops/companies", { companyName: "Gamma Limited", domain: "gamma.example" }))).status).toBe(403);
  });

  it("company roles open that company's operations and no other", async () => {
    const founder = await join("founder@rules.example", "Farah Founder", "founder", alpha.id);
    expect((await boardGet(founder.req(`${base}/board?company=${alpha.ops}`))).status).toBe(200);
    expect((await boardGet(founder.req(`${base}/board?company=${beta.ops}`))).status).toBe(404);
    const lh = (await (await letterheadGet(founder.req(`${base}/ops/letterhead`))).json()) as { letterhead: { id: string }; companies: { id: string }[] };
    expect(lh.letterhead.id).toBe(alpha.ops);
    expect(lh.companies.map((c) => c.id)).toEqual([alpha.ops]);
    const employee = await join("employee@rules.example", "Esha Employee", "employee", alpha.id);
    expect((await letterheadGet(employee.req(`${base}/ops/letterhead?company=${alpha.ops}`))).status).toBe(404);
  });

  it("only someone with every company can change the legal name that ties a company together", async () => {
    await setAccess(pro, { companyIds: [alpha.id] });
    const rename = (companyName: string) => letterheadPost(send(pro.req, "/ops/letterhead", { id: alpha.ops, companyName }));
    expect((await rename("Something Else Limited")).status).toBe(403);
    expect((await rename(alpha.name)).status).toBe(200);
  });

  it("a profile matched to a cap table follows that company, whatever either is called now", async () => {
    const db = await getDb();
    const rename = (name: string) => db.update(schema.startups).set({ name }).where(eq(schema.startups.id, beta.id));
    await companyLinksForFirm(firmId);
    await rename("Beta Mills and Sons Private Limited");
    try {
      const read = async () => (await letterheadGet(pro.req(`${base}/ops/letterhead?company=${beta.ops}`))).status;
      await setAccess(pro, { companyIds: [alpha.id] });
      expect(await read()).toBe(404);
      await setAccess(pro, { companyIds: [beta.id] });
      expect(await read()).toBe(200);
      const list = (await (await companiesGet(pro.req(`${base}/ops/companies`))).json()) as { companies: { id: string }[] };
      expect(list.companies.map((c) => c.id)).toEqual([beta.ops]);
      const founder = await join("beta-founder@rules.example", "Bina Founder", "founder", beta.id);
      expect((await boardGet(founder.req(`${base}/board?company=${beta.ops}`))).status).toBe(200);
      expect((await boardGet(founder.req(`${base}/board?company=${alpha.ops}`))).status).toBe(404);
    } finally {
      await rename(beta.name);
    }
  });

  it("onboarding can't rewrite a company outside the limit", async () => {
    await setAccess(pro, { companyIds: [alpha.id] });
    const res = await clientPost(send(pro.req, "/onboarding/client", { name: beta.name, address: "Pune" }));
    expect(res.status).toBe(404);
    expect((await clientPost(send(pro.req, "/onboarding/client", { name: alpha.name }))).status).toBe(200);
  });
});

describe("an area taken away stays closed", () => {
  it.each(["professional", "admin"] as const)("removing HR from a %s closes payroll and nothing else", async (role) => {
    const p = role === "admin" ? admin : pro;
    const res = await accessPut(send(owner.req, `/org/members/${p.id}`, { granted: [], revoked: ["hr:read", "hr:write"], companyIds: null }, "PUT"), at({ userId: p.id }));
    expect(((await res.json()) as { access: { revoked: string[] } }).access.revoked).toEqual(["hr:read", "hr:write"]);
    expect((await hrGet(p.req(`${base}/ops/hr?company=${alpha.ops}`))).status).not.toBe(200);
    expect((await payrollPost(send(p.req, "/ops/hr/run-payroll", { companyId: alpha.ops }))).status).not.toBe(200);
    expect((await contractorsGet(p.req(`${base}/ops/contractors?company=${alpha.ops}`))).status).toBe(200);
    expect((await boardGet(p.req(`${base}/board?company=${alpha.ops}`))).status).toBe(200);
  });

  it("workflows and the company kit need the areas they touch", async () => {
    await setAccess(pro, { revoked: ["hr:read", "hr:write"] });
    const run = await automationPost(send(pro.req, "/ops/automations/run", { workflow: "month_end_close", companyId: alpha.ops }));
    expect(run.status).toBe(403);
    const docs = [{ templateId: "hr-offer", title: "Offer letter", category: "hr", text: "A long enough offer letter body for the vault." }];
    expect((await kitPost(send(owner.req, "/onboarding/kit", { companyId: alpha.ops, docs }))).status).toBe(201);
    expect((await kitPost(send(pro.req, "/onboarding/kit", { companyId: alpha.ops, docs }))).status).toBe(403);
    expect(JSON.stringify(await (await kitGet(pro.req(`${base}/onboarding/kit?company=${alpha.ops}`))).json())).not.toContain("Offer letter");
  });
});

describe("the firm workspace and client portals follow the chosen companies", () => {
  it("hides and protects other clients' certificates and requests", async () => {
    const udin = async (startupId: string | null, n: string) => {
      const r = await addUdin(firmId, { startupId, udin: n, body: "icai", certType: "Net worth", issuedOn: "2026-12-01", memberName: "CA", membershipNo: "123456", description: "" }, "test");
      return (r as { id: string }).id;
    };
    const mine = await udin(alpha.id, "26123456AAAAAA1111");
    const other = await udin(beta.id, "26123456BBBBBB2222");
    const loose = await udin(null, "26123456CCCCCC3333");
    const [request] = await createRequests(firmId, [beta.id], { title: "Bank statement", details: "", dueDate: "2027-01-10" }, { actor: "test", userId: owner.id });
    await setAccess(pro, { companyIds: [alpha.id] });
    const firm = (await (await firmGet(pro.req(`${base}/firm`))).json()) as { udins: { id: string }[] };
    expect(firm.udins.map((u) => u.id)).toEqual([mine]);
    const patch = (id: string, action: string) => firmPatch(send(pro.req, `/firm/${id}`, { action }, "PATCH"), at({ id }));
    expect((await patch(other, "revoke")).status).toBe(404);
    expect((await patch(loose, "revoke")).status).toBe(404);
    expect((await patch(request!.id, "cancel")).status).toBe(404);
    expect((await patch(mine, "revoke")).status).toBe(200);
    expect((await firmPost(send(pro.req, "/firm", { action: "engagement", startupId: beta.id, itemKey: "kyc", done: true }))).status).not.toBe(200);
  });

  it("client portals outside the limit can't be listed, opened, changed or added", async () => {
    const make = (name: string, startupId: string | null) => createPortalClient({ firmId, name, kind: "company", startupId, createdBy: "test" });
    const a = await make("Alpha portal", alpha.id);
    const b = await make("Beta portal", beta.id);
    const c = await make("Walk-in client", null);
    await setAccess(pro, { companyIds: [alpha.id] });
    const list = (await (await portalGet(pro.req(`${base}/firm/portal`))).json()) as { clients: { id: string }[]; companies: { id: string }[] };
    expect(list.clients.map((x) => x.id)).toEqual([a.id]);
    expect(list.companies.map((x) => x.id)).toEqual([alpha.id]);
    expect((await portalOneGet(pro.req(`${base}/firm/portal/${a.id}`), at({ id: a.id }))).status).toBe(200);
    for (const x of [b, c]) {
      expect((await portalOneGet(pro.req(`${base}/firm/portal/${x.id}`), at({ id: x.id }))).status).toBe(404);
      const add = await portalOnePost(send(pro.req, `/firm/portal/${x.id}`, { action: "add_contact", kind: "email", value: "me@rules.example" }), at({ id: x.id }));
      expect(add.status).toBe(404);
    }
    const create = (startupId?: string) => portalPost(send(pro.req, "/firm/portal", { action: "create_client", name: "New portal", kind: "company", startupId }));
    expect((await create(beta.id)).status).toBe(404);
    expect((await create()).status).toBe(403);
    // A download link made before the limit was set stops working too.
    const t = signDownload({ f: crypto.randomUUID(), c: b.id, s: `staff:${pro.id}` });
    expect((await portalDownload(pro.req(`${base}/client-portal/download?t=${encodeURIComponent(t)}`))).status).toBe(403);
  });
});

describe("API keys carry the maker's rights, checked on each call", () => {
  const call = (token: string, ...p: string[]) => v1(new Request(`${base}/v1/${p.join("/")}`, { headers: { authorization: `Bearer ${token}` } }), at({ path: p }));

  it("follows the maker's companies and permissions as they change", async () => {
    const { token } = await createApiKey({ firmId, userId: admin.id, name: "k", scopes: ["companies:read", "captable:read", "compliance:read"] });
    expect((await call(token, "companies", beta.slug)).status).toBe(200);
    await setAccess(admin, { companyIds: [alpha.id] });
    const list = (await (await call(token, "companies")).json()) as { data: { slug: string }[] };
    expect(list.data.map((c) => c.slug)).toEqual([alpha.slug]);
    expect((await call(token, "companies", beta.slug)).status).toBe(404);
    expect((await call(token, "companies", beta.slug, "cap-table")).status).toBe(404);
    expect((await call(token, "companies", beta.slug, "ledger")).status).toBe(404);
    const due = (await (await call(token, "deadlines")).json()) as { data: { company: string }[] };
    expect(new Set(due.data.map((d) => d.company))).toEqual(new Set([alpha.name]));
    await setAccess(admin, { revoked: ["captable:read", "compliance:read"] });
    expect((await call(token, "companies", alpha.slug)).status).toBe(200);
    expect((await call(token, "companies", alpha.slug, "cap-table")).status).toBe(403);
    expect((await call(token, "deadlines")).status).toBe(403);
  });

  it("an organisation's two-step rule covers keys", async () => {
    const { token } = await createApiKey({ firmId, userId: admin.id, name: "mfa", scopes: ["companies:read"] });
    expect((await call(token, "companies")).status).toBe(200);
    await saveOrgPolicy(firmId, { requireMfa: true, ipAllowlist: [] }, "test");
    expect((await call(token, "companies")).status).toBe(403);
  });

  it("an account with an unproven email can't make a key, and a key it holds doesn't work", async () => {
    const p = await register("unproven@rules.example", "Una Proven", { organisationName: "Una Advisors" });
    const make = () => securityPost(send(p.req, "/security/api-keys", { name: "mine", scopes: ["companies:read"] }), at({ path: ["api-keys"] }));
    const refused = await make();
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { code: string }).code).toBe("email_unverified");
    const db = await getDb();
    const [m] = await db.select().from(schema.orgMemberships).where(eq(schema.orgMemberships.userId, p.id)).limit(1);
    const { token } = await createApiKey({ firmId: m!.firmId, userId: p.id, name: "old", scopes: ["companies:read"] });
    expect((await call(token, "companies")).status).toBe(401);
    await verify(p);
    expect((await make()).status).toBe(201);
    expect((await call(token, "companies")).status).toBe(200);
  });

  it("a password reset ends keys and the calendar link", async () => {
    const p = await register("reset@rules.example", "Rhea Set", { organisationName: "Rhea Advisors" });
    await verify(p);
    const db = await getDb();
    const [m] = await db.select().from(schema.orgMemberships).where(eq(schema.orgMemberships.userId, p.id)).limit(1);
    const key = await createApiKey({ firmId: m!.firmId, userId: p.id, name: "k", scopes: ["companies:read"] });
    const feed = await rotateCalendarFeed(p.id);
    const token = await issueAuthToken(p.id, "password_reset");
    const res = await resetPost(new Request(`${base}/auth/password/reset`, { method: "POST", headers: json, body: JSON.stringify({ token, password: "Str0ngPassphrase!" }) }));
    expect(res.status).toBe(200);
    expect(await findActiveToken("api", key.token)).toBeNull();
    expect(await findActiveToken("cal", feed.token)).toBeNull();
  });
});

describe("organisation sign-in rules", () => {
  it("two-step sign-in is needed on every read of the organisation's data", async () => {
    await saveOrgPolicy(firmId, { requireMfa: true, ipAllowlist: [] }, "test");
    const calls: [string, () => Promise<Response>][] = [
      ["startups", () => startupsGet(pro.req(`${base}/startups`))],
      ["search", () => searchGet(pro.req(`${base}/search?q=alpha`))],
      ["audit", () => auditGet(pro.req(`${base}/audit`))],
      ["audit csv", () => auditGet(pro.req(`${base}/audit?export=csv`))],
      ["audit json", () => auditGet(pro.req(`${base}/audit?export=json`))],
      ["audit verify", () => auditVerify(send(pro.req, "/audit/verify", {}))],
      ["compliance status", () => statusGet(pro.req(`${base}/compliance/status`))],
      ["compliance report", () => reportGet(pro.req(`${base}/compliance/report`))],
      ["stream", () => streamGet(pro.req(`${base}/stream`))],
    ];
    for (const [name, run] of calls) {
      const res = await run();
      expect([name, res.status]).toEqual([name, 403]);
      expect(((await res.json()) as { code: string }).code).toBe("org_requires_mfa");
    }
  });

  it("another organisation's rule hides only that organisation", async () => {
    const p = await register("two@rules.example", "Tara Two", { organisationName: "Tara Advisors" });
    const db = await getDb();
    await db.insert(schema.orgMemberships).values({ firmId, userId: p.id, role: "viewer", invitedBy: owner.id });
    const names = async () => JSON.stringify(await (await searchGet(p.req(`${base}/search?q=alpha foods`))).json());
    expect(await names()).toContain("Alpha Foods");
    await saveOrgPolicy(firmId, { requireMfa: true, ipAllowlist: [] }, "test");
    expect((await startupsGet(p.req(`${base}/startups`))).status).toBe(200);
    expect(await names()).not.toContain("Alpha Foods");
  });
});

describe("reviewed drafts", () => {
  it("only a reviewer can change a draft after it was marked reviewed", async () => {
    const founder = await join("drafter@rules.example", "Dev Drafter", "founder", alpha.id);
    const db = await getDb();
    const [d] = await db
      .insert(schema.drafts)
      .values({ startupId: alpha.id, type: "board_resolution", title: "Allotment", inputs: {}, body: "Original body", status: "draft", generator: "test" } as typeof schema.drafts.$inferInsert)
      .returning();
    const patch = (who: Person, body: unknown) => draftPatch(send(who.req, `/drafts/${d!.id}`, body, "PATCH"), at({ id: d!.id }));
    expect((await patch(founder, { body: "Founder edit before the review" })).status).toBe(200);
    expect((await patch(pro, { status: "reviewed_by_human", reviewer: "CS Priya" })).status).toBe(200);
    for (const change of [{ body: "Rewritten after the review" }, { title: "Renamed" }, { reviewer: "Someone Else" }]) {
      expect((await patch(founder, change)).status).toBe(409);
    }
    const [after] = await db.select().from(schema.drafts).where(eq(schema.drafts.id, d!.id)).limit(1);
    expect(after).toMatchObject({ title: "Allotment", status: "reviewed_by_human", reviewer: "CS Priya" });
    expect(after!.body).toContain("Founder edit before the review");
    // Taking the draft back to work on it clears the review.
    const reopened = await patch(founder, { status: "draft", body: "Second version, for a new review" });
    expect(reopened.status).toBe(200);
    const [open] = await db.select().from(schema.drafts).where(eq(schema.drafts.id, d!.id)).limit(1);
    expect(open).toMatchObject({ status: "draft", reviewer: null, reviewedAt: null });
  });
});

describe("share links and live updates", () => {
  it("a link to one document carries that document only", async () => {
    const db = await getDb();
    const [doc] = await db
      .insert(schema.documents)
      .values({ startupId: alpha.id, name: "Pitch deck", category: "Deck", description: "", sizeLabel: "1 MB" } as typeof schema.documents.$inferInsert)
      .returning();
    await db.insert(schema.documents).values({ startupId: alpha.id, name: "Secret SHA", category: "Legal", description: "", sizeLabel: "1 MB" } as typeof schema.documents.$inferInsert);
    await db.insert(schema.instruments).values({ startupId: alpha.id, holder: "Holder Hema", holderType: "founder", kind: "equity", series: "Equity", shares: 10, investedInr: 10 } as typeof schema.instruments.$inferInsert);
    const link = async (documentId: string | null) => {
      const token = crypto.randomBytes(24).toString("base64url");
      await db.insert(schema.shareLinks).values({ startupId: alpha.id, documentId, token, recipientLabel: "Angel", role: "investor", watermark: "Angel", expiresAt: new Date(Date.now() + 86_400_000) });
      return token;
    };
    const one = await link(doc!.id);
    const single = (await getLinkByToken(one))!;
    expect(single.instruments).toEqual([]);
    expect(single.documents.map((d) => d.name)).toEqual(["Pitch deck"]);
    const body = JSON.stringify(await (await shareGet(new Request(`${base}/share/${one}`), at({ token: one }))).json());
    expect(body).toContain("Pitch deck");
    expect(body).not.toContain("Secret SHA");
    const ask = await roomPost(new Request(`${base}/share/${one}/room`, { method: "POST", headers: json, body: JSON.stringify({ type: "ask", question: "What is this?", fileId: crypto.randomUUID() }) }), at({ token: one }));
    expect(ask.status).toBe(403);
    const room = (await getLinkByToken(await link(null)))!;
    expect(room.instruments.map((i) => i.holder)).toContain("Holder Hema");
  });

  describe("a link to one document takes only the company's own document", () => {
    const addDocument = async (startupId: string, name: string) => {
      const db = await getDb();
      const [d] = await db
        .insert(schema.documents)
        .values({ startupId, name, category: "Legal", description: "", sizeLabel: "1 MB" } as typeof schema.documents.$inferInsert)
        .returning();
      return d!.id;
    };

    it("when it is made", async () => {
      const db = await getDb();
      const make = (documentId: string) =>
        linksPost(send(owner.req, `/startups/${alpha.slug}/links`, { recipientLabel: "Angel One", role: "investor", expiresInDays: 7, documentId }), at({ slug: alpha.slug }));
      const count = async () => (await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.startupId, alpha.id))).length;
      const own = await addDocument(alpha.id, "Alpha pitch");
      const before = await count();
      expect((await make(await addDocument(beta.id, "Beta minutes"))).status).toBe(404);
      const deleted = await addDocument(alpha.id, "Old pitch");
      await db.delete(schema.documents).where(eq(schema.documents.id, deleted));
      expect((await make(deleted)).status).toBe(404);
      expect(await count()).toBe(before);
      expect((await make(own)).status).toBe(201);
    });

    it("when an earlier link is opened", async () => {
      const db = await getDb();
      const token = crypto.randomBytes(24).toString("base64url");
      const documentId = await addDocument(beta.id, "Beta register");
      await db.insert(schema.shareLinks).values({ startupId: alpha.id, documentId, token, recipientLabel: "Angel", role: "investor", watermark: "Angel", expiresAt: new Date(Date.now() + 86_400_000) });
      const onPage = (await getLinkByToken(token))!;
      expect(onPage.document).toBeNull();
      expect(onPage.documents).toEqual([]);
      expect(onPage.instruments).toEqual([]);
      const api = await shareGet(new Request(`${base}/share/${token}`), at({ token }));
      expect(await api.text()).not.toContain("Beta register");
    });
  });

  it("live updates reach only people who may see that kind of record", async () => {
    const holder = await join("holder@rules.example", "Hari Holder", "employee", alpha.id);
    const listen = async (p: Person) => {
      const ac = new AbortController();
      const res = await streamGet(p.req(`${base}/stream`, { signal: ac.signal }));
      const reader = res.body!.getReader();
      publishGovernanceEvent({ type: "instrument.created", startupSlug: alpha.slug, summary: "Added 500 shares for Zoya Holder", actor: "test" });
      publishGovernanceEvent({ type: "startup.created", startupSlug: alpha.slug, summary: "End marker", actor: "test" });
      let text = "";
      while (!text.includes("End marker")) text += new TextDecoder().decode((await reader.read()).value);
      ac.abort();
      return text;
    };
    expect(await listen(owner)).toContain("Zoya Holder");
    expect(await listen(holder)).not.toContain("Zoya Holder");
  });
});

describe("calendar links and reminders", () => {
  const feedNames = async (p: Person) => {
    const { token } = await rotateCalendarFeed(p.id);
    const res = await v1(new Request(`${base}/v1/calendar/${token}.ics`), at({ path: ["calendar", `${token}.ics`] }));
    return (await res.text()).replace(/\r\n /g, "");
  };

  it("follow the chosen companies and a removed compliance permission", async () => {
    expect(await feedNames(pro)).toContain("Beta Mills");
    await setAccess(pro, { companyIds: [alpha.id] });
    const ics = await feedNames(pro);
    expect(ics).toContain("Alpha Foods");
    expect(ics).not.toContain("Beta Mills");
    const names = new Set((await collectDeadlines(pro.id)).map((d) => d.company));
    expect(names.has(alpha.name)).toBe(true);
    expect(names.has(beta.name)).toBe(false);
    await setAccess(pro, { revoked: ["compliance:read"] });
    expect(await feedNames(pro)).not.toContain("Alpha Foods");
    expect((await collectDeadlines(pro.id)).filter((d) => d.id.startsWith("ops:"))).toEqual([]);
  });

  it("leave out a company whose two-step rule the person doesn't meet", async () => {
    const tell = (key: string) => notifyCompanyMembers({ startupId: alpha.id, exceptUserId: owner.id, perm: "company:read", notification: { kind: "filing", dedupeKey: key, title: key, body: "", url: "/", severity: "info" } });
    const told = async (p: Person, key: string) => (await listNotifications(p.id)).items.some((n) => n.title === key);
    // Another person at the company, so the ones its CA or CS writes to are counted too.
    await makePerson({ name: "Meera Client", company: { startupId: alpha.id, role: "founder" } });
    const ask = (key: string) => notifyClientUsers(alpha.id, { kind: "document_request", dedupeKey: key, title: key, body: "", url: "/", severity: "info" });
    const asked = await ask("ask before");
    expect(asked).toBeGreaterThan(0);
    expect(await collectDeadlines(pro.id)).not.toEqual([]);
    await tell("before the rule");
    expect(await told(pro, "before the rule")).toBe(true);
    await saveOrgPolicy(firmId, { requireMfa: true, ipAllowlist: [] }, "test");
    expect(await collectDeadlines(pro.id)).toEqual([]);
    await tell("under the rule");
    expect(await told(pro, "under the rule")).toBe(false);
    expect(await ask("ask under the rule")).toBe(0);
    const db = await getDb();
    await db.update(schema.workspaceUsers).set({ mfaEnabled: true }).where(eq(schema.workspaceUsers.id, pro.id));
    try {
      expect(await collectDeadlines(pro.id)).not.toEqual([]);
      await tell("with two-step on");
      expect(await told(pro, "with two-step on")).toBe(true);
    } finally {
      await db.update(schema.workspaceUsers).set({ mfaEnabled: false }).where(eq(schema.workspaceUsers.id, pro.id));
    }
  });
});

describe("pages and the investor view follow the organisation's sign-in rules", () => {
  /** Where a page sends the visitor, or the page's own output. */
  async function open(p: Person, page: () => Promise<unknown>): Promise<{ to: string | null; out: unknown }> {
    visitor.cookie = p.req(`${base}/x`).headers.get("cookie") ?? "";
    try {
      return { to: null, out: await page() };
    } catch (e) {
      const digest = (e as { digest?: string }).digest ?? "";
      if (!digest.startsWith("NEXT_REDIRECT")) throw e;
      return { to: digest.split(";")[2]!, out: null };
    }
  }
  const pages: [string, () => Promise<unknown>][] = [
    ["extensions", () => ExtensionsPage()],
    ["team", () => TeamPage()],
    ["roles", () => RolesPage()],
    ["partner programme", () => PartnerDashboardPage()],
    ["security", () => SecuritySettingsPage()],
    ["practice", () => PracticePage({ searchParams: Promise.resolve({}) })],
    ["firm Today", () => PracticeTodayPage()],
    ["requests", () => RequestsPage({ searchParams: Promise.resolve({}) })],
  ];

  it.each(pages)("the %s page opens normally, and says why when two-step sign-in is missing", async (_n, page) => {
    expect((await open(pro, page)).to).toBeNull();
    await saveOrgPolicy(firmId, { requireMfa: true, ipAllowlist: [] }, "test");
    expect((await open(pro, page)).to).toMatch(/^\/account\?policy=/);
  });

  it("the team page names only the member's chosen companies", async () => {
    await setAccess(pro, { companyIds: [alpha.id] });
    const { out } = await open(pro, () => TeamPage());
    expect((out as { props: { companies: { id: string }[] } }).props.companies.map((c) => c.id)).toEqual([alpha.id]);
  });

  it("leaves out companies of another organisation whose rules aren't met", async () => {
    const other = await register("other@rules.example", "Olga Other", { organisationName: "Other Advisors" });
    await verify(other);
    const made = await clientPost(send(other.req, "/onboarding/client", { name: "Omega Tools Private Limited" }));
    const omegaSlug = ((await made.json()) as { client: { slug: string } }).client.slug;
    const db = await getDb();
    const [omega] = await db.select().from(schema.startups).where(eq(schema.startups.slug, omegaSlug)).limit(1);
    const both = await register("both@rules.example", "Bela Both", { accountType: "investor" });
    const roleIn = async (role: string) => {
      await db.delete(schema.companyMemberships).where(eq(schema.companyMemberships.userId, both.id));
      for (const startupId of [alpha.id, omega!.id]) {
        await db.insert(schema.companyMemberships).values({ startupId, userId: both.id, role, holderName: "Bela Both", invitedBy: owner.id });
      }
    };
    await db.update(schema.workspaceUsers).set({ activeFirmId: omega!.firmId }).where(eq(schema.workspaceUsers.id, both.id));
    await saveOrgPolicy(firmId, { requireMfa: true, ipAllowlist: [] }, "test");
    const seen = async (page: () => Promise<unknown>) => {
      const { to, out } = await open(both, page);
      expect(to).toBeNull();
      return JSON.stringify((out as { props: unknown }).props);
    };
    await roleIn("founder");
    const requests = await seen(() => RequestsPage({ searchParams: Promise.resolve({}) }));
    expect(requests).toContain("Omega Tools");
    expect(requests).not.toContain("Alpha Foods");
    await roleIn("employee");
    const mine = await seen(() => MyEquityPage({ searchParams: Promise.resolve({}) }));
    expect(mine).toContain("Omega Tools");
    expect(mine).not.toContain("Alpha Foods");
    expect((await open(both, () => MyEquityPage({ searchParams: Promise.resolve({ company: alpha.slug }) }))).to).toMatch(/^\/account\?policy=/);
    await roleIn("investor");
    const held = JSON.stringify(await (await investorGet(both.req(`${base}/investor`))).json());
    expect(held).toContain("Omega Tools");
    expect(held).not.toContain("Alpha Foods");
  });

  it("an investor needs the company's sign-in rules met, on the page and the API", async () => {
    const db = await getDb();
    await db.insert(schema.instruments).values({ startupId: alpha.id, holder: "Ivy Investor", holderType: "investor", kind: "equity", series: "Equity", shares: 10, investedInr: 10 } as typeof schema.instruments.$inferInsert);
    const ivy = await register("ivy@rules.example", "Ivy Investor", { accountType: "investor" });
    await db.insert(schema.companyMemberships).values({ startupId: alpha.id, userId: ivy.id, role: "investor", holderName: "Ivy Investor", invitedBy: owner.id });
    const list = () => investorGet(ivy.req(`${base}/investor`));
    const one = () => investorOneGet(ivy.req(`${base}/investor/${alpha.slug}`), at({ slug: alpha.slug }));
    const table = () => investorTableGet(ivy.req(`${base}/investor/${alpha.slug}/captable`), at({ slug: alpha.slug }));
    const page = () => InvestorHomePage();
    const companyPage = () => InvestorCompanyPage({ params: Promise.resolve({ slug: alpha.slug }) } as Parameters<typeof InvestorCompanyPage>[0]);
    expect(JSON.stringify(await (await list()).json())).toContain("Alpha Foods");
    expect((await one()).status).toBe(200);
    expect((await open(ivy, page)).to).toBeNull();
    await saveOrgPolicy(firmId, { requireMfa: true, ipAllowlist: [] }, "test");
    for (const run of [list, one, table]) {
      const res = await run();
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe("org_requires_mfa");
    }
    expect((await open(ivy, page)).to).toMatch(/^\/account\?policy=/);
    expect((await open(ivy, companyPage)).to).toMatch(/^\/account\?policy=/);
  });
});

describe("smaller doors", () => {
  it("an account with an unproven email can't add a webhook", async () => {
    const p = await register("hook@rules.example", "Hugo Hook", { organisationName: "Hugo Advisors" });
    const add = () => securityPost(send(p.req, "/security/webhooks", { url: "https://hooks.example.com/in" }), at({ path: ["webhooks"] }));
    const refused = await add();
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { code: string }).code).toBe("email_unverified");
    await verify(p);
    expect((await add()).status).toBe(201);
  });

  it("an assistant reads drafts only when the person may", async () => {
    const { token } = await createApiKey({ firmId, userId: admin.id, name: "mcp", scopes: ["companies:read", "compliance:read"] });
    const db = await getDb();
    const [d] = await db
      .insert(schema.drafts)
      .values({ startupId: beta.id, type: "minutes", title: "Private minutes", inputs: {}, body: "Private minutes body", status: "draft", generator: "test" } as typeof schema.drafts.$inferInsert)
      .returning();
    const call = async (name: string, args: Record<string, unknown>) => {
      const res = await mcpPost(new Request("http://localhost/mcp", { method: "POST", headers: { ...json, accept: "application/json, text/event-stream", authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }));
      return res.text();
    };
    expect(await call("list_drafts", { company: beta.slug })).toContain("Private minutes");
    await setAccess(admin, { revoked: ["drafts:read"] });
    expect(await call("list_drafts", { company: beta.slug })).not.toContain("Private minutes");
    expect(await call("get_draft", { company: beta.slug, draft_id: d!.id })).not.toContain("Private minutes");
    expect(await call("list_deadlines", {})).not.toContain("isError");
  });

  it("changing the password ends keys and the calendar link", async () => {
    const p = await register("change@rules.example", "Cara Change", { organisationName: "Cara Advisors" });
    await verify(p);
    const db = await getDb();
    const [m] = await db.select().from(schema.orgMemberships).where(eq(schema.orgMemberships.userId, p.id)).limit(1);
    const key = await createApiKey({ firmId: m!.firmId, userId: p.id, name: "k", scopes: ["companies:read"] });
    const feed = await rotateCalendarFeed(p.id);
    const change = (currentPassword: string) => passwordPost(send(p.req, "/auth/password", { currentPassword, newPassword: "Str0ngPassphrase!" }));
    expect((await change("wrong")).status).toBe(400);
    expect(await findActiveToken("api", key.token)).not.toBeNull();
    expect((await change("Str0ngPassphrase!")).status).toBe(200);
    expect(await findActiveToken("api", key.token)).toBeNull();
    expect(await findActiveToken("cal", feed.token)).toBeNull();
  });

  it("someone limited to some companies can't add one they couldn't open", async () => {
    await setAccess(pro, { granted: ["company:create"], companyIds: [alpha.id] });
    expect((await startupsPost(send(pro.req, "/startups", { name: "Delta Dairy Private Limited", authorisedShares: 100000 }))).status).toBe(403);
    expect((await clientPost(send(pro.req, "/onboarding/client", { name: "Delta Dairy Private Limited" }))).status).toBe(403);
    expect((await samplePost(send(pro.req, "/onboarding/sample", {}))).status).toBe(403);
    const db = await getDb();
    const before = (await db.select().from(schema.startups)).length;
    expect((await companyPost(send(pro.req, "/onboarding/company", { companyId: alpha.ops, name: "Delta Dairy Private Limited" }))).status).toBe(403);
    expect((await db.select().from(schema.startups)).length).toBe(before);
    expect(((await (await firmGet(pro.req(`${base}/firm`))).json()) as { can: { onboard: boolean } }).can.onboard).toBe(false);
    visitor.cookie = pro.req(`${base}/x`).headers.get("cookie") ?? "";
    await expect(OnboardingPage()).rejects.toMatchObject({ digest: expect.stringContaining("/dashboard") });
    expect(await db.select().from(schema.startups).where(eq(schema.startups.name, "Delta Dairy Private Limited"))).toEqual([]);
    await setAccess(pro, { granted: ["company:create"] });
    expect((await clientPost(send(pro.req, "/onboarding/client", { name: "Delta Dairy Private Limited" }))).status).toBe(201);
  });
});
