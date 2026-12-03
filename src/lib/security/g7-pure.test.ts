import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildDeadlineIcs } from "./deadline-feed";
import { toCsv } from "./company-export";
import { isIpAllowed, normaliseAllowlist, parseCidr, parseIp } from "./ip-allowlist";
import { evaluatePolicy } from "./org-policy";
import { addDays } from "./privacy";
import { generateToken, hashToken, looksLikeToken } from "./tokens";
import { signatureHeader, validateWebhookUrl } from "./webhooks";

describe("IP allowlist", () => {
  it("parses IPv4, IPv6 and IPv4-mapped addresses", () => {
    expect(parseIp("203.0.113.7")).toEqual({ v: 4, n: BigInt(0xcb007107) });
    expect(parseIp("::ffff:203.0.113.7")).toEqual({ v: 4, n: BigInt(0xcb007107) });
    expect(parseIp("2001:db8::1")?.v).toBe(6);
    for (const bad of ["", "256.1.1.1", "1.2.3", "abc", "1:2:3:4:5:6:7:8:9", "2001:db8:::1"]) expect(parseIp(bad)).toBeNull();
  });

  it("matches single addresses and ranges", () => {
    const list = ["203.0.113.0/24", "198.51.100.9", "2001:db8:abcd::/48"];
    expect(isIpAllowed("203.0.113.200", list)).toBe(true);
    expect(isIpAllowed("203.0.114.1", list)).toBe(false);
    expect(isIpAllowed("198.51.100.9", list)).toBe(true);
    expect(isIpAllowed("198.51.100.10", list)).toBe(false);
    expect(isIpAllowed("2001:db8:abcd:12::5", list)).toBe(true);
    expect(isIpAllowed("2001:db8:abce::5", list)).toBe(false);
    expect(isIpAllowed("not-an-ip", list)).toBe(false);
    expect(isIpAllowed("anything", [])).toBe(true);
  });

  it("refuses ranges so wide they mean nothing, and reports typos", () => {
    expect(parseCidr("0.0.0.0/0")).toBeNull();
    expect(parseCidr("10.0.0.0/7")).toBeNull();
    expect(parseCidr("::/0")).toBeNull();
    expect(parseCidr("10.0.0.0/33")).toBeNull();
    expect(normaliseAllowlist([" 10.0.0.0/8 ", "", "10.0.0.0/8", "office", "1.2.3.4/x"])).toEqual({ valid: ["10.0.0.0/8"], invalid: ["office", "1.2.3.4/x"] });
  });
});

describe("Organisation policy", () => {
  it("requires two-step verification and an allowed address when set", () => {
    const p = { requireMfa: true, ipAllowlist: ["203.0.113.0/24"] };
    expect(evaluatePolicy(p, { mfaEnabled: false }, "203.0.113.5")).toBe("mfa_required");
    expect(evaluatePolicy(p, { mfaEnabled: true }, "198.51.100.1")).toBe("ip_not_allowed");
    expect(evaluatePolicy(p, { mfaEnabled: true }, null)).toBe("ip_not_allowed");
    expect(evaluatePolicy(p, { mfaEnabled: true }, "203.0.113.5")).toBeNull();
    expect(evaluatePolicy({ requireMfa: false, ipAllowlist: [] }, { mfaEnabled: false }, null)).toBeNull();
  });
});

describe("Tokens", () => {
  it("are long, random, typed and stored only as a hash", () => {
    const a = generateToken("api");
    const b = generateToken("api");
    expect(a).not.toBe(b);
    expect(a.startsWith("stk_live_")).toBe(true);
    expect(looksLikeToken("api", a)).toBe(true);
    expect(looksLikeToken("cal", a)).toBe(false);
    expect(looksLikeToken("api", "stk_live_short")).toBe(false);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).not.toContain(a.slice(9, 20));
  });
});

describe("Webhooks", () => {
  it("only accept public https URLs", () => {
    expect(validateWebhookUrl("https://hooks.example.com/stakethread").ok).toBe(true);
    for (const bad of [
      "http://hooks.example.com/x",
      "https://user:pw@hooks.example.com/x",
      "https://localhost/x",
      "https://127.0.0.1/x",
      "https://10.1.2.3/x",
      "https://192.168.0.5/x",
      "https://169.254.169.254/latest/meta-data",
      "https://172.20.0.1/x",
      "https://[::1]/x",
      "https://hooks.example.com:8443/x",
      "https://intranet/x",
      "not a url",
    ]) {
      expect(validateWebhookUrl(bad).ok, bad).toBe(false);
    }
  });

  it("signs the timestamp and body with HMAC-SHA256", () => {
    const body = JSON.stringify({ type: "webhook.test" });
    const header = signatureHeader("whsec_test", 1700000000, body);
    const expected = crypto.createHmac("sha256", "whsec_test").update(`1700000000.${body}`).digest("hex");
    expect(header).toBe(`t=1700000000,v1=${expected}`);
  });
});

describe("Calendar feed", () => {
  const items = [
    { id: "d1", companyId: "c1", company: "Acme, Pvt Ltd", title: "DIR-3 KYC; all directors", authority: "MCA", dueDate: "2027-09-30", status: "upcoming", penaltyRisk: "₹5,000 late fee" },
    { id: "d2", companyId: "c2", company: "Beta", title: "AOC-4", authority: "MCA", dueDate: "bad", status: "upcoming", penaltyRisk: "" },
  ];
  it("builds a valid, escaped feed with stable UIDs and reminders", () => {
    const ics = buildDeadlineIcs(items, { name: "Stakethread deadlines", appUrl: "https://app.example", now: new Date("2026-12-03T00:00:00Z") });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trim().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("UID:d1-c1@stakethread");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270930");
    expect(ics).toContain("DTEND;VALUE=DATE:20271001");
    expect(ics).toContain("SUMMARY:DIR-3 KYC\\; all directors · Acme\\, Pvt Ltd");
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});

describe("CSV export", () => {
  it("quotes, and defuses spreadsheet formulas", () => {
    const csv = toCsv([{ name: "=HYPERLINK(\"x\")", note: 'a "b", c', n: -5 }]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`"a ""b"", c"`);
    expect(csv).toContain(",-5");
  });
});

describe("Privacy dates", () => {
  it("adds the 90-day DPDP response window", () => {
    expect(addDays("2026-12-03", 90)).toBe("2027-03-03");
  });
});
