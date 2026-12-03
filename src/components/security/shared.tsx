"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/primitives";

export async function call<T = Record<string, unknown>>(url: string, method = "GET", body?: unknown) {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = {} as T & { error?: string };
  try {
    json = (await res.json()) as T & { error?: string };
  } catch {
    /* empty body */
  }
  return { ok: res.ok, status: res.status, json };
}

export function Panel({ title, description, children, id }: { title: string; description?: string; children: ReactNode; id?: string }) {
  return (
    <Card className="p-5 sm:p-6 scroll-mt-24" id={id}>
      <div className="mb-5">
        <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
        {description && <p className="text-[13px] text-fg-muted mt-1">{description}</p>}
      </div>
      {children}
    </Card>
  );
}

/** A secret shown once, with a copy button. */
export function SecretBox({ value, note }: { value: string; note: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.");
    }
  };
  return (
    <div className="rounded-xl border border-line bg-surface-subtle p-3 space-y-2">
      <div className="flex items-center gap-2 min-w-0">
        <code className="flex-1 min-w-0 break-all font-mono text-[12px] text-fg select-all">{value}</code>
        <button type="button" onClick={copy} className="btn btn-secondary btn-sm shrink-0" aria-label="Copy">
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="text-xs text-fg-muted">{note}</p>
    </div>
  );
}

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "never";

export const fmtDay = (d: string | null | undefined) =>
  d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
