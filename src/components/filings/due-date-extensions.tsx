"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, Trash2 } from "lucide-react";
import { extendableDeadlines } from "@/lib/filings/statutory-calendar";
import { Badge, Button, Card, Field, Input, Select } from "@/components/ui/primitives";

interface Override {
  id: string;
  scope: "platform" | "firm";
  calendarKey: string;
  dueDate: string;
  reference: string;
  createdBy: string;
}

const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const shift = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export function DueDateExtensions({ initial, platformAdmin: initialAdmin }: { initial: Override[]; platformAdmin: boolean }) {
  const [overrides, setOverrides] = useState<Override[] | null>(initial);
  const [platformAdmin, setPlatformAdmin] = useState(initialAdmin);
  const [error, setError] = useState<string | null>(null);
  const deadlines = useMemo(() => extendableDeadlines(shift(-120), shift(420)).filter((d) => !d.key.startsWith("tds-pay") && !d.key.startsWith("gstr") && !d.key.startsWith("epf")), []);
  const [key, setKey] = useState("");
  const [date, setDate] = useState("");
  const [reference, setReference] = useState("");
  const [scope, setScope] = useState<"firm" | "platform">("firm");
  const [busy, setBusy] = useState(false);
  const titleOf = (k: string) => deadlines.find((d) => d.key === k)?.title ?? k;

  async function load() {
    const res = await fetch("/api/filings/extensions", { cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as { overrides?: Override[]; platformAdmin?: boolean; error?: string };
    if (!res.ok) return setError(json.error ?? "Couldn't load extensions");
    setOverrides(json.overrides ?? []);
    setPlatformAdmin(Boolean(json.platformAdmin));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/filings/extensions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scope, calendarKey: key, dueDate: date, reference }),
      });
      const json = (await res.json().catch(() => ({}))) as { moved?: number; error?: string };
      if (!res.ok) return void toast.error(json.error ?? "Couldn't save");
      toast.success(`Extended. ${json.moved ?? 0} calendar entr${json.moved === 1 ? "y" : "ies"} moved.`);
      setKey("");
      setDate("");
      setReference("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function remove(o: Override) {
    const res = await fetch(`/api/filings/extensions?id=${o.id}&scope=${o.scope}`, { method: "DELETE" });
    if (!res.ok) return void toast.error("Couldn't remove it");
    toast.success("Removed; the standard date is back");
    await load();
  }

  return (
    <div className="page space-y-8 max-w-4xl">
      <div className="space-y-2">
        <Link href="/filings" className="inline-flex items-center gap-1.5 text-xs text-fg-muted hover:text-fg">
          <ArrowLeft className="h-3.5 w-3.5" /> Filing queue
        </Link>
        <h1 className="page-title text-fg">Due-date extensions</h1>
        <p className="text-sm text-fg-muted">
          When the MCA or CBDT extends a due date by circular, set it once here. Every company&apos;s auto-filled calendar moves, and late fees are counted from the new date.
          Entries already marked filed keep their dates.
        </p>
      </div>
      {error && <Card className="p-4 text-sm text-due">{error}</Card>}
      <Card className="p-4 sm:p-6">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Deadline">
              <Select required value={key} onChange={(e) => setKey(e.target.value)}>
                <option value="">Choose a deadline</option>
                {deadlines.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.title} · {fmt(d.dueDate)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="New due date">
            <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Circular or notification" hint="For example: MCA General Circular 05/2026">
            <Input value={reference} maxLength={160} onChange={(e) => setReference(e.target.value)} />
          </Field>
          {platformAdmin && (
            <Field label="Applies to">
              <Select value={scope} onChange={(e) => setScope(e.target.value as "firm" | "platform")}>
                <option value="firm">My organisation&apos;s companies</option>
                <option value="platform">Every company on Stakethread</option>
              </Select>
            </Field>
          )}
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" disabled={busy || !key || !date}>
              {busy ? "Saving…" : "Extend the date"}
            </Button>
          </div>
        </form>
      </Card>
      <div className="space-y-2">
        <h2 className="text-base font-semibold text-fg">Active extensions</h2>
        {overrides === null && !error && <p className="text-sm text-fg-muted">Loading…</p>}
        {overrides?.length === 0 && <p className="text-sm text-fg-muted">None yet.</p>}
        {overrides?.map((o) => (
          <Card key={o.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-fg break-words">{titleOf(o.calendarKey)}</span>
                <Badge tone={o.scope === "platform" ? "violet" : "neutral"}>{o.scope === "platform" ? "Everyone" : "My organisation"}</Badge>
              </div>
              <div className="text-xs text-fg-muted">
                Due {fmt(o.dueDate)}
                {o.reference ? ` · ${o.reference}` : ""} · set by {o.createdBy}
              </div>
            </div>
            {(o.scope === "firm" || platformAdmin) && (
              <Button variant="ghost" size="sm" onClick={() => remove(o)} aria-label="Remove extension">
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
