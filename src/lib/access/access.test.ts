import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { requester, readCookie, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as startupsGet } from "@/app/api/startups/route";
import { GET as startupGet } from "@/app/api/startups/[slug]/route";
import { POST as createInstrument } from "@/app/api/startups/[slug]/instruments/route";
import { POST as invitePost } from "@/app/api/org/invitations/route";
import { POST as acceptPost } from "@/app/api/invitations/accept/route";
import { GET as membersGet } from "@/app/api/org/members/route";
import { PATCH as memberPatch } from "@/app/api/org/members/[userId]/route";
import { GET as auditGet } from "@/app/api/audit/route";
import { GET as authMeGet } from "@/app/api/auth/me/route";
import { GET as opsCompaniesGet } from "@/app/api/ops/companies/route";
import { GET as opsHrGet } from "@/app/api/ops/hr/route";
import { GET as opsInvoicesGet } from "@/app/api/ops/invoices/route";
import { GET as opsFinanceGet } from "@/app/api/ops/finance/route";
import { GET as opsDocsGet, POST as opsDocsPost } from "@/app/api/ops/documents/route";
import { GET as opsBoardGet } from "@/app/api/ops/boardroom/route";
import { POST as opsLetterheadPost } from "@/app/api/ops/letterhead/route";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-access-test-"));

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

const json = { "content-type": "application/json" };
const slugParams = (slug: string) => ({ params: Promise.resolve({ slug }) });

async function register(email: string, name: string, extra: Record<string, unknown> = {}) {
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.1` },
      body: JSON.stringify({ email, name, password: "Str0ngPassphrase!", acceptTerms: true, ...extra }),
    }),
  );
  return { res, cookie: readCookie(res, "stakethread_session") };
}

/** Captures the link printed by the dev mailer, which is how tests receive "emails". */
async function captureEmailLink(run: () => Promise<unknown>): Promise<string> {
  const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    await run();
    const printed = spy.mock.calls.map((c) => String(c[0])).join("\n");
    const match = printed.match(/https?:\/\/\S+/g);
    if (!match) throw new Error("No link was emailed");
    return match[match.length - 1]!;
  } finally {
    spy.mockRestore();
  }
}

describe("Organisation isolation and role enforcement", () => {
  it("keeps a new organisation from seeing or changing another organisation's companies", async () => {
    const { res, cookie } = await register("alice@outside.example", "Alice Rao", { organisationName: "Rao Advisors" });
    expect(res.status).toBe(201);
    const alice = requester(cookie!);

    const list = (await (await startupsGet(alice("http://localhost/api/startups"))).json()) as { clients: unknown[] };
    expect(list.clients).toHaveLength(0);

    expect((await startupGet(alice("http://localhost/api/startups/kaveri-agritech"), slugParams("kaveri-agritech"))).status).toBe(404);

    const write = await createInstrument(
      alice("http://localhost/api/startups/kaveri-agritech/instruments", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ holder: "Intruder", holderType: "investor", kind: "equity", shares: 1, investedInr: 1 }),
      }),
      slugParams("kaveri-agritech"),
    );
    expect(write.status).toBe(404);

    // The audit trail only shows the new organisation's own entries.
    const audit = (await (await auditGet(alice("http://localhost/api/audit"))).json()) as { entries: { summary: string }[] };
    expect(audit.entries.every((e) => !/kaveri/i.test(e.summary))).toBe(true);
  });

  it("invites a viewer who can read but not write, and can't promote themselves", async () => {
    const owner = requester(await signIn());

    const link = await captureEmailLink(async () => {
      const r = await invitePost(
        owner("http://localhost/api/org/invitations", {
          method: "POST",
          headers: json,
          body: JSON.stringify({ email: "victor@viewer.example", role: "viewer" }),
        }),
      );
      expect(r.status).toBe(201);
    });
    const token = new URL(link).searchParams.get("token");
    expect(token).toBeTruthy();

    // Registering with the invitation joins the inviting organisation instead of creating a new one.
    const { res, cookie } = await register("victor@viewer.example", "Victor Shah", { inviteToken: token });
    expect(res.status).toBe(201);
    const victor = requester(cookie!);

    const accept = await acceptPost(victor("http://localhost/api/invitations/accept", { method: "POST", headers: json, body: JSON.stringify({ token }) }));
    // Already consumed during registration, or accepted now: either way it can't be reused afterwards.
    expect([200, 400, 404, 409, 410]).toContain(accept.status);

    const list = (await (await startupsGet(victor("http://localhost/api/startups"))).json()) as { clients: unknown[] };
    expect(list.clients.length).toBe(5);

    const write = await createInstrument(
      victor("http://localhost/api/startups/kaveri-agritech/instruments", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ holder: "Viewer write", holderType: "investor", kind: "equity", shares: 1, investedInr: 1 }),
      }),
      slugParams("kaveri-agritech"),
    );
    expect(write.status).toBe(403);

    // Viewers don't get the member directory.
    expect((await membersGet(victor("http://localhost/api/org/members"))).status).toBe(403);

    const meJson = (await (await authMeGet(victor("http://localhost/api/auth/me"))).json()) as { user: { id: string } };
    const me = { userId: meJson.user.id };
    const escalate = await memberPatch(
      victor(`http://localhost/api/org/members/${me.userId}`, { method: "PATCH", headers: json, body: JSON.stringify({ role: "owner" }) }),
      { params: Promise.resolve({ userId: me.userId }) },
    );
    expect(escalate.status).toBeGreaterThanOrEqual(400);

    // A viewer can't invite anyone either.
    const invite = await invitePost(
      victor("http://localhost/api/org/invitations", { method: "POST", headers: json, body: JSON.stringify({ email: "x@y.example", role: "admin" }) }),
    );
    expect(invite.status).toBe(403);
  });

  it("refuses an invitation sent to a different email address", async () => {
    const owner = requester(await signIn());
    const link = await captureEmailLink(() =>
      invitePost(
        owner("http://localhost/api/org/invitations", {
          method: "POST",
          headers: json,
          body: JSON.stringify({ email: "intended@person.example", role: "professional" }),
        }),
      ),
    );
    const token = new URL(link).searchParams.get("token");
    const { res, cookie } = await register("someone.else@other.example", "Someone Else", { organisationName: "Else & Co" });
    expect(res.status, await res.clone().text()).toBe(201);
    const other = requester(cookie!);
    const accept = await acceptPost(other("http://localhost/api/invitations/accept", { method: "POST", headers: json, body: JSON.stringify({ token }) }));
    expect(accept.status).toBeGreaterThanOrEqual(400);
    const list = (await (await startupsGet(other("http://localhost/api/startups"))).json()) as { clients: unknown[] };
    expect(list.clients).toHaveLength(0);
  });

  it("never shows a brand-new account the sample companies or their people, invoices or money", async () => {
    const { res, cookie } = await register("newfounder@fresh.example", "New Founder", { organisationName: "Fresh Co", accountType: "company" });
    expect(res.status).toBe(201);
    const me = requester(cookie!);

    const companiesRes = await opsCompaniesGet(me("http://localhost/api/ops/companies"));
    const companiesText = await companiesRes.text();
    expect(companiesText).not.toMatch(/ML Dynamic|Vidyuth/i);

    for (const id of ["mldynamic", "vidyuthlabs"]) {
      for (const get of [opsHrGet, opsInvoicesGet, opsFinanceGet]) {
        const r = await get(me(`http://localhost/api/ops/x?company=${id}`));
        expect(r.status, `${id} should be hidden`).toBe(404);
      }
    }

    // Without a company parameter they land in their own, empty workspace.
    const hr = (await (await opsHrGet(me("http://localhost/api/ops/hr"))).json()) as { employees: unknown[] };
    expect(hr.employees).toHaveLength(0);
    const inv = await (await opsInvoicesGet(me("http://localhost/api/ops/invoices"))).text();
    expect(inv).not.toMatch(/ML Dynamic|Vidyuth/i);
  });

  it("gives department roles only their own area (HR, finance, legal, company secretary)", async () => {
    const owner = requester(await signIn());
    async function join(email: string, name: string, role: string) {
      const link = await captureEmailLink(async () => {
        const r = await invitePost(
          owner("http://localhost/api/org/invitations", { method: "POST", headers: json, body: JSON.stringify({ email, role }) }),
        );
        expect(r.status, await r.clone().text()).toBe(201);
        // No email provider in tests: the inviter gets a link to send themselves.
        expect(((await r.clone().json()) as { shareLink?: string }).shareLink).toMatch(/\/auth\/invite\?token=/);
      });
      const token = new URL(link).searchParams.get("token");
      const { res, cookie } = await register(email, name, { inviteToken: token });
      expect(res.status).toBe(201);
      return requester(cookie!);
    }
    const hr = await join("hira@hr.example", "Hira Patel", "hr");
    const fin = await join("farid@finance.example", "Farid Khan", "finance");
    const legal = await join("lata@legal.example", "Lata Menon", "legal");
    const cs = await join("chitra@cs.example", "Chitra Iyer", "company_secretary");
    const co = "?company=mldynamic";

    // HR: payroll yes, the books and board work no.
    expect((await opsHrGet(hr(`http://localhost/api/ops/hr${co}`))).status).toBe(200);
    expect((await opsFinanceGet(hr(`http://localhost/api/ops/finance${co}`))).status).toBe(404);
    expect((await opsInvoicesGet(hr(`http://localhost/api/ops/invoices${co}`))).status).toBe(404);
    expect((await opsBoardGet(hr(`http://localhost/api/ops/boardroom${co}`))).status).toBe(404);

    // Finance: books and invoices yes, salaries no.
    expect((await opsFinanceGet(fin(`http://localhost/api/ops/finance${co}`))).status).toBe(200);
    expect((await opsInvoicesGet(fin(`http://localhost/api/ops/invoices${co}`))).status).toBe(200);
    expect((await opsHrGet(fin(`http://localhost/api/ops/hr${co}`))).status).toBe(404);

    // Company secretary: board work yes, payroll and books no.
    expect((await opsBoardGet(cs(`http://localhost/api/ops/boardroom${co}`))).status).toBe(200);
    expect((await opsHrGet(cs(`http://localhost/api/ops/hr${co}`))).status).toBe(404);
    expect((await opsFinanceGet(cs(`http://localhost/api/ops/finance${co}`))).status).toBe(404);

    // The vault shows each role only its own category of papers.
    const docsFor = async (who: typeof hr) =>
      ((await (await opsDocsGet(who(`http://localhost/api/ops/documents${co}`))).json()) as { documents: { category: string }[] }).documents;
    const all = await docsFor(owner);
    expect(new Set(all.map((d) => d.category)).size).toBeGreaterThan(1);
    expect((await docsFor(hr)).every((d) => d.category === "hr")).toBe(true);
    expect((await docsFor(legal)).every((d) => d.category === "legal")).toBe(true);
    expect((await docsFor(cs)).every((d) => d.category === "cs" || d.category === "legal")).toBe(true);

    // Legal can save a contract but not an HR letter.
    const save = (who: typeof hr, category: string) =>
      opsDocsPost(
        who("http://localhost/api/ops/documents", {
          method: "POST",
          headers: json,
          body: JSON.stringify({ companyId: "mldynamic", category, docType: "custom", title: "Test paper", bodyText: "A test document body." }),
        }),
      );
    expect((await save(legal, "legal")).status).toBe(201);
    expect((await save(legal, "hr")).status).toBe(404);
    expect((await save(hr, "hr")).status).toBe(201);

    // Only people who run the whole company (or the company secretary) can change the letterhead.
    const lh = (who: typeof hr) =>
      opsLetterheadPost(
        who("http://localhost/api/ops/letterhead", {
          method: "POST",
          headers: json,
          body: JSON.stringify({ companyId: "mldynamic", companyName: "Hijack Pvt Ltd" }),
        }),
      );
    expect((await lh(fin)).status).toBe(404);
    expect((await lh(hr)).status).toBe(404);
  });
});
