"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, LifeBuoy, RefreshCw, ShieldCheck } from "lucide-react";
import { OrbitMascot } from "@/components/brand/OrbitMascot";

interface ServiceRecoveryProps {
  mode: "error" | "not-found";
  productName: string;
  digest?: string;
  onRetry?: () => void;
}

const noopSubscribe = () => () => {};
let sessionRef: string | null = null;
function getClientRef() {
  sessionRef ??= `MLDS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  return sessionRef;
}

/**
 * Service Recovery Paradox UI:
 * Treats failures, 404s, and unexpected runtime errors with the exact same calm craft
 * and reassurance as primary product surfaces.
 */
export function ServiceRecovery({ mode, productName, digest, onRetry }: ServiceRecoveryProps) {
  const [copied, setCopied] = React.useState(false);
  // Made on the client only: a random value in the server HTML would never match on hydration.
  const clientRef = React.useSyncExternalStore(noopSubscribe, getClientRef, () => "");
  const refCode = digest || clientRef;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${productName} Diagnostic Ref: ${refCode}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore clipboard errors */
    }
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl items-center justify-center px-4 py-16">
      <div className="w-full rounded-3xl border border-line bg-surface p-8 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.16)] space-y-6">
        {/* A crash gets the reassurance; a mistyped link doesn't need it (and a visitor has no workspace). */}
        {mode !== "not-found" && (
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full border border-pos/25 bg-pos/10 px-3 py-1 text-xs font-medium text-pos dark:text-pos">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              Your workspace data is safe
            </span>
            <span className="text-xs text-fg-faint">Error 500</span>
          </div>
        )}

        <div className="flex justify-center">
          {/* Dhaagu owns the bad news: a lost page gets a puzzled look, a crash gets the facepalm. */}
          <OrbitMascot look={mode === "not-found" ? "think" : "facepalm"} size={132} ariaLabel="Dhaagu, the Stakethread mascot" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            {mode === "not-found"
              ? "We couldn't find that page."
              : "Something interrupted this view."}
          </h1>
          <p className="text-sm leading-relaxed text-fg-secondary">
            {mode === "not-found"
              ? `The link may be mistyped, or the page has moved. Dhaagu checked twice.`
              : `A temporary glitch occurred while rendering ${productName}. No data was lost and no billing actions were triggered.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="btn btn-primary btn-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try again
            </button>
          )}
          <Link
            href="/"
            className="btn btn-secondary btn-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Go back home
          </Link>
          <Link
            href="/contact"
            className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-xs font-medium text-fg-muted hover:text-fg transition"
          >
            <LifeBuoy className="h-3.5 w-3.5" />
            Support
          </Link>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-4 text-xs text-fg-muted">
          <span className="font-mono">Ref: {refCode || "…"}</span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 font-medium text-fg-secondary hover:underline cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-pos" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied reference" : "Copy reference"}
          </button>
        </div>
      </div>
    </div>
  );
}
