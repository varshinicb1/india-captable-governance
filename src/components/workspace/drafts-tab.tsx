"use client";

import { useState } from "react";
import { Check, Copy, Download, FileText, Printer, ShieldAlert, Sparkles, Trash2 } from "lucide-react";
import { DRAFT_STATUS_META, DRAFT_TYPES, type DraftStatus, type DraftType } from "@/lib/drafts";
import type { DraftRow, StartupRow } from "@/lib/queries";
import { Badge, Button, Card, Field, Input, NoticeBanner, Select, Textarea } from "@/components/ui/primitives";

interface Props {
  startup: StartupRow;
  drafts: DraftRow[];
  aiProvider: string | null;
  onRefresh: () => Promise<void>;
}

export function DraftsTab({ startup, drafts, aiProvider, onRefresh }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(drafts[0]?.id ?? null);
  const [draftType, setDraftType] = useState<DraftType>("board_notice");
  const [meetingDate, setMeetingDate] = useState("2026-12-18");
  const [meetingTime, setMeetingTime] = useState("11:00 IST");
  const [venue, setVenue] = useState(`Registered Office, ${startup.city}, ${startup.state} / Video Conference`);
  const [chair, setChair] = useState(startup.founderName);
  const [agenda, setAgenda] = useState(
    "Consider valuation report and funding terms\nApprove offer & private placement of CCPS (PAS-4 / PAS-5)\nApprove authorised share capital increase recommendation (SH-7)",
  );
  const [instrument, setInstrument] = useState("Series A CCPS");
  const [sharesOrAmount, setSharesOrAmount] = useState("1,000,000 shares (₹10 Cr)");
  const [allottee, setAllottee] = useState("Deccan Growth Ventures (synthetic)");
  const [issuePrice, setIssuePrice] = useState("₹100.00 (FV ₹10 + Premium ₹90)");
  const [signatory, setSignatory] = useState(`${startup.founderName}, Director`);
  const [resolutionKind, setResolutionKind] = useState<"Special" | "Ordinary">("Special");
  const [useAiPolish, setUseAiPolish] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; msg: string } | null>(null);

  const activeDraft = drafts.find((d) => d.id === selectedId) ?? drafts[0] ?? null;

  const [reviewerName, setReviewerName] = useState(activeDraft?.reviewer ?? "");
  const [reviewNotes, setReviewNotes] = useState(activeDraft?.reviewNotes ?? "");

  const selectDraft = (d: DraftRow) => {
    setSelectedId(d.id);
    setReviewerName(d.reviewer ?? "");
    setReviewNotes(d.reviewNotes ?? "");
    setFeedback(null);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/startups/${startup.slug}/drafts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: draftType,
          useAiPolish,
          inputs: {
            companyName: startup.name,
            cin: startup.cin,
            meetingDate,
            meetingTime,
            venue,
            chair,
            agenda,
            instrument,
            sharesOrAmount,
            allottee,
            issuePrice,
            signatory,
            resolutionKind,
          },
        }),
      });
      const json = (await res.json()) as { draft?: DraftRow; error?: string };
      if (!res.ok || !json.draft) throw new Error(json.error ?? "Failed to generate draft");
      await onRefresh();
      selectDraft(json.draft);
      setFeedback({ tone: "ok", msg: `Draft "${json.draft.title}" created (${json.draft.generator}).` });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Generation failed" });
    } finally {
      setGenerating(false);
    }
  };

  const updateStatus = async (status: DraftStatus) => {
    if (!activeDraft) return;
    setUpdating(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/drafts/${activeDraft.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          status,
          reviewer: reviewerName.trim() || null,
          reviewNotes: reviewNotes.trim() || null,
        }),
      });
      const json = (await res.json()) as { draft?: DraftRow; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Update failed");
      await onRefresh();
      setFeedback({ tone: "ok", msg: `Draft status updated to "${DRAFT_STATUS_META[status].label}".` });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Status update failed" });
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this secretarial draft?")) return;
    setUpdating(true);
    try {
      const res = await fetch(`/api/drafts/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete draft");
      await onRefresh();
      setSelectedId(null);
      setFeedback({ tone: "ok", msg: "Draft deleted." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Delete failed" });
    } finally {
      setUpdating(false);
    }
  };

  const handleCopy = async () => {
    if (!activeDraft) return;
    await navigator.clipboard.writeText(activeDraft.body);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!activeDraft) return;
    const blob = new Blob([activeDraft.body], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${startup.slug}-${activeDraft.type}-DRAFT.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      <NoticeBanner tone="amber" title="Mandatory Qualified CA / CS / Legal Human Review — Drafts Only (Not Legal Advice)" className="no-print">
        Outputs are unexecuted drafts generated from structured inputs. Nothing here constitutes legal or tax advice, and this workspace <strong>never</strong> executes meetings, passes resolutions, allots securities, or submits MCA (PAS-3, MGT-14, SH-7, SH-4) or RBI/FEMA filings.
      </NoticeBanner>

      {feedback && (
        <div
          className={`no-print rounded-2xl px-4 py-2.5 text-xs font-medium border ${
            feedback.tone === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-200"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Structured Draft Generator */}
        <Card className="lg:col-span-5 p-5 space-y-4 no-print">
          <div>
            <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
              Generate Secretarial Draft
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Turn structured corporate inputs into a reviewable Companies Act, 2013 / SS-1 draft pack.
            </p>
          </div>

          <form onSubmit={handleGenerate} className="space-y-3.5">
            <Field label="Draft Document Type">
              <Select value={draftType} onChange={(e) => setDraftType(e.target.value as DraftType)}>
                {DRAFT_TYPES.map((dt) => (
                  <option key={dt.value} value={dt.value}>
                    {dt.label} ({dt.forms})
                  </option>
                ))}
              </Select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Meeting Date">
                <Input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} />
              </Field>
              <Field label="Time (IST)">
                <Input value={meetingTime} onChange={(e) => setMeetingTime(e.target.value)} />
              </Field>
            </div>

            <Field label="Venue / Video-Conference Details">
              <Input value={venue} onChange={(e) => setVenue(e.target.value)} />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Proposed Chairperson">
                <Input value={chair} onChange={(e) => setChair(e.target.value)} />
              </Field>
              <Field label="Authorised Signatory">
                <Input value={signatory} onChange={(e) => setSignatory(e.target.value)} />
              </Field>
            </div>

            {draftType === "shareholder_resolution" && (
              <Field label="Resolution Type">
                <Select value={resolutionKind} onChange={(e) => setResolutionKind(e.target.value as "Special" | "Ordinary")}>
                  <option value="Special">Special Resolution (75% majority · MGT-14)</option>
                  <option value="Ordinary">Ordinary Resolution (simple majority)</option>
                </Select>
              </Field>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Instrument / Action">
                <Input value={instrument} onChange={(e) => setInstrument(e.target.value)} />
              </Field>
              <Field label="Quantity / Amount">
                <Input value={sharesOrAmount} onChange={(e) => setSharesOrAmount(e.target.value)} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Allottee / Counterparty">
                <Input value={allottee} onChange={(e) => setAllottee(e.target.value)} />
              </Field>
              <Field label="Issue / Transfer Price">
                <Input value={issuePrice} onChange={(e) => setIssuePrice(e.target.value)} />
              </Field>
            </div>

            <Field label="Agenda Items (one per line)">
              <Textarea rows={3} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
            </Field>

            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/80 dark:border-zinc-800 p-3 flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAiPolish}
                  disabled={!aiProvider}
                  onChange={(e) => setUseAiPolish(e.target.checked)}
                  className="rounded border-zinc-300"
                />
                <Sparkles className="h-3.5 w-3.5 text-violet-500" />
                <span>
                  {aiProvider ? `Polish prose with ${aiProvider}` : "Deterministic local template (no AI key set)"}
                </span>
              </label>
            </div>

            <Button type="submit" disabled={generating} className="w-full">
              {generating ? "Generating Draft…" : "Generate Draft for Human Review"}
            </Button>
          </form>
        </Card>

        {/* Right: Saved Drafts + Review & Print Workbench */}
        <div className="lg:col-span-7 space-y-4">
          <Card className="p-4 no-print">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Draft Register ({drafts.length})
              </h4>
            </div>
            {drafts.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center">
                No drafts generated yet. Use the form on the left to generate a board notice, resolution, minutes skeleton, or MCA filing checklist.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {drafts.map((d) => {
                  const meta = DRAFT_STATUS_META[(d.status as DraftStatus) ?? "draft"] ?? DRAFT_STATUS_META.draft;
                  const isSel = activeDraft?.id === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => selectDraft(d)}
                      className={`w-full text-left rounded-xl border px-3.5 py-2.5 transition cursor-pointer flex items-center justify-between gap-3 ${
                        isSel
                          ? "border-[#0071e3] bg-sky-50/60 dark:border-[#2997ff] dark:bg-sky-950/30"
                          : "border-zinc-200/80 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{d.title}</p>
                        <p className="text-[11px] text-zinc-500 truncate">
                          {d.generator} {d.reviewer ? `· Reviewer: ${d.reviewer}` : ""}
                        </p>
                      </div>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {activeDraft && (
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 no-print">
                <div>
                  <h4 className="text-sm font-semibold tracking-tight">{activeDraft.title}</h4>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Generator: {activeDraft.generator} · Created {new Date(activeDraft.createdAt).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button variant="secondary" size="sm" onClick={handleCopy}>
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleDownload}>
                    <Download className="h-3.5 w-3.5" />
                    Export .txt
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => window.print()}>
                    <Printer className="h-3.5 w-3.5" />
                    Print
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => handleDelete(activeDraft.id)} aria-label="Delete draft">
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </Button>
                </div>
              </div>

              {/* Human Review Sign-Off Panel */}
              <div className="no-print rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                    Qualified Human Review Tracking (CS / CA / Legal)
                  </p>
                  <Badge tone={(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).tone}>
                    {(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).label}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Reviewing Professional (Name & ACS/FCA/Bar ID)">
                    <Input
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="e.g. CS Ananya Kulkarni, ACS (synthetic)"
                    />
                  </Field>
                  <Field label="Review Notes / Conditions">
                    <Input
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="e.g. Confirm AoA clause 14 & valuer date"
                    />
                  </Field>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={updating} onClick={() => updateStatus("draft")}>
                    Reset to Draft
                  </Button>
                  <Button size="sm" variant="secondary" disabled={updating} onClick={() => updateStatus("in_review")}>
                    Mark In CA/CS Review
                  </Button>
                  <Button size="sm" disabled={updating} onClick={() => updateStatus("reviewed_by_human")}>
                    Mark Reviewed by Qualified Professional
                  </Button>
                </div>
              </div>

              {/* Rendered Draft Body */}
              <pre className="print-document rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 p-5 text-xs leading-relaxed font-mono whitespace-pre-wrap overflow-x-auto text-zinc-800 dark:text-zinc-200">
                {activeDraft.body}
              </pre>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
