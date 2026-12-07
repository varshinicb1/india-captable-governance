import type { Metadata } from "next";
import { headers } from "next/headers";
import { Download } from "lucide-react";
import { SITE } from "@/lib/site";
import { DESKTOP_DEB, DESKTOP_DOWNLOADS, desktopUrl, detectDesktopOs } from "@/lib/desktop/downloads";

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

        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
          <a href={desktopUrl(primary.file)} className="btn btn-primary btn-lg self-start">
            <Download className="h-4 w-4" aria-hidden />
            {primary.label}
          </a>
          <p className="text-[14px] text-fg-muted">{primary.note}</p>
        </div>
        <p className="mt-4 text-[14px] text-fg-secondary">
          Also for{" "}
          {others.map((d, i) => (
            <span key={d.os}>
              {i > 0 ? " and " : ""}
              <a href={desktopUrl(d.file)} className="text-fg underline underline-offset-4">
                {d.os === "mac" ? "Mac" : d.os === "windows" ? "Windows" : "Linux"}
              </a>
            </span>
          ))}
          . On Debian or Ubuntu you can use the{" "}
          <a href={desktopUrl(DESKTOP_DEB)} className="text-fg underline underline-offset-4">
            .deb package
          </a>
          .
        </p>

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
            <summary className="cursor-pointer text-[15px] font-medium text-fg">Windows says &quot;Windows protected your PC&quot;</summary>
            <p className="mt-2 text-[14px] leading-relaxed text-fg-secondary">
              The installer is not code-signed yet, so Windows SmartScreen asks first. Choose More info, then Run anyway. We will sign
              it with a code-signing certificate so this step goes away.
            </p>
          </details>
          <details className="surface-card rounded-2xl p-5">
            <summary className="cursor-pointer text-[15px] font-medium text-fg">The Mac says the app can&apos;t be opened</summary>
            <p className="mt-2 text-[14px] leading-relaxed text-fg-secondary">
              The Mac app is not notarised by Apple yet. Drag it to Applications, then Control-click it and choose Open, and Open
              again. If macOS still refuses, open System Settings, Privacy &amp; Security, and choose Open Anyway.
            </p>
          </details>
          <details className="surface-card rounded-2xl p-5">
            <summary className="cursor-pointer text-[15px] font-medium text-fg">Linux AppImage won&apos;t start</summary>
            <p className="mt-2 text-[14px] leading-relaxed text-fg-secondary">
              Make the file executable first (right-click, Properties, Allow executing, or chmod +x in a terminal). Some distributions
              also need the libfuse2 package.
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
