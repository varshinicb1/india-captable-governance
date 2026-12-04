import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { readCookie, requester, signIn } from "@/test/session";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as cacsGet, POST as cacsPost } from "@/app/api/cacs/route";
import { POST as invitePost } from "@/app/api/org/invitations/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { saveMemberAccess } from "@/lib/access/member-access";
import { listComplianceDeadlines } from "@/lib/ops/extended-store";
import { buildPending, firmCanMove, firmHasPremium, urgencyOf } from "./rules";
import { directorsCertificate, netWorthCertificate, netWorthValue, shareholdingCertificate, turnoverCertificate, type CertSigner } from "./certificates";
import { parseMasterData, lookupCin } from "./mca";

describe("CA/CS task rules", () => {
  it("classifies urgency from the due date", () => {
    expect(urgencyOf("2026-12-01", "2026-12-04")).toBe("overdue");
    expect(urgencyOf("2026-12-04", "2026-12-04")).toBe("urgent");
    expect(urgencyOf("2026-12-11", "2026-12-04")).toBe("urgent");
    expect(urgencyOf("2026-12-12", "2026-12-04")).toBe("pending");
    expect(urgencyOf(null, "2026-12-04")).toBe("pending");
  });
  it("lets a firm move tasks only forward along sensible steps", () => {
    expect(firmCanMove("assigned", "in_progress")).toBe(true);
    expect(firmCanMove("in_progress", "done")).toBe(true);
    expect(firmCanMove("invited", "done")).toBe(false);
    expect(firmCanMove("hire_requested", "in_progress")).toBe(false);
    expect(firmCanMove("cancelled", "done")).toBe(false);
    expect(firmCanMove("done", "assigned")).toBe(true);
  });
  it("puts overdue first and shows a calendar item that is also a task only once", () => {
    const rows = buildPending({
      today: "2026-12-04",
      windowDays: 60,
      clientDeadlines: [
        { id: "d1", companyId: "c1", companyName: "Alpha", title: "GSTR-3B", authority: "GST", dueDate: "2026-12-20", status: "upcoming" },
        { id: "d2", companyId: "c1", companyName: "Alpha", title: "TDS", authority: "Income Tax", dueDate: "2026-11-30", status: "due_soon" },
        { id: "d3", companyId: "c1", companyName: "Alpha", title: "Filed one", authority: "ROC", dueDate: "2026-11-01", status: "filed" },
        { id: "d4", companyId: "c1", companyName: "Alpha", title: "Far away", authority: "ROC", dueDate: "2027-06-01", status: "upcoming" },
      ],
      tasks: [
        { id: "t1", deadlineId: "d1", opsCompanyId: "c1", companyName: "Alpha", title: "GSTR-3B", authority: "GST", dueDate: "2026-12-20", status: "in_progress", source: "calendar" },
        { id: "t2", deadlineId: "x9", opsCompanyId: "c2", companyName: "Beta", title: "DIR-3 KYC", authority: "MCA", dueDate: "2026-12-06", status: "assigned", source: "calendar" },
        { id: "t3", deadlineId: null, opsCompanyId: "c2", companyName: "Beta", title: "SH-7", authority: "", dueDate: null, status: "assigned", source: "request" },
        { id: "t4", deadlineId: "x8", opsCompanyId: "c2", companyName: "Beta", title: "Done", authority: "", dueDate: "2026-12-01", status: "done", source: "calendar" },
      ],
    });
    expect(rows.map((r) => r.key)).toEqual(["d:d2", "t:t2", "d:d1"]);
    expect(rows.find((r) => r.key === "d:d1")).toMatchObject({ taskId: "t1", status: "in_progress", access: "client" });
    expect(rows.find((r) => r.key === "t:t2")).toMatchObject({ access: "assigned", urgency: "urgent" });
  });
  it("treats the free and read-only plans as not premium", () => {
    expect(firmHasPremium({ plan: "free", readOnly: true })).toBe(false);
    expect(firmHasPremium({ plan: "trial", readOnly: false })).toBe(true);
    expect(firmHasPremium({ plan: "practice", readOnly: false })).toBe(true);
    expect(firmHasPremium({ plan: "practice", readOnly: true })).toBe(false);
  });
});

const signer: CertSigner = {
  firmName: "Rao & Co",
  firmRegNo: "012345S",
  memberName: "Asha Rao",
  membershipNo: "123456",
  body: "CA",
  place: "Hyderabad",
  date: "2026-12-04",
  udin: "",
  purpose: "",
  addressee: "To whom it may concern",
};
const company = { name: "Alpha Pvt Ltd", cin: "U62099TS2025PTC197309", address: "Hyderabad" };

describe("Certificates", () => {
  it("builds a shareholding pattern from shares only, with percentages", () => {
    const c = shareholdingCertificate(
      company,
      "2026-12-04",
      [
        { holder: "Founder A", holderType: "founder", kind: "equity", shares: 6000 },
        { holder: "Founder B", holderType: "founder", kind: "equity", shares: 3000 },
        { holder: "Fund", holderType: "investor", kind: "ccps", shares: 1000 },
        { holder: "Pool", holderType: "esop", kind: "esop_pool", shares: 500 },
        { holder: "Note", holderType: "investor", kind: "ccd", shares: 0 },
      ],
      signer,
    );
    expect(c.missing).toEqual([]);
    expect(c.table!.rows).toHaveLength(3);
    expect(c.table!.rows[0]).toEqual(["1", "Founder A", "Equity shares", "6,000", "66.67%", "60.00%"]);
    expect(c.table!.total![3]).toBe("10,000");
    expect(JSON.stringify(c.table)).not.toMatch(/Pool|"Note"/);
    expect(c.reviewNotes.join(" ")).toMatch(/UDIN/);
  });
  it("refuses to issue without the signer's details or with directors missing a DIN", () => {
    const c = directorsCertificate(company, "2026-12-04", [{ name: "Meera", din: null, designation: "director", appointedOn: "2024-04-01", active: true }], { ...signer, membershipNo: "" });
    expect(c.missing).toContain("Membership number");
    expect(c.missing).toContain("DIN for every director");
  });
  it("shows the net worth working and flags a negative result", () => {
    const n = { paidUpCapitalInr: 100000, securitiesPremiumInr: 0, freeReservesInr: 0, profitLossBalanceInr: -250000, deductionsInr: 0 };
    expect(netWorthValue(n)).toBe(-150000);
    const c = netWorthCertificate(company, "2026-03-31", n, signer);
    expect(c.reviewNotes.some((r) => /negative/.test(r))).toBe(true);
    expect(c.table!.total).toEqual(["Net worth", "₹-1,50,000"]);
  });
  it("needs at least one year for turnover", () => {
    expect(turnoverCertificate(company, [], signer, "").missing).toContain("At least one year's turnover");
  });
});

describe("MCA lookup", () => {
  it("says what it needs when no provider key is set, and still decodes the CIN", async () => {
    delete process.env.SANDBOX_API_KEY;
    const r = await lookupCin("u62099ts2025ptc197309");
    expect(r.connected).toBe(false);
    expect(r.decoded?.state).toBe("Telangana");
  });
  it("reads common master-data layouts and leaves unknown fields blank", () => {
    const c = parseMasterData("U1", {
      data: {
        company_master_data: { company_name: "Alpha Pvt Ltd", "authorised_capital(rs)": "10,00,000", date_of_incorporation: "01/04/2025", email_id: "a@b.in" },
        "directors/signatory_details": [{ "din/pan": "01234567", name: "Meera Rao", designation: "Director", begin_date: "01/04/2025" }],
      },
    })!;
    expect(c).toMatchObject({ name: "Alpha Pvt Ltd", authorisedCapitalInr: 1000000, email: "a@b.in", registeredAddress: "" });
    expect(c.directors[0]).toMatchObject({ din: "01234567", name: "Meera Rao" });
    expect(parseMasterData("U1", { data: {} })).toBeNull();
  });
});

// ------------------------------------------------------------------ API, end to end on PGlite

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-cacs-"));
const TEST_PASSPHRASE = `Cacs-Test-${crypto.randomUUID()}`;
const json = { "content-type": "application/json" };

async function register(email: string, name: string, organisationName: string, accountType: "company" | "practice") {
  const res = await registerPost(
    new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { ...json, "cf-connecting-ip": `192.0.2.${Math.floor(Math.random() * 200) + 20}` },
      body: JSON.stringify({ email, name, password: TEST_PASSPHRASE, acceptTerms: true, organisationName, accountType }),
    }),
  );
  expect(res.status).toBe(201);
  return requester(readCookie(res, "stakethread_session")!);
}
const post = (r: ReturnType<typeof requester>, body: unknown) => cacsPost(r("http://localhost/api/cacs", { method: "POST", headers: json, body: JSON.stringify(body) }));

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

describe("Assign to CA/CS, end to end", () => {
  it("routes calendar items to a firm on the platform, an invited CA/CS and the hire queue, with isolation", async () => {
    const founder = await register("founder@alpha-cacs.example", "Asha Founder", "Alpha Robotics Pvt Ltd", "company");
    const first = await (await cacsGet(founder("http://localhost/api/cacs?view=company"))).json();
    const opsId = first.companyId as string;
    expect(opsId).toBeTruthy();
    expect(first.tasks).toEqual([]);
    const deadlines = (await listComplianceDeadlines(opsId)).filter((d) => d.status !== "filed");
    expect(deadlines.length).toBeGreaterThan(2);
    const [d1, d2, d3] = deadlines;

    // 1) The CA/CS is already on Stakethread (the seeded practice): it lands in their list.
    const toFirm = await post(founder, { action: "assign", company: opsId, deadlineId: d1!.id, route: "email", email: "cs.lead@sutraledger.demo" });
    expect(toFirm.status).toBe(201);
    const assigned = await toFirm.json();
    expect(assigned.outcome).toBe("assigned");
    // The same item can't go to two CA/CS at once.
    expect((await post(founder, { action: "assign", company: opsId, deadlineId: d1!.id, route: "hire" })).status).toBe(409);

    const firm = requester(await signIn());
    const home = await (await cacsGet(firm("http://localhost/api/cacs?view=firm"))).json();
    const task = home.tasks.find((t: { title: string }) => t.title === d1!.title);
    expect(task).toBeTruthy();
    expect(home.companies.some((c: { key: string; access: string }) => c.key === opsId && c.access === "assigned")).toBe(true);
    // The firm sees only the assigned task, not the founder's calendar.
    const pos = await (await cacsGet(firm(`http://localhost/api/cacs?view=position&id=${opsId}`))).json();
    expect(pos.access).toBe("assigned");
    expect(pos.deadlines).toEqual([]);

    // An unrelated firm sees nothing and can change nothing.
    const outsider = await register("cs@outsider-cacs.example", "Ravi Outsider", "Outsider CS LLP", "practice");
    expect((await cacsGet(outsider(`http://localhost/api/cacs?view=position&id=${opsId}`))).status).toBe(404);
    expect((await post(outsider, { action: "task_status", taskId: task.id, to: "done" })).status).toBe(404);
    expect((await post(outsider, { action: "cancel", company: opsId, taskId: task.id })).status).toBe(404);
    const theirs = await (await cacsGet(outsider("http://localhost/api/cacs?view=firm"))).json();
    expect(JSON.stringify(theirs)).not.toContain("Alpha Robotics");
    // A free task can't be skipped straight to done from the wrong state, but the real firm can finish it.
    expect((await post(firm, { action: "task_status", taskId: task.id, to: "in_progress" })).status).toBe(200);
    expect((await post(firm, { action: "task_status", taskId: task.id, to: "done", note: "Filed, SRN in vault" })).status).toBe(200);
    expect((await listComplianceDeadlines(opsId)).find((d) => d.id === d1!.id)!.status).toBe("filed");

    // 2) The CA/CS isn't on Stakethread: an invite (link shown because email is off), accepted by a new sign-up.
    const inv = await post(founder, { action: "assign", company: opsId, deadlineId: d2!.id, route: "email", email: "new.cs@invited-cacs.example", name: "Neha CS" });
    expect(inv.status).toBe(201);
    const invBody = await inv.json();
    expect(invBody.outcome).toBe("invite_link");
    const token = new URL(invBody.link).searchParams.get("invite")!;
    const newcomer = await register("new.cs@invited-cacs.example", "Neha CS", "Neha's company", "company");
    const peek = await (await cacsGet(newcomer(`http://localhost/api/cacs?view=invite&token=${token}`))).json();
    expect(peek.invite.companyName).toBe("Alpha Robotics Pvt Ltd");
    const acc = await post(newcomer, { action: "accept_invite", token });
    expect(acc.status).toBe(200);
    expect((await acc.json()).switched).toBe(true);
    // The token works once.
    expect((await post(newcomer, { action: "accept_invite", token })).status).toBe(404);
    const newHome = await (await cacsGet(newcomer("http://localhost/api/cacs?view=firm"))).json();
    expect(newHome.firm.kind).toBe("practice");
    expect(newHome.tasks.map((t: { title: string }) => t.title)).toContain(d2!.title);
    // The company now sees two CA/CS firms it can pick next time.
    const after = await (await cacsGet(founder(`http://localhost/api/cacs?view=company&company=${opsId}`))).json();
    expect(after.firms).toHaveLength(2);
    expect(JSON.stringify(after)).not.toMatch(/invite_token|token_hash/);

    // 3) No CA/CS: goes to the Stakethread team. Only a platform admin may assign it.
    const hire = await post(founder, { action: "assign", company: opsId, deadlineId: d3!.id, route: "hire" });
    expect((await hire.json()).outcome).toBe("hire_requested");
    const hireTask = (await (await cacsGet(founder(`http://localhost/api/cacs?view=company&company=${opsId}`))).json()).tasks.find((t: { status: string }) => t.status === "hire_requested");
    expect((await post(outsider, { action: "hire_assign", taskId: hireTask.id, email: "cs@outsider-cacs.example" })).status).toBe(403);
    // The company can withdraw it.
    expect((await post(founder, { action: "cancel", company: opsId, taskId: hireTask.id })).status).toBe(200);

    // Another organisation can't assign items on the founder's calendar.
    expect((await post(outsider, { action: "assign", company: opsId, deadlineId: d3!.id, route: "hire" })).status).toBe(404);
  }, 180_000);

  it("keeps drafting and certificates to the firm's own clients", async () => {
    const firm = requester(await signIn());
    const outsider = await register("cs2@outsider-cacs.example", "Ravi Two", "Outsider Two LLP", "practice");
    const homeRes = await cacsGet(firm("http://localhost/api/cacs?view=firm"));
    const home = await homeRes.json();
    expect(homeRes.status, JSON.stringify(home)).toBe(200);
    const client = home.companies.find((c: { startupId: string | null }) => c.startupId);
    expect(client).toBeTruthy();
    const cert = await cacsGet(firm(`http://localhost/api/cacs?view=cert&startupId=${client.startupId}`));
    expect(cert.status).toBe(200);
    const certBody = await cert.json();
    expect(certBody.company.name).toBe(client.name);
    expect((await cacsGet(outsider(`http://localhost/api/cacs?view=cert&startupId=${client.startupId}`))).status).toBe(404);
    for (const body of [
      { action: "share", startupId: client.startupId, title: "Board resolution", body: "RESOLVED THAT the company do something useful today." },
      { action: "send_sign", startupId: client.startupId, title: "Board resolution", body: "RESOLVED THAT the company do something useful today.", signers: [{ name: "Meera Rao", email: "meera@example.com" }] },
      { action: "certificate", startupId: client.startupId, kind: "networth", issuedOn: "2026-12-04" },
    ]) {
      expect((await post(outsider, body)).status, body.action).toBe(404);
    }
    const shared = await post(firm, { action: "share", startupId: client.startupId, title: "Board resolution", body: "RESOLVED THAT the company do something useful today." });
    expect(shared.status).toBe(200);
    const sent = await post(firm, { action: "send_sign", startupId: client.startupId, title: "Bank account resolution", body: "RESOLVED THAT a current account be opened with the bank.", signers: [{ name: "Meera Rao", email: "meera@example.com" }] });
    expect(sent.status).toBe(200);
    const sentBody = await sent.json();
    expect(sentBody.delivery[0].url).toMatch(/\/sign\//);
  }, 120_000);

  it("limits a staff member to the clients the owner allowed", async () => {
    const owner = requester(await signIn());
    const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const inv = await invitePost(owner("http://localhost/api/org/invitations", { method: "POST", headers: json, body: JSON.stringify({ email: "staff@cacs-scope.example", role: "professional" }) }));
    expect(inv.status).toBe(201);
    const printed = spy.mock.calls.map((c) => String(c[0])).join("\n");
    spy.mockRestore();
    const link = ((await inv.clone().json()) as { shareLink?: string }).shareLink ?? printed.match(/https?:\/\/\S+/g)!.pop()!;
    const reg = await registerPost(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { ...json, "cf-connecting-ip": "192.0.2.240" },
        body: JSON.stringify({ email: "staff@cacs-scope.example", name: "Staff Member", password: TEST_PASSPHRASE, acceptTerms: true, inviteToken: new URL(link).searchParams.get("token") }),
      }),
    );
    expect(reg.status).toBe(201);
    const staff = requester(readCookie(reg, "stakethread_session")!);
    const me = (await (await meGet(staff("http://localhost/api/auth/me"))).json()) as { user: { id: string } };
    const all = await (await cacsGet(owner("http://localhost/api/cacs?view=firm"))).json();
    const clients = all.companies.filter((c: { startupId: string | null }) => c.startupId);
    expect(clients.length).toBeGreaterThan(1);
    const [allowed, hidden] = clients;
    await saveMemberAccess({ firmId: all.firm.id, userId: me.user.id, granted: [], revoked: [], companyIds: [allowed.startupId], updatedBy: "test" });

    const mine = await (await cacsGet(staff("http://localhost/api/cacs?view=firm"))).json();
    expect(mine.companies.map((c: { startupId: string }) => c.startupId)).toEqual([allowed.startupId]);
    expect(mine.pending.every((r: { companyKey: string }) => r.companyKey === allowed.key)).toBe(true);
    expect((await cacsGet(staff(`http://localhost/api/cacs?view=position&id=${encodeURIComponent(hidden.key)}`))).status).toBe(404);
    expect((await cacsGet(staff(`http://localhost/api/cacs?view=cert&startupId=${hidden.startupId}`))).status).toBe(404);
    expect((await cacsGet(staff(`http://localhost/api/cacs?view=cert&startupId=${allowed.startupId}`))).status).toBe(200);
    expect((await post(staff, { action: "share", startupId: hidden.startupId, title: "Board resolution", body: "RESOLVED THAT the company do something useful today." })).status).toBe(404);
  }, 120_000);
});
