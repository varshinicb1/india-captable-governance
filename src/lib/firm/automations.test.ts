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
import { GET as autoGet, POST as autoPost } from "@/app/api/firm/automations/route";
import { GET as reqGet } from "@/app/api/startups/[slug]/requests/route";
import {
  balanceLeads,
  buildDigest,
  chaseAction,
  DEFAULT_SETTINGS,
  digestDueToday,
  feeStage,
  initialLastPeriod,
  nextSendDate,
  periodFor,
  periodToSend,
  toCsv,
} from "./automations";
import { saveOrgPolicy } from "@/lib/security/org-policy";
import { runFirm } from "./automation-run";
import { rowsOf } from "./store";

describe("Recurring request periods", () => {
  const monthly = { frequency: "monthly" as const, dayOfMonth: 5, month: 1, dueInDays: 7 };
  it("sends a monthly rule once per month, on or after its day, within the window", () => {
    expect(periodToSend(monthly, "2026-12-04", null)).toBeNull();
    expect(periodToSend(monthly, "2026-12-05", null)).toMatchObject({ key: "2026-12", label: "Dec 2026", sendOn: "2026-12-05", dueDate: "2026-12-12" });
    expect(periodToSend(monthly, "2026-12-09", "2026-12")).toBeNull();
    // A month the job missed by more than two weeks is skipped, not sent late.
    expect(periodToSend(monthly, "2026-12-25", "2026-11")).toBeNull();
  });
  it("handles quarters and years", () => {
    const q = { frequency: "quarterly" as const, dayOfMonth: 1, month: 3, dueInDays: 14 };
    expect(periodFor(q, "2026-11-20")).toMatchObject({ key: "2026-Q4", label: "Oct-Dec 2026", sendOn: "2026-12-01" });
    expect(periodToSend(q, "2026-11-20", null)).toBeNull();
    expect(periodToSend(q, "2026-12-01", null)?.key).toBe("2026-Q4");
    const y = { frequency: "yearly" as const, dayOfMonth: 5, month: 4, dueInDays: 30 };
    expect(periodFor(y, "2027-04-10")).toMatchObject({ key: "2027", sendOn: "2027-04-05", dueDate: "2027-05-05" });
  });
  it("doesn't fire a new rule at once for a send date already past, and says when it will", () => {
    expect(initialLastPeriod(monthly, "2026-12-07")).toBe("~2026-12");
    expect(periodToSend(monthly, "2026-12-08", "~2026-12")).toBeNull();
    expect(initialLastPeriod(monthly, "2026-12-05")).toBeNull();
    expect(nextSendDate(monthly, "2026-12-07", "~2026-12")).toBe("2027-01-05");
    expect(nextSendDate(monthly, "2026-12-05", null)).toBe("2026-12-05");
  });
});

describe("Chasers, fees, balance, digest", () => {
  const s = { ...DEFAULT_SETTINGS, chaseEnabled: true, chaseEveryDays: 3, maxChases: 2, escalateAfterDays: 7 };
  it("chases overdue requests on a cadence, up to a cap, and escalates when badly late", () => {
    const r = { status: "open", dueDate: "2026-12-01", remindersSent: 0, lastRemindedAt: null };
    expect(chaseAction(r, s, "2026-12-01").chase).toBe(false);
    expect(chaseAction(r, s, "2026-12-02")).toMatchObject({ chase: true, escalate: false, daysLate: 1 });
    expect(chaseAction({ ...r, remindersSent: 1, lastRemindedAt: "2026-12-02T03:00:00Z" }, s, "2026-12-04").chase).toBe(false);
    expect(chaseAction({ ...r, remindersSent: 1, lastRemindedAt: "2026-12-02T03:00:00Z" }, s, "2026-12-05").chase).toBe(true);
    expect(chaseAction({ ...r, remindersSent: 2, lastRemindedAt: "2026-12-02T03:00:00Z" }, s, "2026-12-09")).toMatchObject({ chase: false, escalate: true });
    expect(chaseAction({ ...r, status: "submitted" }, s, "2026-12-09").chase).toBe(false);
    expect(chaseAction(r, { ...s, chaseEnabled: false }, "2026-12-09")).toMatchObject({ chase: false, escalate: false });
  });
  it("reminds about fees before, on and after the due date", () => {
    const f = { status: "unpaid", dueDate: "2026-12-10" };
    expect(feeStage(f, "2026-12-06")).toBeNull();
    expect(feeStage(f, "2026-12-08")).toBe("soon");
    expect(feeStage(f, "2026-12-10")).toBe("due");
    expect(feeStage(f, "2026-12-11")).toBe("late1");
    expect(feeStage(f, "2026-12-24")).toBe("late14");
    expect(feeStage(f, "2027-01-15")).toBe("late30");
    expect(feeStage(f, "2027-03-15")).toBeNull();
    expect(feeStage({ ...f, status: "paid" }, "2026-12-11")).toBeNull();
  });
  it("gives clients without a lead to the least-loaded eligible person, never moving existing leads", () => {
    const plan = balanceLeads({
      staff: [
        { userId: "a", name: "Asha", role: "professional" },
        { userId: "b", name: "Bala", role: "company_secretary" },
        { userId: "v", name: "Vee", role: "viewer" },
      ],
      assignments: [
        { startupId: "c1", leadUserId: "a" },
        { startupId: "c2", leadUserId: "a" },
        { startupId: "x", leadUserId: "b" },
      ],
      clientIds: ["c1", "c2", "c3", "c4", "c5"],
    });
    expect(plan).toEqual([
      { startupId: "c3", leadUserId: "b" },
      { startupId: "c4", leadUserId: "b" },
      { startupId: "c5", leadUserId: "a" },
    ]);
  });
  it("builds a digest only for the person's own clients and stays quiet on a quiet day", () => {
    const base = {
      today: "2026-12-07",
      clientIds: new Set(["c1"]),
      requests: [
        { startupId: "c1", status: "open", dueDate: "2026-12-01" },
        { startupId: "c2", status: "open", dueDate: "2026-12-01" },
        { startupId: "c1", status: "submitted", dueDate: "2026-12-20" },
      ],
      deadlines: [
        { startupId: "c1", dueDate: "2026-12-10" },
        { startupId: "c2", dueDate: "2026-11-30" },
        { startupId: null, dueDate: "2026-11-30" },
      ],
      directors: [{ startupId: "c1", dscExpiry: "2026-12-30" }],
      fees: [{ startupId: "c2", status: "unpaid", dueDate: "2026-11-01" }],
    };
    const d = buildDigest(base)!;
    expect(d.counts).toEqual({ filingsLate: 0, filingsWeek: 1, requestsLate: 1, toReview: 1, dscSoon: 1, feesLate: 0 });
    expect(d.late).toBe(true);
    expect(d.body).not.toMatch(/fee/);
    expect(buildDigest({ ...base, requests: [], deadlines: [], directors: [] })).toBeNull();
    expect(digestDueToday("weekly", "2026-12-07")).toBe(true); // a Monday
    expect(digestDueToday("weekly", "2026-12-08")).toBe(false);
    expect(digestDueToday("off", "2026-12-07")).toBe(false);
  });
  it("writes CSV that spreadsheets can't run as a formula", () => {
    expect(toCsv([["=HYPERLINK(1)", "a,b", 'say "hi"']])).toBe(`'=HYPERLINK(1),"a,b","say ""hi"""\r\n`);
  });
});

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-auto-"));
const TEST_PASSPHRASE = `Auto-Test-${crypto.randomUUID()}`;
const json = { "content-type": "application/json" };
const slugP = (slug: string) => ({ params: Promise.resolve({ slug }) });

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

describe("Firm automations, end to end", () => {
  it("runs rules, chasers, fees and digests for one firm only, and keeps other firms out", async () => {
    const owner = requester(await signIn());
    const overview = await (await firmGet(owner("http://localhost/api/firm"))).json();
    const firmId = overview.firm.id as string;
    const kaveri = overview.clients.find((c: { slug: string }) => c.slug === "kaveri-agritech");
    const other = overview.clients.find((c: { slug: string }) => c.slug !== "kaveri-agritech");
    expect(kaveri && other).toBeTruthy();
    const me = overview.me.userId as string;
    const call = (who: typeof owner, body: Record<string, unknown>) =>
      autoPost(who("http://localhost/api/firm/automations", { method: "POST", headers: json, body: JSON.stringify(body) }));

    // A founder of Kaveri, to receive reminders.
    const founder = await register("founder@kaveri-auto.example", "Kavya Founder", "Kavya personal");
    const db = await getDb();
    await db.execute(sql`
      INSERT INTO "company_memberships" ("startup_id", "user_id", "role")
      SELECT ${kaveri.id}::uuid, u."id", 'founder' FROM "workspace_users" u WHERE u."email" = 'founder@kaveri-auto.example'`);
    const founderId = String(rowsOf(await db.execute(sql`SELECT "id" FROM "workspace_users" WHERE "email" = 'founder@kaveri-auto.example'`))[0]!.id);

    // Owner sets up a rule for Kaveri only, sends this period now, records a fee and turns on chasers + digest.
    const ruleRes = await call(owner, {
      action: "rule-save",
      title: "Bank statements",
      details: "Last month, all accounts",
      frequency: "monthly",
      dayOfMonth: 1,
      dueInDays: 7,
      allClients: false,
      startupIds: [kaveri.id],
    });
    expect(ruleRes.status).toBe(201);
    const rule = (await ruleRes.json()).rule;
    const sent = await call(owner, { action: "rule-send-now", id: rule.id });
    expect(sent.status).toBe(200);
    expect((await sent.json()).sent).toBe(1);
    expect((await call(owner, { action: "rule-send-now", id: rule.id })).status).toBe(409);

    const fee = await call(owner, { action: "fee-add", startupId: kaveri.id, description: "Annual filing fees", amount: 25000, dueDate: "2026-11-20", payNote: "UPI firm@bank" });
    expect(fee.status).toBe(201);
    const feeId = (await fee.json()).fee.id as string;
    expect(
      (await call(owner, { action: "settings", chaseEnabled: true, chaseEveryDays: 2, maxChases: 3, escalateAfterDays: 5, digest: "daily", feeReminders: true })).status,
    ).toBe(200);

    // An overdue request on Kaveri, led by the owner, to chase and escalate.
    await firmPost(owner("http://localhost/api/firm", { method: "POST", headers: json, body: JSON.stringify({ action: "assign", startupIds: [kaveri.id], leadUserId: me }) }));
    const made = await firmPost(
      owner("http://localhost/api/firm", { method: "POST", headers: json, body: JSON.stringify({ action: "request", startupIds: [kaveri.id], title: "Directors' KYC", dueDate: "2026-11-25" }) }),
    );
    expect(made.status).toBe(201);

    const today = "2026-12-07";
    const result = await runFirm(firmId, today);
    expect(result.chasers).toBeGreaterThanOrEqual(1);
    expect(result.escalations).toBeGreaterThanOrEqual(1);
    expect(result.feeReminders).toBe(1);
    expect(result.digests).toBeGreaterThanOrEqual(1);

    const notes = async (uid: string) =>
      rowsOf(await db.execute(sql`SELECT "kind", "title", "body" FROM "user_notifications" WHERE "user_id" = ${uid}::uuid`)) as Array<Record<string, string>>;
    const founderNotes = await notes(founderId);
    expect(founderNotes.some((n) => n.kind === "fee_reminder" && /Annual filing fees/.test(n.title ?? ""))).toBe(true);
    expect(founderNotes.some((n) => n.kind === "document_request" && /Still needed: Directors' KYC/.test(n.title ?? ""))).toBe(true);
    expect(founderNotes.some((n) => n.kind === "firm_digest" || n.kind === "firm_escalation")).toBe(false);
    const ownerNotes = await notes(me);
    expect(ownerNotes.some((n) => n.kind === "firm_escalation")).toBe(true);
    expect(ownerNotes.some((n) => n.kind === "firm_digest")).toBe(true);

    // A second run on the same day repeats nothing.
    const again = await runFirm(firmId, today);
    expect(again.escalations).toBe(0);
    expect(again.digests).toBe(0);

    // Someone the firm's two-step rule keeps out gets no client names by digest either.
    await saveOrgPolicy(firmId, { requireMfa: true, ipAllowlist: [] }, "test");
    expect((await runFirm(firmId, "2026-12-08")).digests).toBe(0);
    await saveOrgPolicy(firmId, { requireMfa: false, ipAllowlist: [] }, "test");
    expect((await runFirm(firmId, "2026-12-08")).digests).toBeGreaterThanOrEqual(1);

    // The founder sees the fee on their requests page; another company's page isn't theirs.
    const page = await (await reqGet(founder("http://localhost/api/startups/kaveri-agritech/requests"), slugP("kaveri-agritech"))).json();
    expect(page.fees.map((f: { id: string }) => f.id)).toEqual([feeId]);
    expect(page.requests.some((r: { title: string }) => r.title.startsWith("Bank statements · "))).toBe(true);

    // An outsider firm sees none of it and can change none of it.
    const outsider = await register("partner@auto-outsider.example", "Priya Partner", "Outsider Auto & Co");
    const theirs = await (await autoGet(outsider("http://localhost/api/firm/automations"))).json();
    expect(theirs.rules).toEqual([]);
    expect(theirs.fees).toEqual([]);
    expect(JSON.stringify(theirs)).not.toMatch(/Bank statements|Annual filing fees/);
    for (const body of [
      { action: "rule-send-now", id: rule.id },
      { action: "rule-delete", id: rule.id },
      { action: "rule-save", id: rule.id, title: "Hijack", frequency: "monthly", dayOfMonth: 1, dueInDays: 7, allClients: true },
      { action: "rule-save", title: "Spam", frequency: "monthly", dayOfMonth: 1, dueInDays: 7, allClients: false, startupIds: [kaveri.id] },
      { action: "fee-add", startupId: kaveri.id, description: "Fake fee", amount: 1, dueDate: "2026-12-20" },
      { action: "fee-status", id: feeId, status: "paid" },
      { action: "fee-delete", id: feeId },
    ]) {
      const res = await call(outsider, body);
      expect(res.status, body.action).toBe(404);
    }
    // The outsider's own "all clients" rule and balance touch nothing of the first firm.
    const own = await call(outsider, { action: "rule-save", title: "Mine", frequency: "monthly", dayOfMonth: 1, dueInDays: 7, allClients: true });
    expect(own.status).toBe(201);
    const ownSend = await call(outsider, { action: "rule-send-now", id: (await own.json()).rule.id });
    expect((await ownSend.json()).sent).toBe(0);
    expect((await (await call(outsider, { action: "balance" })).json()).assigned).toBe(0);
    // A founder (company-only user) can't run firm automations.
    expect((await call(founder, { action: "fee-add", startupId: kaveri.id, description: "x fee", amount: 1, dueDate: "2026-12-20" })).status).not.toBe(201);

    // Paying the fee stops reminders; the owner's balance gives remaining clients a lead.
    expect((await call(owner, { action: "fee-status", id: feeId, status: "paid" })).status).toBe(200);
    const paidPage = await (await reqGet(founder("http://localhost/api/startups/kaveri-agritech/requests"), slugP("kaveri-agritech"))).json();
    expect(paidPage.fees).toEqual([]);
    const bal = await (await call(owner, { action: "balance" })).json();
    expect(bal.ok).toBe(true);
    const after = await (await firmGet(owner("http://localhost/api/firm"))).json();
    expect(after.clients.every((c: { id: string }) => after.assignments.find((a: { startupId: string; leadUserId: string | null }) => a.startupId === c.id)?.leadUserId)).toBe(true);
    expect(other).toBeTruthy();
  }, 180_000);
});
