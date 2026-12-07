"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const p = require("../src/policy");

const O = "https://stakethread.mldynamic.com";

test("origin override only in unpackaged builds and only https or localhost", () => {
  assert.equal(p.resolveOrigin("http://localhost:3000", false), "http://localhost:3000");
  assert.equal(p.resolveOrigin("http://localhost:3000", true), O);
  assert.equal(p.resolveOrigin("http://evil.example", false), O);
  assert.equal(p.resolveOrigin("https://staging.example.com/x", false), "https://staging.example.com");
  assert.equal(p.resolveOrigin("not a url", false), O);
  assert.equal(p.resolveOrigin(undefined, false), O);
});

test("firm pages stay in the app", () => {
  for (const path of ["/practice", "/practice?tab=portals", "/calendar", "/filings", "/startups/acme", "/founder/acme", "/auth?next=/practice", "/api/files/x", "/sharma-co/acme"]) {
    assert.deepEqual(p.classifyNavigation(O + path, O), { action: "allow" }, path);
  }
});

test("home and founder Today go to the right place", () => {
  assert.deepEqual(p.classifyNavigation(O + "/", O), { action: "redirect", url: O + "/auth" });
  assert.deepEqual(p.classifyNavigation(O + "/dashboard", O), { action: "redirect", url: O + "/practice" });
  assert.deepEqual(p.classifyNavigation(O + "/dashboard?x=1", O), { action: "redirect", url: O + "/practice" });
  // A path that merely starts with the same letters is not the founder page.
  assert.deepEqual(p.classifyNavigation(O + "/dashboards", O), { action: "allow" });
});

test("marketing pages and other sites open in the browser", () => {
  assert.equal(p.classifyNavigation(O + "/pricing", O).action, "external");
  assert.equal(p.classifyNavigation(O + "/terms", O).action, "external");
  assert.equal(p.classifyNavigation("https://www.mca.gov.in/", O).action, "external");
  assert.equal(p.classifyNavigation("https://accounts.google.com/o/oauth2", O).action, "external");
  assert.equal(p.classifyNavigation("mailto:a@b.c", O).action, "external");
});

test("dangerous schemes are blocked", () => {
  for (const u of ["file:///etc/passwd", "javascript:alert(1)", "stakethread://x", "ms-settings:", "data:text/html,hi", "garbage"]) {
    assert.deepEqual(p.classifyNavigation(u, O), { action: "block" }, u);
  }
  // Look-alike origins are other sites.
  assert.equal(p.classifyNavigation("https://stakethread.mldynamic.com.evil.io/practice", O).action, "external");
  assert.equal(p.classifyNavigation("http://stakethread.mldynamic.com/practice", O).action, "external");
});

test("deep links only ever choose a path on our origin", () => {
  assert.equal(p.deepLinkToUrl("stakethread://open/calendar", O), O + "/calendar");
  assert.equal(p.deepLinkToUrl("stakethread://calendar", O), O + "/calendar");
  assert.equal(p.deepLinkToUrl("stakethread://open/practice?tab=portals", O), O + "/practice?tab=portals");
  assert.equal(p.deepLinkToUrl("stakethread://", O), O + "/practice");
  assert.equal(p.deepLinkToUrl("stakethread://open//evil.com/x", O), O + "/evil.com/x");
  assert.equal(p.deepLinkToUrl("stakethread://open/../../etc", O), O + "/etc");
  assert.equal(p.deepLinkToUrl("stakethread://open/dashboard", O), O + "/practice");
  assert.equal(p.deepLinkToUrl("stakethread://open/pricing", O), O + "/practice");
  assert.equal(p.deepLinkToUrl("https://evil.com", O), null);
  assert.equal(p.deepLinkToUrl(42, O), null);
  for (const link of ["stakethread://open/%2F%2Fevil.com", "stakethread://evil.com@x/y", "stakethread://open/a\\b"]) {
    const url = p.deepLinkToUrl(link, O);
    assert.ok(url === null || url.startsWith(O + "/"), link + " -> " + url);
  }
});

test("deep link is found in argv", () => {
  assert.equal(p.deepLinkFromArgv(["app.exe", "--hidden", "stakethread://calendar"]), "stakethread://calendar");
  assert.equal(p.deepLinkFromArgv(["app.exe"]), null);
  assert.equal(p.deepLinkFromArgv(null), null);
});

test("firm gate", () => {
  assert.deepEqual(p.firmGate(null), { state: "signed-out" });
  assert.deepEqual(p.firmGate({ authenticated: false, user: null }), { state: "signed-out" });
  const user = { id: "u" };
  assert.deepEqual(p.firmGate({ authenticated: true, user, activeOrganisation: { id: "f", kind: "practice" }, organisations: [] }), { state: "firm" });
  assert.deepEqual(
    p.firmGate({
      authenticated: true,
      user,
      activeOrganisation: { id: "c", kind: "company" },
      organisations: [{ id: "c", kind: "company", name: "Acme" }, { id: "f", kind: "practice", name: "Sharma & Co" }],
    }),
    { state: "switch", organisationId: "f", name: "Sharma & Co" },
  );
  assert.deepEqual(p.firmGate({ authenticated: true, user, activeOrganisation: null, organisations: [{ id: "c", kind: "company" }] }), { state: "not-firm" });
});

test("notifications: unread, unseen, overdue first, capped; first run shows only due or late", () => {
  const items = [
    { id: "a", severity: "info", readAt: null, title: "A" },
    { id: "b", severity: "due", readAt: null, title: "B" },
    { id: "c", severity: "late", readAt: null, title: "C" },
    { id: "d", severity: "late", readAt: "2026-12-01", title: "D" },
    { id: "e", severity: "due", readAt: null, title: "E" },
    { id: "f", severity: "due", readAt: null, title: "F" },
  ];
  assert.deepEqual(p.pickNewNotifications(items, new Set(), {}).map((n) => n.id), ["c", "b", "e"]);
  assert.deepEqual(p.pickNewNotifications(items, new Set(["c", "b"]), { max: 5 }).map((n) => n.id), ["e", "f", "a"]);
  assert.deepEqual(p.pickNewNotifications(items, new Set(), { firstRun: true, max: 10 }).map((n) => n.id), ["c", "b", "e", "f"]);
  assert.deepEqual(p.pickNewNotifications(null, new Set()), []);
});

test("notification links stay on our origin", () => {
  assert.equal(p.notificationUrl({ url: "/calendar?item=1" }, O), O + "/calendar?item=1");
  assert.equal(p.notificationUrl({ url: "//evil.com/x" }, O), O + "/calendar");
  assert.equal(p.notificationUrl({ url: "https://evil.com" }, O), O + "/calendar");
  assert.equal(p.notificationUrl({ url: "/dashboard" }, O), O + "/practice");
  assert.equal(p.notificationUrl({}, O), O + "/calendar");
});

test("payment and signing popups", () => {
  assert.equal(p.isFlowPopup("https://api.razorpay.com/v1/checkout"), true);
  assert.equal(p.isFlowPopup("https://app.leegality.com/sign/x"), true);
  assert.equal(p.isFlowPopup("http://api.razorpay.com/"), false);
  assert.equal(p.isFlowPopup("https://razorpay.com.evil.io/"), false);
  assert.equal(p.isFlowPopup("nope"), false);
});
