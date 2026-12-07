import { describe, expect, it } from "vitest";
import { INSTALL_COMMANDS } from "./downloads";
import { UNIX_INSTALLER } from "./install-unix.sh";
import { WINDOWS_INSTALLER } from "./install-windows.ps1";
import { isPublicApi } from "@/proxy";

describe("desktop one-line installers", () => {
  it("points every command at a served script address", () => {
    expect(INSTALL_COMMANDS.windows.command).toBe("irm https://stakethread.mldynamic.com/install/windows.ps1 | iex");
    expect(INSTALL_COMMANDS.mac.command).toBe("curl -fsSL https://stakethread.mldynamic.com/install.sh | sh");
    expect(INSTALL_COMMANDS.linux.command).toBe(INSTALL_COMMANDS.mac.command);
    expect(isPublicApi("/api/desktop-install/unix")).toBe(true);
  });

  it("checks the published SHA-512 before installing", () => {
    expect(WINDOWS_INSTALLER).toContain("latest.yml");
    expect(WINDOWS_INSTALLER).toMatch(/SHA512\]::Create/);
    expect(WINDOWS_INSTALLER).toMatch(/\$actual -ne \$expected/);
    expect(UNIX_INSTALLER).toContain("latest-mac.yml");
    expect(UNIX_INSTALLER).toContain("latest-linux.yml");
    expect(UNIX_INSTALLER).toMatch(/sha512_b64 .*= "\$EXPECTED"/);
  });

  it("installs per user and never asks for admin rights", () => {
    expect(UNIX_INSTALLER).not.toMatch(/\bsudo\s+(?!apt)/);
    expect(WINDOWS_INSTALLER).not.toMatch(/RunAs|Verb/);
    expect(UNIX_INSTALLER.startsWith("#!/bin/sh\n")).toBe(true);
  });
});
