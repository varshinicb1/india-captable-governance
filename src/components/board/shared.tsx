"use client";

import type { ReactNode } from "react";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { wordDiff } from "@/lib/board/rules";

export async function api<T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00Z` : d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: d.length === 10 ? "UTC" : "Asia/Kolkata" }) : "—";

export const fmtDateTime = (d: string | null | undefined) =>
  d ? `${new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })} IST` : "—";

export const today = () => new Date().toISOString().slice(0, 10);

const STATUS_TONE: Record<string, string> = {
  draft: "bg-surface-subtle text-fg-secondary border-line",
  sent: "bg-due-soft text-due border-due/25",
  completed: "bg-pos-soft text-pos border-pos/25",
  passed: "bg-pos-soft text-pos border-pos/25",
  failed: "bg-late-soft text-late border-late/25",
  referred_to_meeting: "bg-due-soft text-due border-due/25",
  voided: "bg-surface-subtle text-fg-muted border-line",
  scheduled: "bg-surface-subtle text-fg-secondary border-line",
  held: "bg-due-soft text-due border-due/25",
  minutes_signed: "bg-pos-soft text-pos border-pos/25",
};
const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  sent: "Waiting",
  completed: "Signed",
  passed: "Passed",
  failed: "Not passed",
  referred_to_meeting: "To a meeting",
  voided: "Withdrawn",
  scheduled: "Scheduled",
  held: "Held",
  minutes_signed: "Minutes signed",
};

export function StatusChip({ status }: { status: string }) {
  return <span className={`chip ${STATUS_TONE[status] ?? STATUS_TONE.draft}`}>{STATUS_LABEL[status] ?? status}</span>;
}

export function CheckRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex gap-2.5">
      {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-pos mt-0.5" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-late mt-0.5" />}
      <div className="min-w-0">
        <p className="text-sm font-medium text-fg">{label}</p>
        <p className="text-xs text-fg-muted leading-relaxed">{detail}</p>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<[T, string]> }) {
  return (
    <div className="flex max-w-full overflow-x-auto [scrollbar-width:none] rounded-full border border-line p-0.5 text-xs w-fit" role="tablist">
      {items.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={`shrink-0 rounded-full px-3.5 py-1.5 font-medium cursor-pointer transition whitespace-nowrap ${value === id ? "bg-fg text-canvas" : "text-fg-secondary hover:text-fg"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Word-level redline between two versions: additions underlined in green, deletions struck in red. */
export function Redline({ before, after }: { before: string; after: string }) {
  const parts = wordDiff(before, after);
  return (
    <pre className="whitespace-pre-wrap break-words font-[inherit] text-sm leading-relaxed text-fg max-h-[60vh] overflow-y-auto rounded-xl border border-line p-4">
      {parts.map((p, i) =>
        p.kind === "same" ? (
          <span key={i}>{p.text}</span>
        ) : p.kind === "add" ? (
          <ins key={i} className="bg-pos-soft text-pos underline decoration-pos/50 no-underline-offset">
            {p.text}
          </ins>
        ) : (
          <del key={i} className="bg-late-soft text-late line-through">
            {p.text}
          </del>
        ),
      )}
    </pre>
  );
}

export function copy(text: string): Promise<void> {
  return navigator.clipboard.writeText(text);
}
