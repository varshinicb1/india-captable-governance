import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { renderEmailHtml, renderEmailText, safeHref, scrubSensitive } from "./layout";
import { sendEmail } from "./mailer";
import { reserveSend, sendLimits, unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } from "./quota";
import { getPrefs, insertNotifications, pendingDeliveries, savePrefs } from "@/lib/notifications/store";
import { emailKindFor } from "@/lib/notifications/sweep";
import { GET as unsubGet, POST as unsubPost } from "@/app/api/notifications/unsubscribe/route";
import { isPublicApi } from "@/proxy";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captable-email-test-"));
const BASE = "https://stakethread.example";
let alice = "";
let bob = "";

beforeAll(async () => {
  process.env.PGLITE_DIR = tmpDir;
  delete process.env.DATABASE_URL;
  delete process.env.RESEND_API_KEY;
  process.env.APP_BASE_URL = BASE;
  const g = globalThis as unknown as { __db?: unknown };
  delete g.__db;
  const db = await getDb();
  const [a] = await db.insert(schema.workspaceUsers).values({ email: "alice.mail@example.com", name: "Alice Rao", passwordHash: "x", emailVerifiedAt: new Date() }).returning();
  const [b] = await db.insert(schema.workspaceUsers).values({ email: "bob.mail@example.com", name: "Bob Iyer", passwordHash: "x", emailVerifiedAt: new Date() }).returning();
  alice = a!.id;
  bob = b!.id;
}, 60_000);

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_DAILY_LIMIT;
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function resetCounts() {
  const db = await getDb();
  await reserveSend(true); // makes sure the table exists
  await db.execute(sql`DELETE FROM "email_send_counts"`);
}

function mockResend(status = 200) {
  const calls: Array<{ url: string; body: Record<string, unknown>; auth: string | null }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get("authorization") });
      return new Response(JSON.stringify({ id: "em_1" }), { status });
    }),
  );
  return calls;
}

describe("email layout", () => {
  const opts = { baseUrl: BASE, reason: "Because." };

  it("escapes everything a user could type", () => {
    const html = renderEmailHtml(
      { subject: "<script>alert(1)</script>", text: `Hi <img src=x onerror=alert(1)>\n\n"quoted" & more`, items: [{ title: "<b>x</b>" }] },
      opts,
    );
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("never puts a non-http link in an href", () => {
    expect(safeHref("javascript:alert(1)")).toBe("#");
    expect(safeHref("data:text/html,hi")).toBe("#");
    const html = renderEmailHtml({ subject: "s", text: "t", action: { label: "Go", url: "javascript:alert(1)" } }, opts);
    expect(html).not.toContain("javascript:");
  });

  it("has a plain-text version with the link, the code and the footer", () => {
    const text = renderEmailText({ subject: "s", text: "Body", code: "123456", action: { label: "Open", url: `${BASE}/x` } }, { ...opts, unsubscribeUrl: `${BASE}/u` });
    expect(text).toContain("Body");
    expect(text).toContain("Your code: 123456");
    expect(text).toContain(`Open: ${BASE}/x`);
    expect(text).toContain(`Stop these emails: ${BASE}/u`);
    expect(text).toContain("M L Dynamic Solutions");
  });

  it("shows Dhaagu only when a mood is chosen, from the app's own domain", () => {
    expect(renderEmailHtml({ subject: "s", text: "t" }, opts)).not.toContain("dhaagu-");
    expect(renderEmailHtml({ subject: "s", text: "t", mood: "hello" }, opts)).toContain(`${BASE}/email/dhaagu-hello.png`);
  });

  it("masks PAN and Aadhaar-like numbers", () => {
    const s = scrubSensitive("PAN ABCDE1234F and Aadhaar 1234 5678 9012, OTP 482913");
    expect(s).not.toContain("ABCDE1234F");
    expect(s).not.toContain("1234 5678");
    expect(s).toContain("XXXX XXXX 9012");
    expect(s).toContain("482913");
  });
});

describe("sending", () => {
  it("does nothing (and never calls out) without an API key", async () => {
    const calls = mockResend();
    const r = await sendEmail({ kind: "password_reset", to: "alice.mail@example.com", subject: "s", text: "t" });
    expect(r).toEqual({ delivered: false, skipped: "not_configured" });
    expect(calls).toHaveLength(0);
  });

  it("sends essential mail through Resend without an unsubscribe link, and masks sensitive numbers", async () => {
    await resetCounts();
    process.env.RESEND_API_KEY = "re_test_key";
    const calls = mockResend();
    const r = await sendEmail({ kind: "password_reset", to: "Alice.Mail@example.com", subject: "Reset", text: "Your PAN ABCDE1234F", action: { label: "Reset", url: `${BASE}/auth/reset?token=abc` } });
    expect(r.delivered).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.resend.com/emails");
    expect(calls[0]!.auth).toBe("Bearer re_test_key");
    const body = calls[0]!.body;
    expect(body.to).toEqual(["alice.mail@example.com"]);
    expect(body.headers).toEqual({});
    expect(String(body.text)).not.toContain("ABCDE1234F");
    expect(String(body.html)).not.toContain("ABCDE1234F");
    expect(String(body.text)).toContain(`${BASE}/auth/reset?token=abc`);
  });

  it("adds one-click unsubscribe to optional mail, bound to that recipient", async () => {
    await resetCounts();
    process.env.RESEND_API_KEY = "re_test_key";
    const calls = mockResend();
    const r = await sendEmail({ kind: "reminder", userId: alice, to: "alice.mail@example.com", subject: "Due", text: "t" });
    expect(r.delivered).toBe(true);
    const headers = calls[0]!.body.headers as Record<string, string>;
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(headers["List-Unsubscribe"]).toContain(`u=${alice}`);
    expect(headers["List-Unsubscribe"]).not.toContain(bob);
  });

  it("skips optional mail for someone who turned email off, but still sends them security mail", async () => {
    await resetCounts();
    process.env.RESEND_API_KEY = "re_test_key";
    const calls = mockResend();
    await savePrefs(bob, { inApp: true, email: false, push: true, leadDays: 7 });
    expect((await sendEmail({ kind: "investor_update", userId: bob, to: "bob.mail@example.com", subject: "Q3", text: "t" })).skipped).toBe("opted_out");
    expect((await sendEmail({ kind: "security", userId: bob, to: "bob.mail@example.com", subject: "Password changed", text: "t" })).delivered).toBe(true);
    expect(calls).toHaveLength(1);
    await savePrefs(bob, { inApp: true, email: true, push: true, leadDays: 7 });
  });

  it("keeps optional mail inside 70% of the daily budget so resets still go out", async () => {
    await resetCounts();
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.EMAIL_DAILY_LIMIT = "4";
    expect(sendLimits().optionalDaily).toBe(2);
    mockResend();
    const opt = () => sendEmail({ kind: "activity", userId: alice, to: `a${Math.random()}@example.com`, subject: "s", text: "t" });
    const ess = () => sendEmail({ kind: "invite", to: `e${Math.random()}@example.com`, subject: "s", text: "t" });
    expect((await opt()).delivered).toBe(true);
    expect((await opt()).delivered).toBe(true);
    expect((await opt()).skipped).toBe("budget");
    expect((await ess()).delivered).toBe(true);
    expect((await ess()).delivered).toBe(true);
    expect((await ess()).skipped).toBe("budget");
  });

  it("gives the slot back when Resend refuses a message", async () => {
    await resetCounts();
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.EMAIL_DAILY_LIMIT = "1";
    mockResend(422);
    expect((await sendEmail({ kind: "invite", to: "x1@example.com", subject: "s", text: "t" })).skipped).toBe("failed");
    mockResend(200);
    expect((await sendEmail({ kind: "invite", to: "x2@example.com", subject: "s", text: "t" })).delivered).toBe(true);
  });

  it("rejects malformed or header-injecting addresses", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    const calls = mockResend();
    expect((await sendEmail({ kind: "invite", to: "a@b.com\r\nBcc: evil@x.com", subject: "s", text: "t" })).skipped).toBe("invalid");
    expect((await sendEmail({ kind: "invite", to: "a@b.com, c@d.com", subject: "s", text: "t" })).skipped).toBe("invalid");
    expect(calls).toHaveLength(0);
  });
});

describe("unsubscribe links", () => {
  it("are bound to one user: Alice's token never works for Bob", () => {
    const t = unsubscribeToken(alice)!;
    expect(verifyUnsubscribeToken(alice, t)).toBe(true);
    expect(verifyUnsubscribeToken(bob, t)).toBe(false);
    expect(verifyUnsubscribeToken(alice, t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"))).toBe(false);
    expect(verifyUnsubscribeToken(alice, "")).toBe(false);
  });

  it("are reachable without a session", () => {
    expect(isPublicApi("/api/notifications/unsubscribe")).toBe(true);
    expect(isPublicApi("/api/notifications/prefs")).toBe(false);
  });

  it("asks before unsubscribing on GET, and only changes that one user on POST", async () => {
    await savePrefs(alice, { inApp: true, email: true, push: true, leadDays: 5 });
    await savePrefs(bob, { inApp: true, email: true, push: true, leadDays: 7 });
    const url = unsubscribeUrl(BASE, alice)!;
    const view = await unsubGet(new Request(url));
    expect(view.status).toBe(200);
    expect(await view.text()).toContain("<form");
    expect((await getPrefs(alice)).email).toBe(true);

    const forged = await unsubPost(new Request(url.replace(alice, bob), { method: "POST" }));
    expect(forged.status).toBe(400);
    expect((await getPrefs(bob)).email).toBe(true);

    const done = await unsubPost(new Request(url, { method: "POST", body: "List-Unsubscribe=One-Click" }));
    expect(done.status).toBe(200);
    const a = await getPrefs(alice);
    expect(a.email).toBe(false);
    expect(a.leadDays).toBe(5);
    expect(a.push).toBe(true);
    expect((await getPrefs(bob)).email).toBe(true);
    await savePrefs(alice, { inApp: true, email: true, push: true, leadDays: 7 });
  });
});

describe("alert emails", () => {
  it("pick the right category", () => {
    expect(emailKindFor([{ kind: "deadline" }])).toBe("reminder");
    expect(emailKindFor([{ kind: "investor_update" }])).toBe("investor_update");
    expect(emailKindFor([{ kind: "document_request" }])).toBe("document_request");
    expect(emailKindFor([{ kind: "portal_request" }])).toBe("activity");
  });

  it("catch-up only ever hands a user their own alerts", async () => {
    await insertNotifications(alice, [{ kind: "investor_update", dedupeKey: "iu:a", title: "Alice update", body: "", url: "/investor", severity: "info" }]);
    await insertNotifications(bob, [{ kind: "activity", dedupeKey: "ac:b", title: "Bob activity", body: "", url: "/dashboard", severity: "info" }]);
    const pending = await pendingDeliveries(10);
    const forAlice = pending.find((p) => p.userId === alice)!;
    const forBob = pending.find((p) => p.userId === bob)!;
    expect(forAlice.rows.map((r) => r.title)).toEqual(["Alice update"]);
    expect(forBob.rows.map((r) => r.title)).toEqual(["Bob activity"]);
  });
});
