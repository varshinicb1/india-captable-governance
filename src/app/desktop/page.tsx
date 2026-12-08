import type { Metadata } from "next";
import { headers } from "next/headers";
import { SITE } from "@/lib/site";
import { InstallCommand } from "@/components/desktop/install-command";
import { DESKTOP_DEB, DESKTOP_DOWNLOADS, INSTALL_COMMANDS, desktopUrl, detectDesktopOs } from "@/lib/desktop/downloads";

export const metadata: Metadata = {
  title: "Desktop app for CA and CS firms",
  alternates: { canonical: "/desktop" },
  description: `${SITE.name} for firms on Windows, Mac and Linux: your clients, deadlines, filings and client portals in their own window, with deadline alerts on your desktop.`,
};

// Reads the User-Agent to put the right installer first.
export const dynamic = "force-dynamic";

const ENTRIES = [
  {
    title: "Only your firm's work",
    body: "Opens straight to your clients, with deadlines, filings, drafting, certificates and client portals one click away. Founder screens stay out of the way.",
  },
  {
    title: "Deadline alerts on your desktop",
    body: "Overdue and due-soon filings across all your clients pop up as desktop notifications, even with the window closed. The app checks every five minutes while it runs.",
  },
  {
    title: "Tray and keyboard shortcuts",
    body: "It lives in the tray. Ctrl+1 opens Clients, Ctrl+2 Deadlines, Ctrl+3 Filings (Cmd on a Mac). You can have it open when you sign in to your computer.",
  },
  {
    title: "Links that open the app",
    body: "Links starting with stakethread:// open the right page in the app, for example stakethread://calendar.",
  },
  {
    title: "Keeps itself up to date",
    body: "On Windows and Linux a new version downloads in the background and installs when you quit. On a Mac, download the new version from this page for now.",
  },
  {
    title: "Same sign-in, same security",
    body: "It is the same Stakethread you use in the browser: your password, two-step sign-in, staff permissions and audit trail all apply. Your clients' data stays on our servers, not on the computer, so it needs the internet.",
  },
];

export default async function DesktopPage() {
  const os = detectDesktopOs((await headers()).get("user-agent"));
  const primary = DESKTOP_DOWNLOADS.find((d) => d.os === os) ?? DESKTOP_DOWNLOADS[0]!;
  const others = DESKTOP_DOWNLOADS.filter((d) => d !== primary);
  const install = INSTALL_COMMANDS[primary.os];
  const osName = (o: string) => (o === "mac" ? "Mac" : o === "windows" ? "Windows" : "Linux");

  return (
    <div className="ledger-paper">
      <div className="mx-auto max-w-4xl px-5 py-14 sm:px-8 sm:py-20">
        <h1 className="font-editorial text-[36px] leading-[1.05] text-fg sm:text-[48px]">
          {SITE.name} for firms, on your desktop.
        </h1>
        <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-fg-secondary">
          A desktop app for CA and CS firms. Every client&apos;s registers, filings and deadlines in one window, with alerts before
          anything is late. Sign in with your firm account.
        </p>

        <div className="mt-8 max-w-3xl">
          <h2 className="text-[16px] font-semibold text-fg">Install on {osName(primary.os)} in one step</h2>
          <p className="mt-1 text-[14px] leading-relaxed text-fg-secondary">
            {install.steps} It downloads the app, checks it against the published checksum, installs it for you only (no admin
            rights) and opens it.
          </p>
          <div className="mt-4">
            <InstallCommand command={install.command} />
          </div>
          <p className="mt-4 text-[14px] text-fg-secondary">
            Prefer a normal download?{" "}
            <a href={desktopUrl(primary.file)} className="text-fg underline underline-offset-4">
              {primary.label}
            </a>{" "}
            ({primary.note}). Also for{" "}
            {others.map((d, i) => (
              <span key={d.os}>
                {i > 0 ? " and " : ""}
                <a href={desktopUrl(d.file)} className="text-fg underline underline-offset-4">
                  {osName(d.os)}
                </a>
              </span>
            ))}
            , or the{" "}
            <a href={desktopUrl(DESKTOP_DEB)} className="text-fg underline underline-offset-4">
              .deb package
            </a>{" "}
            for Debian and Ubuntu.
          </p>
        </div>

        <section className="surface-card mt-14 rounded-2xl" aria-labelledby="what-it-does">
          <h2 id="what-it-does" className="section-title px-6 pt-6 sm:px-8">
            What the desktop app does
          </h2>
          <ol className="mt-3">
            {ENTRIES.map((e, i) => (
              <li key={e.title} className="flex gap-4 border-t border-line px-6 py-4 sm:px-8">
                <span className="font-num w-6 shrink-0 pt-0.5 text-[13px] text-fg-muted">{String(i + 1).padStart(2, "0")}</span>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold text-fg">{e.title}</h3>
                  <p className="mt-1 text-[14px] leading-relaxed text-fg-secondary">{e.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-10 space-y-3" aria-labelledby="install-help">
          <h2 id="install-help" className="section-title">
            Installing
          </h2>
          <details className="surface-card rounded-2xl p-5">
            <summary className="cursor-pointer text-[15px] font-medium text-fg">The install command on another computer</summary>
            <div className="mt-2 space-y-2 text-[14px] leading-relaxed text-fg-secondary">
              {DESKTOP_DOWNLOADS.map((d) => (
                <p key={d.os}>
                  {osName(d.os)}, in {INSTALL_COMMANDS[d.os].where}:{" "}
                  <code className="break-all font-mono text-[13px] text-fg">{INSTALL_COMMANDS[d.os].command}</code>
                </p>
              ))}
              <p>
                Run the same command again any time to reinstall. Windows and Linux also update themselves in the background.
              </p>
            </div>
          </details>
          <details className="surface-card rounded-2xl p-5">
            <summary className="cursor-pointer text-[15px] font-medium text-fg">Why a command, and is it safe?</summary>
            <p className="mt-2 text-[14px] leading-relaxed text-fg-secondary">
              The installers are not code-signed yet. A file downloaded in a browser gets a warning from Windows or macOS until it
              is signed; the command downloads the same file from our GitHub releases, refuses it if the checksum does not
              match, and installs it for your user only. You can read the script first:{" "}
              <a href="/install/windows.ps1" className="text-fg underline underline-offset-4">
                Windows
              </a>{" "}
              or{" "}
              <a href="/install.sh" className="text-fg underline underline-offset-4">
                Mac and Linux
              </a>
              . Office computers whose IT team blocks unknown apps will still block it; ask them to allow it.
            </p>
          </details>
          <details className="surface-card rounded-2xl p-5">
            <summary className="cursor-pointer text-[15px] font-medium text-fg">I downloaded the file and got a warning</summary>
            <p className="mt-2 text-[14px] leading-relaxed text-fg-secondary">
              On Windows choose More info, then Run anyway. On a Mac, Control-click the app in Applications and choose Open, or
              open System Settings, Privacy &amp; Security, and choose Open Anyway. Linux AppImages need to be made executable
              and may need the libfuse2 package. The install command above avoids these steps.
            </p>
          </details>
          <details className="surface-card rounded-2xl p-5">
            <summary className="cursor-pointer text-[15px] font-medium text-fg">Install from the browser instead</summary>
            <p className="mt-2 text-[14px] leading-relaxed text-fg-secondary">
              In Chrome or Edge, sign in to {SITE.name} and choose Install app in the menu (or the install icon in the address
              bar). It opens in its own window with no warning at all. It is the full website rather than this firm app, so
              there is no tray icon and alerts arrive as browser notifications.
            </p>
          </details>
          <details className="surface-card rounded-2xl p-5">
            <summary className="cursor-pointer text-[15px] font-medium text-fg">I run a company, not a firm</summary>
            <p className="mt-2 text-[14px] leading-relaxed text-fg-secondary">
              The desktop app is for CA and CS firms. Companies can install {SITE.name} from the browser instead: sign in and choose
              Install app.
            </p>
          </details>
        </section>
      </div>
    </div>
  );
}
