"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Activity, CheckCircle2, Circle, ClipboardCheck, MessageCircleQuestion } from "lucide-react";
import { Badge, Button, Card, Textarea } from "@/components/ui/primitives";
import type { DdIndex } from "@/lib/dataroom/dd-index";
import type { DataRoomQuestion, LinkAnalytics } from "@/lib/dataroom/store";

interface LinkLite {
  id: string;
  recipientLabel: string;
  state: string;
}

interface Insights {
  analytics: Record<string, LinkAnalytics>;
  questions: DataRoomQuestion[];
  allowDownload: Record<string, boolean>;
  ddIndex: DdIndex;
}

export function fmtDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}

function ago(isoStr: string | null): string {
  if (!isoStr) return "Not opened yet";
  const diff = Date.now() - new Date(isoStr).getTime();
  if (diff < 60_000) return "Just now";
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)} min ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)} h ago`;
  return new Date(isoStr).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Hook used by the data-room tab: activity, Q&A and download settings for this company's links. */
export function useDataRoomInsights(slug: string) {
  const [data, setData] = useState<Insights | null>(null);
  const reload = useCallback(async () => {
    const res = await fetch(`/api/startups/${slug}/dataroom`);
    if (res.ok) setData((await res.json()) as Insights);
  }, [slug]);
  useEffect(() => {
    let live = true;
    fetch(`/api/startups/${slug}/dataroom`)
      .then((res) => (res.ok ? (res.json() as Promise<Insights>) : null))
      .then((j) => {
        if (live && j) setData(j);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [slug]);
  return { data, reload };
}

/** One-line activity summary shown under each share link, plus its download switch. */
export function LinkActivityRow({
  slug,
  linkId,
  analytics,
  allowDownload,
  onChanged,
}: {
  slug: string;
  linkId: string;
  analytics?: LinkAnalytics;
  allowDownload: boolean;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/startups/${slug}/dataroom`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "downloads", linkId, allowDownload: !allowDownload }),
      });
      if (!res.ok) throw new Error("Could not change downloads for this link.");
      toast.success(allowDownload ? "Downloads turned off. The recipient can still view files." : "Downloads turned on.");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };
  const a = analytics;
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
        <span className="inline-flex items-center gap-1">
          <Activity className="h-3.5 w-3.5" />
          {a && a.visits > 0 ? `${a.visits} visit${a.visits === 1 ? "" : "s"} · ${fmtDuration(a.totalSeconds)} · last seen ${ago(a.lastSeenAt)}` : "Not opened yet"}
        </span>
        {a && (a.views > 0 || a.downloads > 0) && (
          <button type="button" className="underline underline-offset-2 hover:text-fg cursor-pointer" onClick={() => setOpen((o) => !o)}>
            {a.views} view{a.views === 1 ? "" : "s"}, {a.downloads} download{a.downloads === 1 ? "" : "s"}
          </button>
        )}
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={allowDownload} disabled={busy} onChange={toggle} className="accent-[var(--color-accent,currentColor)]" />
          Allow downloads
        </label>
      </div>
      {open && a && (
        <ul className="text-xs text-fg-muted space-y-0.5 pl-5 list-disc">
          {a.files.slice(0, 10).map((f) => (
            <li key={f.fileId} className="break-words">
              {f.fileName}: {f.views} view{f.views === 1 ? "" : "s"}, {f.downloads} download{f.downloads === 1 ? "" : "s"}, last {ago(f.lastAt)}
            </li>
          ))}
          {a.devices.length > 0 && <li>Devices: {a.devices.join(", ")}</li>}
        </ul>
      )}
    </div>
  );
}

/** Questions from every recipient, newest first, with an answer box. */
export function QuestionsInbox({ slug, questions, links, onChanged }: { slug: string; questions: DataRoomQuestion[]; links: LinkLite[]; onChanged: () => void }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const linkName = new Map(links.map((l) => [l.id, l.recipientLabel]));
  const open = questions.filter((q) => !q.answer).length;

  const answer = async (id: string) => {
    setBusy(id);
    try {
      const res = await fetch(`/api/startups/${slug}/dataroom`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "answer", questionId: id, answer: (drafts[id] ?? "").trim() }),
      });
      const j = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? "Could not save the answer.");
      toast.success("Answer sent. The recipient sees it on their link.");
      setDrafts((d) => ({ ...d, [id]: "" }));
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the answer.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="px-6 py-4 border-b border-line flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold tracking-tight flex items-center gap-2">
          <MessageCircleQuestion className="h-4 w-4 text-accent" />
          Questions from recipients
        </h4>
        <Badge tone={open > 0 ? "amber" : "neutral"}>{open} waiting</Badge>
      </div>
      {questions.length === 0 ? (
        <p className="px-6 py-6 text-xs text-fg-muted">
          No questions yet. Anyone with an active link can ask about a document; each recipient only sees their own questions.
        </p>
      ) : (
        <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {questions.map((q) => (
            <li key={q.id} className="px-6 py-4 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                <strong className="text-fg-secondary">{linkName.get(q.linkId) ?? q.asker}</strong>
                <span>{new Date(q.createdAt).toLocaleString("en-IN")}</span>
                {q.fileName && <Badge tone="neutral">{q.fileName}</Badge>}
              </div>
              <p className="text-sm whitespace-pre-wrap break-words">{q.question}</p>
              {q.answer ? (
                <div className="rounded-xl bg-surface-subtle px-3 py-2">
                  <p className="text-xs font-semibold text-fg-secondary">Answered by {q.answeredBy}</p>
                  <p className="text-sm whitespace-pre-wrap break-words mt-1">{q.answer}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <Textarea
                    rows={2}
                    value={drafts[q.id] ?? ""}
                    onChange={(e) => setDrafts((d) => ({ ...d, [q.id]: e.target.value }))}
                    placeholder="Write an answer"
                    aria-label="Answer"
                    maxLength={4000}
                  />
                  <Button size="sm" disabled={busy === q.id || !(drafts[q.id] ?? "").trim()} onClick={() => answer(q.id)}>
                    {busy === q.id ? "Sending…" : "Send answer"}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Standard Indian due-diligence checklist, ticked from the vault and the company's own records. */
export function DdIndexCard({ index }: { index: DdIndex }) {
  const sections = [...new Set(index.lines.map((l) => l.section))];
  return (
    <Card className="overflow-hidden">
      <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold tracking-tight flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-accent" />
            Due-diligence index
          </h4>
          <p className="text-xs text-fg-muted mt-0.5">
            What investors&apos; lawyers usually ask for. Ticks come from your file vault and the records Stakethread keeps.
          </p>
        </div>
        <Badge tone={index.pct >= 80 ? "emerald" : "neutral"}>
          {index.covered} of {index.total} ready
        </Badge>
      </div>
      <div className="h-1.5 bg-surface-subtle">
        <div className="h-full bg-accent transition-all" style={{ width: `${index.pct}%` }} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 px-6 py-5">
        {sections.map((section) => (
          <div key={section} className="space-y-2 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-fg-muted">{section}</p>
            <ul className="space-y-1.5">
              {index.lines
                .filter((l) => l.section === section)
                .map((l) => (
                  <li key={l.id} className="flex items-start gap-2 text-xs min-w-0">
                    {l.source === "missing" ? (
                      <Circle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-fg-faint" aria-label="Missing" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0 text-accent" aria-label="Ready" />
                    )}
                    <div className="min-w-0">
                      <p className={l.source === "missing" ? "text-fg-secondary" : "text-fg font-medium"}>{l.label}</p>
                      <p className="text-fg-muted break-words">
                        {l.source === "vault"
                          ? l.files.map((f) => f.name).join(", ")
                          : l.source === "app"
                            ? l.note
                            : l.hint}
                      </p>
                    </div>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  );
}

