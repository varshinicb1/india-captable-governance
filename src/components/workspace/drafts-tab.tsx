"use client";

import { CheckedForm } from "@/components/ui/checked-form";
import type { Refusal } from "@/components/ui/field-errors";
import { postOnce } from "@/lib/client/post-once";
import { useState } from "react";
import { EmptyState } from "@/components/brand/RiveAsset";
import { motion } from "motion/react";
import { Drawer } from "vaul";
import { toast } from "sonner";
import { Check, Copy, Download, Expand, FileText, Printer, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import { DRAFT_STATUS_META, DRAFT_TYPES, type DraftStatus, type DraftType } from "@/lib/drafts";
import type { DraftRow, StartupRow } from "@/lib/queries";
import { Badge, Button, Card, Field, Input, NoticeBanner, Select, Textarea } from "@/components/ui/primitives";
import { logGeneratedDocument } from "@/lib/audit/client";

interface Props {
  startup: StartupRow;
  drafts: DraftRow[];
  aiProvider: string | null;
  onRefresh: () => Promise<void>;
}

const MILESTONE_STEPS = [
  { id: 1, label: "Structured inputs", short: "Inputs" },
  { id: 2, label: "Draft generated", short: "Draft" },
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
  const [allottee, setAllottee] = useState("");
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

  const handleGenerate = async (): Promise<Refusal | void> => {
    setGenerating(true);
    try {
      const res = await postOnce(`/api/startups/${startup.slug}/drafts`, {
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
        });
      const json = (await res.json().catch(() => ({}))) as Refusal & { draft?: DraftRow };
      if (!res.ok || !json.draft) return json;
      await onRefresh();
      selectDraft(json.draft);
      toast.success(`Draft "${json.draft.title}" generated (${json.draft.generator}).`);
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
    toast.success("Draft copied.");
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = async () => {
    if (!activeDraft) return;
    const blob = new Blob([activeDraft.body], { type: "text/plain;charset=utf-8" });
    try {
      await logGeneratedDocument({ kind: "company_draft", title: `${activeDraft.type} draft`, format: "txt", startupSlug: startup.slug, content: blob });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download stopped.");
      return;
    }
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
      <NoticeBanner tone="amber" title="Drafts need review by a qualified CA, CS or lawyer" className="no-print">
        Everything here is an unsigned draft, not legal or tax advice. Stakethread does not hold meetings, allot securities, or file MCA21 (PAS-3, MGT-14, SH-7, SH-4) or RBI/FEMA forms for you.
      </NoticeBanner>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-5 p-6 space-y-4 no-print">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg flex items-center gap-2">
              <FileText className="h-4 w-4 text-accent" />
              Draft generator
            </h2>
            <p className="text-xs text-fg-muted mt-0.5">
              Turn structured inputs into a Companies Act, 2013 &amp; SS-1 draft pack.
            </p>
          </div>

          <CheckedForm onSend={handleGenerate} className="space-y-3.5">
            <Field label="Draft document type" name="draftType">
              <Select value={draftType} onChange={(e) => setDraftType(e.target.value as DraftType)}>
                {DRAFT_TYPES.map((dt) => (
                  <option key={dt.value} value={dt.value}>
                    {dt.label} ({dt.forms})
                  </option>
                ))}
              </Select>
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Meeting date" name="meetingDate">
                <Input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} />
              </Field>
              <Field label="Time (IST)" name="meetingTime">
                <Input value={meetingTime} onChange={(e) => setMeetingTime(e.target.value)} />
              </Field>
            </div>

            <Field label="Venue or video conference" name="venue">
              <Input value={venue} onChange={(e) => setVenue(e.target.value)} />
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Proposed chairperson" name="chair">
                <Input value={chair} onChange={(e) => setChair(e.target.value)} />
              </Field>
              <Field label="Authorised signatory" name="signatory">
                <Input value={signatory} onChange={(e) => setSignatory(e.target.value)} />
              </Field>
            </div>

            {draftType === "shareholder_resolution" && (
              <Field label="Resolution type" name="resolutionKind">
                <Select value={resolutionKind} onChange={(e) => setResolutionKind(e.target.value as "Special" | "Ordinary")}>
                  <option value="Special">Special Resolution (75% · MGT-14)</option>
                  <option value="Ordinary">Ordinary Resolution (simple majority)</option>
                </Select>
              </Field>
            )}

            <div className="grid grid-cols-2 gap-4">
              <Field label="Instrument / action" name="instrument">
                <Input value={instrument} onChange={(e) => setInstrument(e.target.value)} />
              </Field>
              <Field label="Quantity / amount" name="sharesOrAmount">
                <Input value={sharesOrAmount} onChange={(e) => setSharesOrAmount(e.target.value)} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Allottee / counterparty" name="allottee">
                <Input value={allottee} onChange={(e) => setAllottee(e.target.value)} />
              </Field>
              <Field label="Issue / transfer price" name="issuePrice">
                <Input value={issuePrice} onChange={(e) => setIssuePrice(e.target.value)} />
              </Field>
            </div>

            <Field label="Agenda Items (one per line)" name="agenda">
              <Textarea rows={3} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
            </Field>

            <div className="rounded-xl bg-surface-subtle border border-line p-3">
              <label className="inline-flex items-center gap-2 text-xs text-fg-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAiPolish}
                  disabled={!aiProvider}
                  onChange={(e) => setUseAiPolish(e.target.checked)}
                  className="rounded border-line-strong accent-brand"
                />
                <Sparkles className="h-3.5 w-3.5 text-accent" />
                <span>{aiProvider ? `Polish prose with ${aiProvider}` : "Deterministic local template mode"}</span>
              </label>
            </div>

            <Button type="submit" disabled={generating} className="w-full">
              {generating ? "Generating Draft…" : "Generate draft for review"}
            </Button>
          </CheckedForm>
        </Card>

        <div className="lg:col-span-7 space-y-5">
          <Card className="p-5 no-print">
            <h4 className="text-xs font-medium text-fg-muted mb-3">
              Draft Register ({drafts.length})
            </h4>
            {drafts.length === 0 ? (
              <EmptyState compact kind="documents" title="No drafts yet">Pick a template on the left to generate one.</EmptyState>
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
                          ? "border-accent bg-brand/6 dark:bg-brand/10"
                          : "border-line hover:bg-surface-subtle dark:hover:bg-white/[0.03]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{d.title}</p>
                        <p className="text-xs text-fg-muted truncate">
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
                  <h4 className="text-lg font-semibold tracking-[-0.015em] text-fg">{activeDraft.title}</h4>
                  <p className="text-xs text-fg-muted mt-0.5">
                    {activeDraft.generator} · Created {new Date(activeDraft.createdAt).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button variant="primary" size="sm" onClick={() => setPreviewOpen(true)}>
                    <Expand className="h-3.5 w-3.5" />
                    Full preview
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
                    <Trash2 className="h-3.5 w-3.5 text-late" />
                  </Button>
                </div>
              </div>

              {/* Carta / Pulley-Style Guided 4-Step Governance Milestone Stepper */}
              <div className="no-print rounded-xl border border-line bg-surface-subtle/80 dark:bg-surface-subtle px-4 py-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-fg-muted">
                    Secretarial review workflow
                  </span>
                  <span className="font-num text-accent font-semibold">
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
                      className="h-full bg-accent"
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
                            className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-num font-semibold border transition-colors ${
                              done
                                ? "bg-accent border-accent text-white dark:text-canvas"
                                : current
                                  ? "bg-surface dark:bg-surface-subtle border-accent text-accent ring-4 ring-brand/12 dark:ring-brand/15"
                                  : "bg-surface border-black/[0.12] dark:border-white/[0.12] text-fg-muted"
                            }`}
                          >
                            {done ? <Check className="h-3.5 w-3.5" /> : step.id}
                          </motion.span>
                          <span
                            className={`text-xs sm:text-xs leading-tight font-medium ${
                              done || current ? "text-fg" : "text-fg-muted"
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

              <div className="no-print rounded-xl bg-surface-subtle border border-line p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-accent" />
                    Qualified Human Review Sign-Off (Notes encrypted via AES-256-GCM)
                  </p>
                  <Badge tone={(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).tone}>
                    {(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).label}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Reviewing Professional (ACS / FCA / Bar ID)">
                    <Input
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="e.g. Practicing Company Secretary (ACS / FCS)"
                    />
                  </Field>
                  <Field label="Confidential review notes">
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
                    Send for CA/CS review
                  </Button>
                  <Button size="sm" disabled={updating} onClick={() => updateStatus("reviewed_by_human")}>
                    Mark as reviewed
                  </Button>
                </div>
              </div>

              <pre className="print-document rounded-xl border border-line bg-surface-subtle p-5 text-xs leading-relaxed font-mono whitespace-pre-wrap overflow-x-auto text-surface dark:text-fg-secondary max-h-[420px] overflow-y-auto">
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
          <Drawer.Content className="fixed inset-y-0 right-0 z-50 w-full max-w-3xl glass-solid border-l border-line shadow-2xl flex flex-col focus:outline-none">
            {activeDraft && (
              <>
                <div className="px-6 py-5 border-b border-line flex items-start justify-between gap-4 no-print">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).tone}>
                        {(DRAFT_STATUS_META[activeDraft.status as DraftStatus] ?? DRAFT_STATUS_META.draft).label}
                      </Badge>
                      <Badge tone="neutral">Unsigned draft · needs CA/CS review</Badge>
                    </div>
                    <Drawer.Title className="text-lg font-semibold tracking-[-0.015em] text-fg truncate">
                      {activeDraft.title}
                    </Drawer.Title>
                    <Drawer.Description className="text-xs text-fg-muted">
                      {startup.name} ({startup.cin}) · {activeDraft.generator}
                    </Drawer.Description>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(false)}
                    aria-label="Close document preview"
                    className="rounded-lg p-1.5 text-fg-muted hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-6 bg-surface-subtle">
                  <pre className="print-document mx-auto max-w-2xl rounded-2xl bg-surface border border-line shadow-xs p-6 sm:p-8 text-xs leading-relaxed font-mono whitespace-pre-wrap text-fg">
                    {activeDraft.body}
                  </pre>
                </div>

                <div className="px-6 py-4 border-t border-line flex flex-wrap items-center justify-between gap-2 no-print">
                  <span className="text-xs text-fg-muted">
                    Not legal advice · MCA21 and RBI filings must be made by a practising CS or CA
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
                      Print pack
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
