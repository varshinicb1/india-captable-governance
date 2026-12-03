import { afterEach, describe, expect, it, vi } from "vitest";
import { appBaseUrl } from "./mailer";

const forged = new Request("https://evil.example/api/auth/password", { headers: { host: "evil.example" } });

describe("appBaseUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("prefers APP_BASE_URL", () => {
    vi.stubEnv("APP_BASE_URL", "https://app.example.com/");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.example.com");
    expect(appBaseUrl(forged)).toBe("https://app.example.com");
  });

  it("falls back to the canonical site URL, never the request's Host", () => {
    vi.stubEnv("APP_BASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://stakethread.mldynamic.com");
    expect(appBaseUrl(forged)).toBe("https://stakethread.mldynamic.com");
  });
});
