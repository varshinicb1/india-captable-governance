import { describe, expect, it } from "vitest";
import { friendlyRedirect, isAllowedMethod, isLegacyHost, isScannerPath } from "./edge-filter";
import { installScriptPath } from "./edge-filter";

describe("edge filter", () => {
  it("blocks common scanner paths", () => {
    for (const p of [
      "/wp-login.php",
      "/wp-admin/",
      "/xmlrpc.php",
      "/.env",
      "/api/.env.production",
      "/.git/config",
      "/phpmyadmin/index.php",
      "/vendor/phpunit/src/Util/PHP/eval-stdin.php",
      "/backup.sql",
      "/actuator/health",
      "/static/.DS_Store",
    ]) {
      expect(isScannerPath(p), p).toBe(true);
    }
  });

  it("never blocks real app routes", () => {
    for (const p of [
      "/",
      "/dashboard",
      "/pricing",
      "/privacy-policy",
      "/portal",
      "/auth",
      "/api/health/live",
      "/api/stream",
      "/api/ops/hr/run-payroll",
      "/founder/acme",
      "/startups/acme",
      "/share/abc123",
      "/robots.txt",
      "/sitemap.xml",
      "/_next/static/chunks/main.js",
      "/mascot/orbit-idle.png",
    ]) {
      expect(isScannerPath(p), p).toBe(false);
    }
  });

  it("allows only the methods the app serves", () => {
    expect(isAllowedMethod("GET")).toBe(true);
    expect(isAllowedMethod("post")).toBe(true);
    expect(isAllowedMethod("TRACE")).toBe(false);
    expect(isAllowedMethod("CONNECT")).toBe(false);
  });
});

describe("isLegacyHost", () => {
  const canonical = "stakethread.mldynamic.com";
  it("redirects the pre-rename domain and workers.dev", () => {
    expect(isLegacyHost("sutraledger.mldynamic.com", canonical)).toBe(true);
    expect(isLegacyHost("india-captable-governance.cbvarshini1.workers.dev", canonical)).toBe(true);
  });
  it("leaves the canonical host and unknown hosts alone", () => {
    expect(isLegacyHost(canonical, canonical)).toBe(false);
    expect(isLegacyHost("localhost", canonical)).toBe(false);
    expect(isLegacyHost("sutraledger.mldynamic.com", "")).toBe(false);
  });
});

describe("friendlyRedirect", () => {
  it("sends common typed addresses to the real pages", () => {
    expect(friendlyRedirect("/login")).toBe("/auth");
    expect(friendlyRedirect("/Signup/")).toBe("/auth?mode=register");
    expect(friendlyRedirect("/privacy")).toBe("/privacy-policy");
    expect(friendlyRedirect("/grievance")).toBe("/contact#grievance");
  });
  it("leaves real pages and the home page alone", () => {
    expect(friendlyRedirect("/")).toBeNull();
    expect(friendlyRedirect("/auth")).toBeNull();
    expect(friendlyRedirect("/privacy-policy")).toBeNull();
    expect(friendlyRedirect("/login/extra")).toBeNull();
  });
});

describe("installScriptPath", () => {
  it("maps the installer addresses to the API route and nothing else", () => {
    expect(installScriptPath("/install.sh")).toBe("/api/desktop-install/unix");
    expect(installScriptPath("/install/windows.ps1")).toBe("/api/desktop-install/windows");
    expect(installScriptPath("/install")).toBeNull();
    expect(installScriptPath("/install.sh/x")).toBeNull();
  });
});
