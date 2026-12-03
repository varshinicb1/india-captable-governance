import { describe, expect, it } from "vitest";
import { canAutoStartTour } from "./public-routes";

describe("canAutoStartTour", () => {
  it("starts on signed-in app pages", () => {
    expect(canAutoStartTour("/dashboard", true)).toBe(true);
    expect(canAutoStartTour("/templates", true)).toBe(true);
    expect(canAutoStartTour("/startups/acme", true)).toBe(true);
  });

  it("never starts for signed-out visitors", () => {
    expect(canAutoStartTour("/dashboard", false)).toBe(false);
    expect(canAutoStartTour("/some-missing-page", false)).toBe(false);
  });

  it("never starts on the public site, sign-in, onboarding or shared rooms", () => {
    for (const p of ["/", "/pricing", "/contact", "/switch-from-pulley", "/terms", "/auth", "/auth/reset", "/onboarding", "/share/abc"]) {
      expect(canAutoStartTour(p, true)).toBe(false);
    }
  });
});
