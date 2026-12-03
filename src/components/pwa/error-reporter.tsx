"use client";

import { useEffect } from "react";

const MAX_PER_PAGE = 5;

/** Sends a browser error to /api/client-error so it shows up in the Worker logs. No user data. */
export function reportClientError(kind: string, message: string, extra: { stack?: string; digest?: string } = {}) {
  try {
    const body = JSON.stringify({
      kind,
      message: message.slice(0, 300),
      stack: extra.stack?.slice(0, 1200),
      digest: extra.digest,
      // Path only: query strings can carry tokens or names.
      path: window.location.pathname.slice(0, 200),
      release: process.env.NEXT_PUBLIC_RELEASE ?? "",
    });
    if (!navigator.sendBeacon?.("/api/client-error", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/client-error", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // Reporting must never break the page.
  }
}

/** Free error monitoring: uncaught errors and rejected promises, deduplicated, at most 5 per page load. */
export function ErrorReporter() {
  useEffect(() => {
    const seen = new Set<string>();
    const send = (kind: string, message: string, stack?: string) => {
      if (seen.size >= MAX_PER_PAGE || seen.has(message)) return;
      // Browser extensions and cross-origin scripts produce noise we cannot fix.
      if (!message || message === "Script error." || /extension:\/\//.test(stack ?? "")) return;
      seen.add(message);
      reportClientError(kind, message, { stack });
    };
    const onError = (e: ErrorEvent) => send("error", e.message, e.error instanceof Error ? e.error.stack : undefined);
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason;
      send("unhandledrejection", r instanceof Error ? r.message : String(r), r instanceof Error ? r.stack : undefined);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
