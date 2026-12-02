"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Drawer } from "vaul";
import { toast } from "sonner";
import { Check, Copy, Download, Expand, FileText, Printer, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import { DRAFT_STATUS_META, DRAFT_TYPES, type DraftStatus, type DraftType } from "@/lib/drafts";
import type { DraftRow, StartupRow } from "@/lib/queries";
import { Badge, Button, Card, Field, Input, NoticeBanner, Select, Textarea } from "@/components/ui/primitives";

interface Props {
  startup: StartupRow;
  drafts: DraftRow[];
  aiProvider: string | null;
  onRefresh: () => Promise<void>;
}

const MILESTONE_STEPS = [
  { id: 1, label: "Structured Inputs", short: "Inputs" },
  { id: 2, label: "Draft Generated", short: "Draft" },
  { id: 3, label: "Mandatory CA/CS Review", short: "CA/CS Review" },
  { id: 4, label: "Approved for MCA Filing", short: "Approved Draft" },
] as const;

function getCompletedStepCount(status: DraftStatus | undefined): number {
  if (status === "reviewed_by_human") return 4;
  if (status === "in_review") return 3;
  return 2;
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
  const [previewOpen, setPreviewOpen] = useState(false);

  const activeDraft = drafts.find((d) => d.id === selectedId) ?? drafts[0] ?? null;

  const [reviewerName, setReviewerName] = useState(activeDraft?.reviewer ?? "");
  const [reviewNotes, setReviewNotes] = useState(activeDraft?.reviewNotes ?? "");

  const selectDraft = (d: DraftRow) => {
    setSelectedId(d.id);
    setReviewerName(d.reviewer ?? "");
    setReviewNotes(d.reviewNotes ?? "");
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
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
      toast.success(`Draft "${json.draft.title}" generated (${json.draft.generator}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  };

  const updateStatus = async (status: DraftStatus) => {
    if (!activeDraft) return;
    setUpdating(true);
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
      toast.success(`Status updated to "${DRAFT_STATUS_META[status].label}" and logged to SHA-256 audit chain.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Status update failed");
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
      setPreviewOpen(false);
      await onRefresh();
      setSelectedId(null);
      toast.success("Secretarial draft deleted.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setUpdating(false);
    }
  };

  const handleCopy = async () => {
    if (!activeDraft) return;
    await navigator.clipboard.writeText(activeDraft.body);
    setCopied(true);
    toast.success("Draft copied to clipboard.");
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
    toast.success(`Downloaded ${startup.slug}-${activeDraft.type}-DRAFT.txt`);
  };

  const completedSteps = getCompletedStepCount(activeDraft?.status as DraftStatus | undefined);
  const progressPct = ((completedSteps - 1) / (MILESTONE_STEPS.length - 1)) * 100;

  return (
    <div className="space-y-6">
      <NoticeBanner tone="amber" title="Drafting Workbench — Mandatory Qualified CA / CS / Legal Human Review" className="no-print">
        All outputs are unexecuted secretarial drafts — not legal or tax advice. This workspace never conducts board/member meetings, allots securities, or files MCA21 (PAS-3, MGT-14, SH-7, SH-4) or RBI/FEMA forms.
      </NoticeBanner>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-5 p-6 space-y-4 no-print">
          <div>
            <h2 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0] flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
              Draft Generator
            </h2>
            <p className="text-xs text-[#787670] dark:text-[#8c96a2] mt-0.5">
              Turn structured inputs into a Companies Act, 2013 &amp; SS-1 draft pack.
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

            <Field label="Venue / Video-Conference">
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
                  <option value="Special">Special Resolution (75% · MGT-14)</option>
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

            <div className="rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.06] dark:border-white/[0.07] p-3">
              <label className="inline-flex items-center gap-2 text-xs text-[#52514c] dark:text-[#a8b0ba] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAiPolish}
                  disabled={!aiProvider}
                  onChange={(e) => setUseAiPolish(e.target.checked)}
                  className="rounded border-black/20 accent-[#0f766e]"
                />
                <Sparkles className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#14b8a6]" />
                <span>{aiProvider ? `Polish prose with ${aiProvider}` : "Deterministic local template mode"}</span>
              </label>
            </div>

            <Button type="submit" disabled={generating} className="w-full">
              {generating ? "Generating Draft…" : "Generate Draft for Human Review"}
            </Button>
          </form>
        </Card>

        <div className="lg:col-span-7 space-y-5">
          <Card className="p-5 no-print">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#787670] mb-3">
              Draft Register ({drafts.length})
            </h4>
            {drafts.length === 0 ? (
              <p className="text-xs text-[#787670] py-6 text-center">No drafts generated yet.</p>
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
                          ? "border-[#0f766e] bg-[#0f766e]/6 dark:border-[#14b8a6] dark:bg-[#14b8a6]/10"
                          : "border-black/[0.07] dark:border-white/[0.08] hover:bg-[#f8f7f4] dark:hover:bg-white/[0.03]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{d.title}</p>
                        <p className="text-[11px] text-[#787670] truncate">
                          {d.generator} {d.reviewer ? `· ${d.reviewer}` : ""}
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
            <Card className="p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 no-print">
                <div>
                  <h4 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0]">{activeDraft.title}</h4>
                  <p className="text-xs text-[#787670] mt-0.5">
                    {activeDraft.generator} · Created {new Date(activeDraft.createdAt).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button variant="primary" size="sm" onClick={() => setPreviewOpen(true)}>
                    <Expand className="h-3.5 w-3.5" />
                    Full Preview
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleCopy}>
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleDownload}>
                    <Download className="h-3.5 w-3.5" />
                    .txt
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

              {/* Carta / Pulley-Style Guided 4-Step Governance Milestone Stepper */}
              <div className="no-print rounded-xl border border-black/[0.06] dark:border-white/[0.07] bg-[#f8f7f4]/80 dark:bg-[#0e1116] px-4 py-4 space-y-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold uppercase tracking-[0.08em] text-[#787670]">
                    Secretarial Review Workflow
                  </span>
                  <span className="font-num text-[#0f766e] dark:text-[#2dd4bf] font-semibold">
                    Step {completedSteps} of {MILESTONE_STEPS.length}
                  </span>
                </div>

                <div className="relative">
                  {/* Connecting Track */}
                  <div className="absolute left-4 right-4 top-3.5 h-0.5 bg-black/[0.08] dark:bg-white/[0.08] rounded-full overflow-hidden">
                    <motion.div
                      initial={false}
                      animate={{ width: `${progressPct}%` }}
                      transition={{ type: "spring", stiffness: 260, damping: 28 }}
                      className="h-full bg-[#0f766e] dark:bg-[#14b8a6]"
                    />
                  </div>

                  <ol className="relative grid grid-cols-4 gap-2">
                    {MILESTONE_STEPS.map((step) => {
                      const done = step.id < completedSteps || (step.id === 4 && completedSteps === 4);
                      const current = step.id === completedSteps && completedSteps < 4;
                      return (
                        <li key={step.id} className="flex flex-col items-center text-center gap-1.5">
                          <motion.span
                            layout
                            className={`h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-num font-semibold border transition-colors ${
                              done
                                ? "bg-[#0f766e] dark:bg-[#14b8a6] border-[#0f766e] dark:border-[#14b8a6] text-white dark:text-[#071312]"
                                : current
                                  ? "bg-white dark:bg-[#161c24] border-[#0f766e] dark:border-[#14b8a6] text-[#0f766e] dark:text-[#2dd4bf] ring-4 ring-[#0f766e]/12 dark:ring-[#14b8a6]/15"
                                  : "bg-white dark:bg-[#12161c] border-black/[0.12] dark:border-white/[0.12] text-[#8c8a84]"
                            }`}
                          >
                            {done ? <Check className="h-3.5 w-3.5" /> : step.id}
                          </motion.span>
                          <span
                            className={`text-[10px] sm:text-[11px] leading-tight font-medium ${
                              done || current ? "text-[#141413] dark:text-[#f5f4f0]" : "text-[#8c8a84]"
                            }`}
                          >
                            <span className="hidden sm:inline">{step.label}</span>
                            <span className="sm:hidden">{step.short}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>

              <div className="no-print rounded-xl bg-[#f8f7f4] dark:bg-[#0e1116] border border-black/[0.06] dark:border-white/[0.07] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#14b8a6]" />
                    Qualified Human Review Sign-Off (Notes encrypted via AES-256-GCM)
                  </p>
                  <Badge tone={(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).tone}>
                    {(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).label}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Reviewing Professional (ACS / FCA / Bar ID)">
                    <Input
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="e.g. Practicing Company Secretary (ACS / FCS)"
                    />
                  </Field>
                  <Field label="Confidential Review Notes">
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

              <pre className="print-document rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-[#f8f7f4] dark:bg-[#0a0c0f] p-5 text-xs leading-relaxed font-mono whitespace-pre-wrap overflow-x-auto text-[#292826] dark:text-[#d5dae0] max-h-[420px] overflow-y-auto">
                {activeDraft.body}
              </pre>
            </Card>
          )}
        </div>
      </div>

      {/* Vaul Slide-Over Full Document Preview & Print Drawer */}
      <Drawer.Root direction="right" open={previewOpen} onOpenChange={setPreviewOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs no-print" />
          <Drawer.Content className="fixed inset-y-0 right-0 z-50 w-full max-w-3xl bg-[#ffffff] dark:bg-[#11151b] border-l border-black/[0.08] dark:border-white/[0.08] shadow-2xl flex flex-col focus:outline-none">
            {activeDraft && (
              <>
                <div className="px-6 py-5 border-b border-black/[0.07] dark:border-white/[0.08] flex items-start justify-between gap-4 no-print">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).tone}>
                        {(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).label}
                      </Badge>
                      <Badge tone="neutral">Unexecuted Draft · Qualified CA/CS Review Required</Badge>
                    </div>
                    <Drawer.Title className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0] truncate">
                      {activeDraft.title}
                    </Drawer.Title>
                    <Drawer.Description className="text-xs text-[#787670]">
                      {startup.name} ({startup.cin}) · {activeDraft.generator}
                    </Drawer.Description>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(false)}
                    aria-label="Close document preview"
                    className="rounded-lg p-1.5 text-[#787670] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-6 bg-[#f8f7f4] dark:bg-[#0a0c0f]">
                  <pre className="print-document mx-auto max-w-2xl rounded-2xl bg-white dark:bg-[#12161c] border border-black/[0.08] dark:border-white/[0.08] shadow-xs p-6 sm:p-8 text-xs leading-relaxed font-mono whitespace-pre-wrap text-[#141413] dark:text-[#e2e6ec]">
                    {activeDraft.body}
                  </pre>
                </div>

                <div className="px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 no-print">
                  <span className="text-[11px] text-[#787670]">
                    Not legal advice · Offline MCA21 / RBI execution by practicing CS/CA required
                  </span>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={handleCopy}>
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "Copied" : "Copy Text"}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={handleDownload}>
                      <Download className="h-3.5 w-3.5" />
                      Download .txt
                    </Button>
                    <Button size="sm" onClick={() => window.print()}>
                      <Printer className="h-3.5 w-3.5" />
                      Print Pack
                    </Button>
                  </div>
                </div>
              </>
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
}
