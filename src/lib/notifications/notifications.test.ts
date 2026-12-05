import { describe, expect, it, beforeAll } from "vitest";
import { statutoryDeadlines, financialYear } from "@/lib/filings/statutory-calendar";
import { todayInIndia } from "@/lib/filings/auto-calendar";
import { remindersFor, type DeadlineSource } from "./sweep";
import { isAllowedPushEndpoint, safeUrl } from "./store";
import { vapidJwt, __test } from "./webpush";
import { cronToken, timingSafeEqual } from "./cron-token";

describe("statutory calendar", () => {
  const all = statutoryDeadlines("2026-04-01", "2027-03-31", { gst: true, payroll: true });
  const due = (prefix: string) => all.filter((i) => i.key.startsWith(prefix)).map((i) => i.dueDate);

  it("covers a full financial year without duplicates", () => {
    expect(new Set(all.map((i) => i.key)).size).toBe(all.length);
    expect(all.every((i) => i.dueDate >= "2026-04-01" && i.dueDate <= "2027-03-31")).toBe(true);
  });

  it("puts TDS deposits on the 7th, and March's on 30 April", () => {
    const tds = due("tds-pay-");
    expect(tds).toContain("2026-04-30");
    expect(tds).toContain("2026-12-07");
    expect(tds).toHaveLength(12);
  });

  it("includes the ROC annual cycle and quarterly TDS returns", () => {
    expect(due("aoc4-")).toEqual(["2026-10-29"]); // safe under both readings of s.137(1)
    expect(due("mgt7-")).toEqual(["2026-11-29"]);
    expect(due("dpt3-")).toEqual(["2026-06-30"]);
    expect(due("tds-return-")).toEqual(["2026-05-31", "2026-07-31", "2026-10-31", "2027-01-31"]);
    expect(due("advance-tax-")).toEqual(["2026-06-15", "2026-09-15", "2026-12-15", "2027-03-15"]);
  });

  it("leaves out GST and PF when the company has neither", () => {
    const lean = statutoryDeadlines("2026-04-01", "2027-03-31", { gst: false, payroll: false });
    expect(lean.some((i) => i.authority === "GSTN" || i.authority.includes("EPFO"))).toBe(false);
    expect(lean.length).toBeLessThan(all.length);
  });

  it("names financial years", () => {
    expect(financialYear(2026, 4)).toBe("FY 2026-27");
    expect(financialYear(2027, 2)).toBe("FY 2026-27");
  });

  it("uses Indian calendar days", () => {
    // 20:00 UTC on 3 Dec is already 4 Dec in India.
    expect(todayInIndia(Date.parse("2026-12-03T20:00:00Z"))).toBe("2026-12-04");
  });
});

describe("deadline reminders", () => {
  const d = (id: string, dueDate: string): DeadlineSource => ({ id, company: "Acme", title: `Form ${id}`, dueDate, cost: "₹100/day", url: "/calendar" });

  it("reminds once per stage: lead window, day before, overdue", () => {
    const r = remindersFor([d("a", "2026-12-10"), d("b", "2026-12-04"), d("c", "2026-12-01"), d("far", "2027-02-01")], "2026-12-03", 7);
    expect(r.map((x) => x.dedupeKey)).toEqual(["deadline:c:2026-12-01:overdue", "deadline:b:2026-12-04:d1", "deadline:a:2026-12-10:lead"]);
    expect(r[0]!.severity).toBe("late");
    expect(r[0]!.title).toContain("2 days late");
    expect(r[1]!.title).toContain("due tomorrow");
  });

  it("drops very old overdue items", () => {
    expect(remindersFor([d("old", "2026-01-01")], "2026-12-03", 7)).toHaveLength(0);
  });
});

describe("notification safety", () => {
  it("keeps links inside the app", () => {
    expect(safeUrl("/calendar?company=x")).toBe("/calendar?company=x");
    expect(safeUrl("https://evil.example")).toBe("/dashboard");
    expect(safeUrl("//evil.example")).toBe("/dashboard");
    expect(safeUrl("/\\evil.example")).toBe("/dashboard");
    expect(safeUrl("/ok\nSet-Cookie: x")).toBe("/dashboard");
  });

  it("only accepts real push services", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://169.254.169.254/latest")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.example/x")).toBe(false);
  });

  it("derives the cron token from the session secret only", async () => {
    expect(await cronToken(undefined)).toBeNull();
    expect(await cronToken("short")).toBeNull();
    const a = await cronToken("a".repeat(32));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(await cronToken("b".repeat(32)));
    expect(timingSafeEqual(a!, a!)).toBe(true);
    expect(timingSafeEqual(a!, "x")).toBe(false);
  });
});

describe("VAPID", () => {
  let pub: CryptoKey;
  beforeAll(async () => {
    const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    pub = pair.publicKey;
    process.env.VAPID_PUBLIC_KEY = __test.b64url.encode(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
    process.env.VAPID_PRIVATE_KEY = (await crypto.subtle.exportKey("jwk", pair.privateKey)).d!;
  });

  it("signs an ES256 JWT the push service can verify", async () => {
    const jwt = await vapidJwt("https://fcm.googleapis.com", "https://example.com", 1_800_000_000);
    const [h, c, s] = jwt.split(".");
    const claims = JSON.parse(new TextDecoder().decode(__test.b64url.decode(c!)));
    expect(claims).toEqual({ aud: "https://fcm.googleapis.com", exp: 1_800_000_000 + 12 * 3600, sub: "https://example.com" });
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pub,
      __test.b64url.decode(s!) as Uint8Array<ArrayBuffer>,
      new TextEncoder().encode(`${h}.${c}`),
    );
    expect(ok).toBe(true);
  });
});
