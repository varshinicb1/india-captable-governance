import { describe, expect, it } from "vitest";
import { DESKTOP_DOWNLOADS, desktopUrl, detectDesktopOs } from "./downloads";
import { RESERVED_FIRM_SLUGS } from "@/lib/client-portal/rules";

describe("desktop downloads", () => {
  it("detects the visitor's computer", () => {
    expect(detectDesktopOs("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140")).toBe("windows");
    expect(detectDesktopOs("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605")).toBe("mac");
    expect(detectDesktopOs("Mozilla/5.0 (X11; Linux x86_64) Firefox/140")).toBe("linux");
    expect(detectDesktopOs("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBeNull();
    expect(detectDesktopOs("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBeNull();
    expect(detectDesktopOs(null)).toBeNull();
  });

  it("links match the installer names electron-builder produces", () => {
    expect(DESKTOP_DOWNLOADS.map((d) => d.file)).toEqual([
      "Stakethread-Firms-Setup.exe",
      "Stakethread-Firms-mac.dmg",
      "Stakethread-Firms-linux.AppImage",
    ]);
    for (const d of DESKTOP_DOWNLOADS) expect(desktopUrl(d.file)).toMatch(/^https:\/\/github\.com\/.+\/releases\/latest\/download\//);
  });

  it("the /desktop page can't be taken as a firm portal slug", () => {
    expect(RESERVED_FIRM_SLUGS.has("desktop")).toBe(true);
  });
});
