"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, Share, X } from "lucide-react";
import { toast } from "sonner";
import { isStandalone } from "@/lib/pwa/push-client";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "pwa-install-dismissed-at";
/** Set once the browser reports the app was installed, so install buttons hide in the browser too. */
export const INSTALLED_KEY = "pwa-installed";
const SNOOZE_MS = 14 * 86_400_000;
// Screens where an install card would get in the way.
const QUIET = ["/", "/auth", "/share", "/disclose", "/pricing", "/terms", "/privacy-policy", "/refund-policy", "/shipping-policy", "/cookie-policy", "/contact"];

function snoozed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return Date.now() - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

/** Install steps for browsers that don't offer a prompt right now. */
function manualSteps(): string {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "Open the browser menu (⋮) and tap “Install app” or “Add to Home screen”.";
  if (/Firefox\//.test(ua)) return "Firefox can't install web apps. Open this page in Chrome, Edge or Safari to install it.";
  if (/Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) return "In Safari, choose File, then “Add to Dock”.";
  return "Click the install icon at the right of the address bar, or open the browser menu and choose “Install Stakethread”.";
}

/** Opens the install prompt from anywhere (e.g. Account → Install the app). */
export function requestInstall() {
  window.dispatchEvent(new Event("pwa:install"));
}

/**
 * Registers the service worker and offers to install the app: the browser's own prompt on Chrome, Edge and
 * Android, and Share → Add to Home Screen instructions on iPhone/iPad. Dismissing hides it for two weeks.
 */
export function PwaClient({ authenticated }: { authenticated: boolean }) {
  const pathname = usePathname();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [show, setShow] = useState<"none" | "prompt" | "ios" | "manual">("none");

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production" && !process.env.NEXT_PUBLIC_ENABLE_SW) return;
    const register = () => navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferred(null);
      setShow("none");
      try {
        localStorage.setItem(INSTALLED_KEY, "1");
      } catch {
        /* private mode */
      }
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const ios =
    typeof navigator !== "undefined" &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

  // Offer it after a short while on an app screen, once per fortnight.
  useEffect(() => {
    if (!authenticated || isStandalone() || QUIET.some((p) => pathname === p || (p !== "/" && pathname.startsWith(`${p}/`)))) return;
    if (snoozed()) return;
    const t = window.setTimeout(() => {
      if (deferred) setShow("prompt");
      else if (ios) setShow("ios");
    }, 20_000);
    return () => window.clearTimeout(t);
  }, [authenticated, pathname, deferred, ios]);

  // Explicit request from a settings button: no delay, no snooze.
  useEffect(() => {
    const onAsk = () => {
      if (isStandalone()) return void toast("The app is already installed on this device.");
      if (deferred) setShow("prompt");
      else if (ios) setShow("ios");
      else setShow("manual");
    };
    window.addEventListener("pwa:install", onAsk);
    return () => window.removeEventListener("pwa:install", onAsk);
  }, [deferred, ios]);

  const dismiss = () => {
    setShow("none");
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => null);
    setDeferred(null);
    setShow("none");
  };

  if (show === "none") return null;

  return (
    <div
      role="dialog"
      aria-label="Install the app"
      className="popover-enter glass-solid no-print fixed z-[60] bottom-24 lg:bottom-6 left-3 right-3 sm:left-auto sm:right-6 sm:w-[360px] rounded-3xl p-4"
    >
      <div className="flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-12 w-12 rounded-2xl shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-fg">Install the app</p>
          {show === "prompt" ? (
            <p className="text-[12.5px] text-fg-muted mt-0.5 leading-snug">
              Open it from your dock or home screen, and get deadline alerts even when the browser is closed.
            </p>
          ) : show === "ios" ? (
            <ol className="mt-1 space-y-1 text-[13px] text-fg-secondary leading-snug list-decimal pl-4">
              <li>
                Tap <Share className="inline h-3.5 w-3.5 -mt-0.5" aria-label="Share" /> <span className="font-medium text-fg">Share</span> in the browser bar.
              </li>
              <li>
                Scroll down and tap <span className="font-medium text-fg">Add to Home Screen</span>.
              </li>
              <li>
                Tap <span className="font-medium text-fg">Add</span>. Stakethread opens from your home screen, with alerts.
              </li>
            </ol>
          ) : (
            <p className="text-[13px] text-fg-secondary mt-1 leading-snug">{manualSteps()}</p>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Not now"
          className="h-8 w-8 -mr-1 -mt-1 inline-flex items-center justify-center rounded-full text-fg-muted hover:text-fg hover:bg-surface-subtle cursor-pointer shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {show === "prompt" && (
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={dismiss} className="btn btn-secondary btn-sm">
            Not now
          </button>
          <button type="button" onClick={() => void install()} className="btn btn-go btn-sm">
            <Download className="h-3.5 w-3.5" />
            Install
          </button>
        </div>
      )}
    </div>
  );
}
