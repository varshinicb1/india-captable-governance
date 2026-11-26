"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  Eraser,
  FileCheck2,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Badge, Button, Card, Field, Input, NoticeBanner, Select } from "@/components/ui/primitives";

export interface ComplianceSnapshotData {
  generatedAt: string;
  disclaimer: string;
  encryption: {
    source: string;
    algorithm: string;
    kdf: string;
    aadBound: boolean;
    encryptedReviewNotes: number;
    totalReviewNotes: number;
    encryptedInstrumentNotes: number;
    totalInstrumentNotes: number;
  };
  auditChain: {
    valid: boolean;
    totalEntries: number;
    latestSeq: number;
    headHash: string;
    brokenAtSeq: number | null;
    reason: string | null;
  };
  authPosture: {
    usersCount: number;
    mfaEnrolledUsers: number;
    passwordKdf: string;
    antiEnumeration: string;
    csrfProtection: string;
    sessionSigning: string;
  };
  frameworks: Array<{
    id: string;
    name: string;
    scope: string;
    status: string;
    summary: string;
  }>;
  circuits: Array<{
    name: string;
    state: string;
    totalCalls: number;
    totalFailures: number;
    totalFallbacks: number;
  }>;
  startups: Array<{
    id: string;
    slug: string;
    name: string;
    cin: string;
    stage: string;
    authorisedHeadroomPct: number;
    needsSh7Attention: boolean;
    draftsTotal: number;
    draftsHumanReviewed: number;
    draftsPendingHumanReview: number;
    unconvertedNotesCount: number;
    hasFemaDraftAwarenessFlag: boolean;
    activeLinks: number;
    revokedOrExpiredLinks: number;
  }>;
}

export function ComplianceCenter({ initial }: { initial: ComplianceSnapshotData }) {
  const [snap, setSnap] = useState(initial);
  const [erasureStartup, setErasureStartup] = useState(initial.startups[0]?.slug ?? "kaveri-agritech");
  const [subjectLabel, setSubjectLabel] = useState("Former Prospective Investor");
  const [reason, setReason] = useState("DPDP Act 2023 s.12 synthetic right-to-erasure drill");
  const [running, setRunning] = useState(false);
  const [resultMsg, setResultMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const runErasure = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setResultMsg(null);
    try {
      const res = await fetch("/api/compliance/erasure", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ startupSlug: erasureStartup, subjectLabel, reason }),
      });
      const json = (await res.json()) as { ok?: boolean; anonymizedLinks?: number; auditSeq?: number; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Erasure drill failed");
      setResultMsg({
        tone: "ok",
        text: `Synthetic erasure drill logged at audit seq #${json.auditSeq}: anonymized & revoked ${json.anonymizedLinks} matching link(s).`,
      });
      const refresh = await fetch("/api/compliance/status", { cache: "no-store" });
      if (refresh.ok) setSnap((await refresh.json()) as ComplianceSnapshotData);
    } catch (err) {
      setResultMsg({ tone: "err", text: err instanceof Error ? err.message : "Erasure drill failed" });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <FileCheck2 className="h-3.5 w-3.5" />
            <span>India Corporate &amp; Data-Privacy Technical Readiness</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            Governance &amp; Compliance Center
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            Live control telemetry across Companies Act 2013 secretarial drafts, FEMA / RBI FC-GPR awareness, India DPDP Act 2023 &amp; GDPR privacy controls, and SOC 2 / ISO 27001 technical safeguards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/compliance/report?format=markdown"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] dark:bg-[#2997ff] text-white dark:text-zinc-950 px-4 py-2 text-xs font-medium hover:opacity-90 transition"
          >
            <Download className="h-3.5 w-3.5" />
            Download Readiness Pack (.md)
          </a>
          <a
            href="/api/compliance/report?format=json"
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
          >
            <Download className="h-3.5 w-3.5" />
            JSON Export
          </a>
        </div>
      </div>

      <NoticeBanner tone="amber" title="Technical Readiness Dashboard Only — Not Legal Advice or Regulatory Filing">
        {snap.disclaimer}
      </NoticeBanner>

      {/* 4 Framework Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {snap.frameworks.map((fw) => (
          <Card key={fw.id} className="p-5 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold tracking-tight">{fw.name}</h2>
                <p className="text-[11px] text-zinc-500 mt-0.5">{fw.scope}</p>
              </div>
              <Badge tone={fw.status === "tamper_alert" ? "rose" : fw.status === "controls_active" ? "emerald" : "amber"}>
                {fw.status === "controls_active"
                  ? "Controls Active"
                  : fw.status === "drafts_tracked"
                    ? "Drafts Tracked"
                    : fw.status === "advisory_draft"
                      ? "CS Advisory Draft"
                      : "Attention"}
              </Badge>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{fw.summary}</p>
          </Card>
        ))}
      </div>

      {/* Cryptographic & Security Telemetry Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500 flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-[#0071e3]" />
              Envelope Encryption at Rest
            </span>
            <Badge tone={snap.encryption.source === "env-configured" ? "emerald" : "blue"}>
              {snap.encryption.source === "env-configured" ? "Env Master Key" : "Local Demo Key"}
            </Badge>
          </div>
          <p className="text-lg font-semibold tracking-tight">
            {snap.encryption.algorithm} · {snap.encryption.kdf}
          </p>
          <p className="text-xs text-zinc-500 tabular-nums">
            Per-startup DEKs + AAD (`startupId|recordId`). Encrypted: {snap.encryption.encryptedReviewNotes}/{snap.encryption.totalReviewNotes} review notes, {snap.encryption.encryptedInstrumentNotes}/{snap.encryption.totalInstrumentNotes} instrument notes.
          </p>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500 flex items-center gap-1.5">
              {snap.auditChain.valid ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
              )}
              SHA-256 Corporate Audit Chain
            </span>
            <Badge tone={snap.auditChain.valid ? "emerald" : "rose"}>
              {snap.auditChain.valid ? "VERIFIED INTACT" : "TAMPER ALERT"}
            </Badge>
          </div>
          <p className="text-lg font-semibold tracking-tight tabular-nums">
            {snap.auditChain.totalEntries} Chained Entries
          </p>
          <p className="text-[11px] font-mono text-zinc-500 truncate">
            Head: {snap.auditChain.headHash}
          </p>
          <Link href="/audit" className="inline-block text-xs font-medium text-[#0071e3] dark:text-[#2997ff] hover:underline">
            Inspect &amp; Verify Chain →
          </Link>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-violet-500" />
              Zero-Trust Auth &amp; Edge Controls
            </span>
            <Badge tone="violet">
              {snap.authPosture.mfaEnrolledUsers}/{snap.authPosture.usersCount} MFA
            </Badge>
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
            {snap.authPosture.passwordKdf}. {snap.authPosture.csrfProtection}.
          </p>
          <Link href="/auth" className="inline-block text-xs font-medium text-[#0071e3] dark:text-[#2997ff] hover:underline">
            Manage Auth, TOTP MFA &amp; Sessions →
          </Link>
        </Card>
      </div>

      {/* Client-by-Client Matrix */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">5-Startup Secretarial &amp; Privacy Readiness Matrix</h3>
            <p className="text-xs text-zinc-500">Synthetic demo entities tracked by Mehta &amp; Kulkarni CA/CS Associates.</p>
          </div>
          <Badge tone="neutral">Live DB Telemetry</Badge>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-zinc-50/80 dark:bg-zinc-900/50 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-5 py-3 font-medium">Startup &amp; Synthetic CIN</th>
                <th className="px-3 py-3 font-medium text-right">Auth. Cap Used</th>
                <th className="px-3 py-3 font-medium text-right">Human-Reviewed Drafts</th>
                <th className="px-3 py-3 font-medium">FEMA / FC-GPR Awareness</th>
                <th className="px-5 py-3 font-medium text-right">Data-Room Links</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
              {snap.startups.map((st) => (
                <tr key={st.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40">
                  <td className="px-5 py-3">
                    <Link href={`/startups/${st.slug}`} className="font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#0071e3]">
                      {st.name}
                    </Link>
                    <p className="text-[11px] font-mono text-zinc-500">{st.cin}</p>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className={st.needsSh7Attention ? "font-semibold text-amber-600" : ""}>
                      {st.authorisedHeadroomPct}%
                    </span>
                    {st.needsSh7Attention && <div className="text-[10px] text-amber-600">Check SH-7</div>}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <Badge tone={st.draftsPendingHumanReview === 0 ? "emerald" : "amber"}>
                      {st.draftsHumanReviewed}/{st.draftsTotal} signed off
                    </Badge>
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={st.hasFemaDraftAwarenessFlag ? "blue" : "neutral"}>
                      {st.hasFemaDraftAwarenessFlag ? "Verify FC-GPR / Valuer" : "Domestic Routine"}
                    </Badge>
                  </td>
                  <td className="px-5 py-3 text-right text-zinc-600 dark:text-zinc-300">
                    {st.activeLinks} active · {st.revokedOrExpiredLinks} revoked/expired
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* DPDP Act 2023 / GDPR Right-to-Erasure Simulator */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <Eraser className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
              DPDP Act 2023 / GDPR Right-to-Erasure Simulator (Synthetic Records)
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Anonymizes matching synthetic external data-room recipient labels, immediately revokes their links, preserves numeric cap-table integrity, and appends a SHA-256 audit entry.
            </p>
          </div>
          <Badge tone="amber">Simulator Drill Only</Badge>
        </div>

        {resultMsg && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs font-medium border flex items-center gap-2 ${
              resultMsg.tone === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200"
                : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {resultMsg.text}
          </div>
        )}

        <form onSubmit={runErasure} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <Field label="Target Synthetic Startup">
            <Select value={erasureStartup} onChange={(e) => setErasureStartup(e.target.value)}>
              {snap.startups.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Recipient Label Substring">
            <Input required value={subjectLabel} onChange={(e) => setSubjectLabel(e.target.value)} />
          </Field>
          <Field label="Legal / Drill Basis">
            <Input required value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Button type="submit" disabled={running}>
            {running ? "Running Drill…" : "Run Erasure Drill"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
