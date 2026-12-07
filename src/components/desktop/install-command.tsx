"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** The one-line install command with a copy button (the page's one primary action). */
export function InstallCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="surface-card flex flex-col gap-3 rounded-2xl p-3 sm:flex-row sm:items-center">
      <code className="min-w-0 flex-1 break-all px-2 py-1 font-mono text-[14px] text-fg sm:break-normal sm:whitespace-nowrap sm:overflow-x-auto">{command}</code>
      <button type="button" onClick={copy} className="btn btn-primary btn-lg shrink-0 self-start sm:self-auto">
        {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        {copied ? "Copied" : "Copy install command"}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Install command copied" : ""}
      </span>
    </div>
  );
}
