"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CheckCircle2, FileSignature, Landmark, Plus, X } from "lucide-react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { OpsBoardMeetingRecord } from "@/lib/ops/extended-store";
import { CompanySwitcher } from "./company-switcher";

interface BoardroomHubProps {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialMeetings: OpsBoardMeetingRecord[];
}

export function BoardroomHub({ activeCompany, companies, initialMeetings }: BoardroomHubProps) {
  const [meetings, setMeetings] = useState<OpsBoardMeetingRecord[]>(initialMeetings);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isUs = activeCompany.jurisdiction === "US";
  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingType, setMeetingType] = useState<OpsBoardMeetingRecord["meetingType"]>(
    isUs ? "Written Consent" : "Board Meeting",
  );
  const [meetingDate, setMeetingDate] = useState(new Date().toISOString().slice(0, 10));
  const [agendaSummary, setAgendaSummary] = useState("");
  const [quorumStatus, setQuorumStatus] = useState(isUs ? "Unanimous Board Consent" : "2/2 Directors Confirmed");

  const handleConvene = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/ops/boardroom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompany.id,
          meetingTitle,
          meetingType,
          meetingDate,
          agendaSummary,
          quorumStatus,
        }),
      });
      const data = (await res.json()) as { meetings?: OpsBoardMeetingRecord[]; error?: string };
      if (!res.ok || !data.meetings) throw new Error(data.error || "Could not convene meeting.");
      setMeetings(data.meetings);
      setModalOpen(false);
      setMeetingTitle("");
      setAgendaSummary("");
      toast.success("Added to Corporate Minute Book & logged in SHA-256 Audit Ledger.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignMinutes = async (id: string) => {
    setMeetings((prev) => prev.map((m) => (m.id === id ? { ...m, status: "minutes_signed" } : m)));
    const res = await fetch("/api/ops/boardroom", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "minutes_signed" }),
    });
    if (res.ok) {
      toast.success("Minutes marked signed & archived in Audit Ledger.");
    } else {
      toast.error("Failed to update meeting status.");
    }
  };

  const signedCount = meetings.filter((m) => m.status === "minutes_signed").length;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-5 space-y-5">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[#0f1b16] dark:text-[#fafafa]"
          >
            Boardroom, Resolutions &amp; Minute Book
          </h1>
          <p className="text-xs text-[#6f7a74] mt-0.5">
            {isUs
              ? "Delaware DGCL §141(f) Written Consents, 409A equity approvals & stockholder actions."
              : "Companies Act 2013 Board Meetings, PAS-3 / SH-6 / DIR-12 resolutions & statutory minute book."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${isUs ? "cs-us-board-consent" : "cs-board-allotment"}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-1.5 text-xs font-medium hover:border-[#047857] transition"
          >
            <FileSignature className="h-3.5 w-3.5 text-[#047857]" />
            <span>{isUs ? "Draft DGCL Consent" : "Draft PAS-3 Resolution"}</span>
          </Link>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-3.5 py-1.5 text-xs font-semibold shadow-2xs cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Convene Meeting / Consent</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#e4e4e7] dark:divide-white/[0.08]">
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Minute Book Entries</p>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-1.5">{meetings.length}</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Signed Minutes / Consents</p>
          <p className="text-2xl font-semibold font-num text-[#047857] dark:text-[#10b981] mt-1.5">{signedCount}</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Governance Standard</p>
          <p className="text-sm font-semibold text-[#0f1b16] dark:text-[#fafafa] mt-2">
            {isUs ? "Delaware DGCL §141(f) · IRS 409A" : "Companies Act, 2013 · SS-1 / SS-2"}
          </p>
        </div>
      </div>

      {/* Minute Book Cards */}
      <section className="space-y-3">
        {meetings.map((m) => (
          <div key={m.id} className="surface-card rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Landmark className="h-4 w-4 text-[#047857] shrink-0" />
                <h2 className="text-sm font-semibold text-[#0f1b16] dark:text-[#fafafa]">{m.meetingTitle}</h2>
                <span className="rounded-md bg-black/[0.05] dark:bg-white/[0.08] px-2 py-0.5 text-[10.5px] font-medium text-[#47524d] dark:text-[#a1a1aa]">
                  {m.meetingType}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold uppercase ${
                    m.status === "minutes_signed"
                      ? "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  {m.status === "minutes_signed" ? "Minutes Signed" : m.status}
                </span>
              </div>
              <p className="text-xs text-[#47524d] dark:text-[#a1a1aa] leading-relaxed">{m.agendaSummary}</p>
              <p className="text-[11px] font-mono text-[#6f7a74]">
                Date: {m.meetingDate} · Quorum: {m.quorumStatus}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=${isUs ? "cs-us-board-consent" : "cs-board-esop"}`}
                className="rounded-md border border-black/[0.1] dark:border-white/[0.12] px-3 py-1.5 text-xs font-medium hover:border-[#047857] transition"
              >
                Open Resolution
              </Link>
              {m.status !== "minutes_signed" && (
                <button
                  type="button"
                  onClick={() => handleSignMinutes(m.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#e4e4e7] dark:border-white/[0.12] bg-white dark:bg-[#18181b] hover:bg-[#f4f4f5] text-[#09090b] dark:text-[#fafafa] px-3 py-1.5 text-xs font-medium transition cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#71717a]" />
                  <span>Sign minutes</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="surface-card w-full max-w-md rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Convene Board Meeting / Written Consent</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-[#6f7a74] cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleConvene} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium mb-1">Title</label>
                <input required value={meetingTitle} onChange={(e) => setMeetingTitle(e.target.value)} placeholder={isUs ? "Written Consent — Series Seed SAFE Approval" : "Q1 Board Meeting — ESOP & Bank Mandate"} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium mb-1">Type</label>
                  <select value={meetingType} onChange={(e) => setMeetingType(e.target.value as OpsBoardMeetingRecord["meetingType"])} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs">
                    <option value="Board Meeting">Board Meeting</option>
                    <option value="Written Consent">Written Consent</option>
                    <option value="AGM / Stockholder">AGM / Stockholder</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Date</label>
                  <input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Quorum / Directors</label>
                <input value={quorumStatus} onChange={(e) => setQuorumStatus(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Agenda / Resolutions Summary</label>
                <textarea required rows={3} value={agendaSummary} onChange={(e) => setAgendaSummary(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-black/[0.1] px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
                <button type="submit" disabled={submitting} className="rounded-md bg-[#047857] text-white px-4 py-2 text-xs font-semibold cursor-pointer">
                  {submitting ? "Saving…" : "Add to Minute Book"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
