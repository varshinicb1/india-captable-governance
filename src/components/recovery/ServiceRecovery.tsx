"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, LifeBuoy, RefreshCw, ShieldCheck } from "lucide-react";

interface ServiceRecoveryProps {
  mode: "error" | "not-found";
  productName: string;
  digest?: string;
  onRetry?: () => void;
}

/**
 * Service Recovery Paradox UI:
 * Treats failures, 404s, and unexpected runtime errors with the exact same calm craft
 * and reassurance as primary product surfaces.
 */
export function ServiceRecovery({ mode, productName, digest, onRetry }: ServiceRecoveryProps) {
  const [copied, setCopied] = React.useState(false);
  const [refCode] = React.useState(
    () => digest || `MLDS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
  );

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
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Your workspace data is safe
          </span>
          <span className="font-mono text-[11px] text-zinc-400">
            {mode === "not-found" ? "404" : "500"}
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            {mode === "not-found"
              ? "We couldn't find that page."
              : "Something interrupted this view."}
          </h1>
          <p className="text-sm leading-relaxed text-fg-secondary">
            {mode === "not-found"
              ? `The link you followed may have moved or been archived in ${productName}. Nothing in your account was changed.`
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
            Return to workspace
          </Link>
          <Link
            href="/contact"
            className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-xs font-medium text-fg-muted hover:text-zinc-900 dark:hover:text-white transition"
          >
            <LifeBuoy className="h-3.5 w-3.5" />
            Support
          </Link>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-4 text-[11px] text-fg-muted">
          <span className="font-mono">Ref: {refCode}</span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 font-medium text-fg-secondary hover:underline cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied reference" : "Copy reference"}
          </button>
        </div>
      </div>
    </div>
  );
}
