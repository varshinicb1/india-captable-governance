// Download links for "Stakethread for firms", the desktop app in desktop/. Installers are built by
// .github/workflows/desktop.yml and published as GitHub Releases with fixed file names (desktop/electron-builder.yml).
// If the repository goes private, move the releases somewhere public and change DESKTOP_RELEASE_BASE only.

export const DESKTOP_RELEASE_BASE = "https://github.com/varshinicb1/india-captable-governance/releases/latest/download";

export type DesktopOs = "windows" | "mac" | "linux";

export interface DesktopDownload {
  os: DesktopOs;
  label: string;
  file: string;
  note: string;
}

export const DESKTOP_DOWNLOADS: DesktopDownload[] = [
  { os: "windows", label: "Download for Windows", file: "Stakethread-Firms-Setup.exe", note: "Windows 10 and 11, 64-bit" },
  { os: "mac", label: "Download for Mac", file: "Stakethread-Firms-mac.dmg", note: "macOS 12 or later, Apple silicon and Intel" },
  { os: "linux", label: "Download for Linux", file: "Stakethread-Firms-linux.AppImage", note: "AppImage for any 64-bit distribution" },
];

/** The .deb package, offered as a second link on Linux. */
export const DESKTOP_DEB = "stakethread-firms_amd64.deb";

export function desktopUrl(file: string): string {
  return `${DESKTOP_RELEASE_BASE}/${file}`;
}

/** Best guess at the visitor's computer from the User-Agent; null for phones and unknown agents. */
export function detectDesktopOs(userAgent: string | null | undefined): DesktopOs | null {
  const ua = userAgent ?? "";
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return null;
  if (/Windows NT/i.test(ua)) return "windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "mac";
  if (/Linux|X11|CrOS/i.test(ua)) return "linux";
  return null;
}

/** One-line installers (src/app/install.sh, src/app/install/windows.ps1). They fetch the same release files. */
export const INSTALL_COMMANDS: Record<DesktopOs, { command: string; where: string; steps: string }> = {
  windows: {
    command: "irm https://stakethread.mldynamic.com/install/windows.ps1 | iex",
    where: "PowerShell",
    steps: "Press the Windows key, type PowerShell and open it. Paste this line and press Enter.",
  },
  mac: {
    command: "curl -fsSL https://stakethread.mldynamic.com/install.sh | sh",
    where: "Terminal",
    steps: "Press Cmd+Space, type Terminal and open it. Paste this line and press Return.",
  },
  linux: {
    command: "curl -fsSL https://stakethread.mldynamic.com/install.sh | sh",
    where: "a terminal",
    steps: "Open a terminal, paste this line and press Enter. No sudo needed.",
  },
};
