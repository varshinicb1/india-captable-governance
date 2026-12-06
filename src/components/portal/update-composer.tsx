"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Megaphone, Plus, Trash2, X } from "lucide-react";
import { Button, Card, Field, Input, Textarea } from "@/components/ui/primitives";
import type { InvestorUpdate } from "@/lib/portal/updates";

const blankMetrics = () => [
  { label: "Revenue (MRR)", value: "" },
  { label: "Cash in bank", value: "" },
  { label: "Runway", value: "" },
];

/** Founders write one update; every investor of the company reads it in their portal. */
export function UpdateComposer({ slug, investors, updates }: { slug: string; investors: number; updates: InvestorUpdate[] }) {
  const router = useRouter();
  const [period, setPeriod] = useState(() => new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" }));
  const [title, setTitle] = useState("");
  const [metrics, setMetrics] = useState(blankMetrics);
  const [highlights, setHighlights] = useState("");
  const [asks, setAsks] = useState("");
  const [busy, setBusy] = useState(false);

  const publish = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/portal/${encodeURIComponent(slug)}/updates`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ period, title, highlights, asks, metrics: metrics.filter((m) => m.label.trim() && m.value.trim()) }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) return void toast.error(body.error ?? "Could not publish the update.");
      toast.success("Published. Your investors can read it in their portal now.");
      setTitle("");
      setHighlights("");
      setAsks("");
      setMetrics(blankMetrics());
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    const res = await fetch(`/api/portal/${encodeURIComponent(slug)}/updates?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) return void toast.error("Could not remove that update.");
    toast.success("Removed from the investor portal.");
    router.refresh();
  };

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <div className="space-y-1">
        <h2 className="section-title text-fg flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-fg-muted" /> Investor update
        </h2>
        <p className="text-[13px] text-fg-muted">
          {investors === 0 ? "No investors are linked yet. Link them under Investor access, then write once and each reads it in their portal." : <>Write it once; {investors === 1 ? "your 1 linked investor reads" : `all ${investors} linked investors read`} it in their investor portal.</>}
        </p>
      </div>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void publish();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
          <Field label="Period">
            <Input value={period} onChange={(e) => setPeriod(e.target.value)} maxLength={40} />
          </Field>
          <Field label="Title">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="November: first enterprise customer" />
          </Field>
        </div>
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-fg-secondary">Key numbers</p>
          {metrics.map((m, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <Input aria-label="Metric" value={m.label} maxLength={60} onChange={(e) => setMetrics((xs) => xs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <Input aria-label="Value" value={m.value} maxLength={60} placeholder="Value" onChange={(e) => setMetrics((xs) => xs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              <Button type="button" variant="ghost" size="sm" aria-label="Remove metric" onClick={() => setMetrics((xs) => xs.filter((_, j) => j !== i))}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {metrics.length < 8 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setMetrics((xs) => [...xs, { label: "", value: "" }])}>
              <Plus className="h-4 w-4" /> Add a number
            </Button>
          )}
        </div>
        <Field label="Highlights">
          <Textarea rows={4} value={highlights} onChange={(e) => setHighlights(e.target.value)} maxLength={4000} placeholder="What went well, what didn't, what's next." />
        </Field>
        <Field label="Asks" hint="Intros, hires or advice you'd like from investors.">
          <Textarea rows={2} value={asks} onChange={(e) => setAsks(e.target.value)} maxLength={2000} />
        </Field>
        <Button type="submit" disabled={busy || !title.trim() || !period.trim()}>
          {busy ? "Publishing…" : "Publish to investors"}
        </Button>
      </form>
      {updates.length > 0 && (
        <div className="border-t border-line pt-4 space-y-2">
          <p className="text-[13px] font-medium text-fg-secondary">Published</p>
          <ul className="divide-y divide-line">
            {updates.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                <span className="min-w-0 truncate text-fg">
                  {u.title} <span className="text-fg-muted">· {u.period}</span>
                </span>
                <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${u.title}`} onClick={() => void remove(u.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
