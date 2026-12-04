"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { isStandalone } from "@/lib/pwa/push-client";
import { INSTALLED_KEY, requestInstall } from "./pwa-client";
import { cn } from "@/components/ui/primitives";

/**
 * A visible "Install app" button. It opens the browser's own install prompt (Chrome, Edge, Android) or
 * the Add to Home Screen steps (iPhone, iPad, Safari). Hidden inside the installed app and after an install.
 */
export function InstallAppButton({ variant, className }: { variant: "rail" | "card" | "link" | "icon"; className?: string }) {
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const sync = () => {
      let installed = false;
      try {
        installed = localStorage.getItem(INSTALLED_KEY) === "1";
      } catch {
        /* private mode */
      }
      setHidden(isStandalone() || installed);
    };
    sync();
    window.addEventListener("appinstalled", sync);
    return () => window.removeEventListener("appinstalled", sync);
  }, []);

  if (hidden) return null;

  if (variant === "card") {
    return (
      <button
        type="button"
        onClick={requestInstall}
        className={cn("w-full flex items-center gap-3 rounded-2xl border border-line p-3 text-left hover:bg-surface-subtle cursor-pointer", className)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-11 w-11 rounded-xl shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-fg">Install the app</span>
          <span className="block text-[13px] text-fg-muted leading-snug">Open it from your home screen, with deadline alerts.</span>
        </span>
        <Download className="h-5 w-5 shrink-0 text-fg-muted" aria-hidden />
      </button>
    );
  }

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={requestInstall}
        aria-label="Install app"
        title="Install app"
        className={cn("glass inline-flex h-10 w-10 items-center justify-center rounded-full text-fg-muted hover:text-fg cursor-pointer", className)}
      >
        <Download className="h-4 w-4" aria-hidden />
      </button>
    );
  }

  if (variant === "rail") {
    return (
      <button
        type="button"
        onClick={requestInstall}
        className={cn(
          "mx-1 mb-2 flex h-10 items-center gap-3 rounded-[14px] px-3 text-[14px] font-medium text-rail-fg hover:text-rail-strong hover:bg-rail-raised/60 cursor-pointer",
          className,
        )}
      >
        <Download className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden />
        Install app
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={requestInstall}
      className={cn("inline-flex items-center gap-2 text-[14px] font-medium text-fg-secondary hover:text-fg cursor-pointer", className)}
    >
      <Download className="h-4 w-4" aria-hidden />
      Install the app on this device
    </button>
  );
}
