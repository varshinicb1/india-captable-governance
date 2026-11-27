"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download, Eraser, KeyRound, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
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
    <div className="mx-auto max-w-6xl px-4 sm:px-8 py-10 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e] dark:text-[#14b8a6]">
            India Corporate &amp; Privacy Technical Readiness
          </p>
          <h1 className="font-editorial text-4xl sm:text-[46px] leading-[1.05] text-[#141413] dark:text-[#f5f4f0]">
            Governance &amp; Compliance Center
          </h1>
          <p className="text-sm text-[#52514c] dark:text-[#98a1ab] max-w-2xl leading-relaxed">
            Live control telemetry across Companies Act 2013 secretarial drafts, FEMA / RBI FC-GPR awareness, India DPDP Act 2023 &amp; GDPR controls, and SOC 2 / ISO 27001 technical safeguards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/compliance/report?format=markdown"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] px-4 py-2.5 text-xs font-semibold hover:bg-[#115e59] dark:hover:bg-[#2dd4bf] transition"
          >
            <Download className="h-3.5 w-3.5" />
            Readiness Pack (.md)
          </a>
          <a
            href="/api/compliance/report?format=json"
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] dark:border-white/[0.1] bg-white dark:bg-[#171c24] px-3.5 py-2.5 text-xs font-medium hover:bg-[#f2f0eb] dark:hover:bg-white/[0.06] transition"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </a>
        </div>
      </div>

      <NoticeBanner tone="amber" title="Technical Readiness Dashboard Only — Not Legal Advice or Regulatory Filing">
        {snap.disclaimer}
      </NoticeBanner>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {snap.frameworks.map((fw) => (
          <Card key={fw.id} className="p-6 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold tracking-tight">{fw.name}</h2>
                <p className="text-[11px] text-[#787670] mt-0.5">{fw.scope}</p>
              </div>
              <Badge tone={fw.status === "tamper_alert" ? "rose" : fw.status === "controls_active" ? "emerald" : "amber"}>
                {fw.status === "controls_active"
                  ? "Controls Active"
                  : fw.status === "drafts_tracked"
                    ? "Drafts Tracked"
                    : fw.status === "advisory_draft"
                      ? "CS Advisory"
                      : "Attention"}
              </Badge>
            </div>
            <p className="text-xs text-[#52514c] dark:text-[#a8b0ba] leading-relaxed">{fw.summary}</p>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-6 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#787670] flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#14b8a6]" />
              Encryption at Rest
            </span>
            <Badge tone={snap.encryption.source === "env-configured" ? "emerald" : "blue"}>
              {snap.encryption.source === "env-configured" ? "Env Master Key" : "Local Demo Key"}
            </Badge>
          </div>
          <p className="font-num text-base font-semibold">
            {snap.encryption.algorithm} · {snap.encryption.kdf}
          </p>
          <p className="text-xs text-[#787670] font-num">
            {snap.encryption.encryptedReviewNotes}/{snap.encryption.totalReviewNotes} review notes · {snap.encryption.encryptedInstrumentNotes}/{snap.encryption.totalInstrumentNotes} instrument notes encrypted
          </p>
        </Card>

        <Card className="p-6 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#787670] flex items-center gap-1.5">
              {snap.auditChain.valid ? (
                <ShieldCheck className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#14b8a6]" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
              )}
              SHA-256 Audit Chain
            </span>
            <Badge tone={snap.auditChain.valid ? "emerald" : "rose"}>
              {snap.auditChain.valid ? "VERIFIED" : "TAMPER ALERT"}
            </Badge>
          </div>
          <p className="font-num text-base font-semibold">{snap.auditChain.totalEntries} Chained Entries</p>
          <p className="text-[11px] font-num text-[#787670] truncate">Head: {snap.auditChain.headHash}</p>
          <Link href="/audit" className="inline-block text-xs font-medium text-[#0f766e] dark:text-[#2dd4bf] hover:underline">
            Inspect &amp; Verify Chain →
          </Link>
        </Card>

        <Card className="p-6 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#787670] flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#14b8a6]" />
              Auth &amp; Edge Controls
            </span>
            <Badge tone="violet">
              {snap.authPosture.mfaEnrolledUsers}/{snap.authPosture.usersCount} MFA
            </Badge>
          </div>
          <p className="text-xs text-[#52514c] dark:text-[#a8b0ba] leading-relaxed">
            {snap.authPosture.passwordKdf}. {snap.authPosture.csrfProtection}.
          </p>
          <Link href="/portal" className="inline-block text-xs font-medium text-[#0f766e] dark:text-[#2dd4bf] hover:underline">
            Manage MFA &amp; Sessions in Portal →
          </Link>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">5-Startup Secretarial &amp; Privacy Readiness Matrix</h3>
            <p className="text-xs text-[#787670]">Live database telemetry across synthetic entities.</p>
          </div>
          <Badge tone="neutral">Live DB</Badge>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f8f7f4] dark:bg-[#0e1116] text-[11px] uppercase tracking-[0.08em] text-[#787670]">
              <tr>
                <th className="px-6 py-3.5 font-medium">Startup &amp; Synthetic CIN</th>
                <th className="px-3 py-3.5 font-medium text-right">Auth. Cap Used</th>
                <th className="px-3 py-3.5 font-medium text-right">Human-Reviewed Drafts</th>
                <th className="px-3 py-3.5 font-medium">FEMA / FC-GPR</th>
                <th className="px-6 py-3.5 font-medium text-right">Data-Room Links</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {snap.startups.map((st) => (
                <tr key={st.id} className="hover:bg-[#f8f7f4]/80 dark:hover:bg-white/[0.025]">
                  <td className="px-6 py-3.5">
                    <Link href={`/startups/${st.slug}`} className="font-semibold hover:text-[#0f766e] dark:hover:text-[#2dd4bf]">
                      {st.name}
                    </Link>
                    <p className="text-[11px] font-num text-[#787670]">{st.cin}</p>
                  </td>
                  <td className="px-3 py-3.5 text-right font-num">
                    <span className={st.needsSh7Attention ? "font-semibold text-amber-700 dark:text-amber-400" : ""}>
                      {st.authorisedHeadroomPct}%
                    </span>
                    {st.needsSh7Attention && <div className="text-[10px] text-amber-700">Check SH-7</div>}
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    <Badge tone={st.draftsPendingHumanReview === 0 ? "emerald" : "amber"}>
                      {st.draftsHumanReviewed}/{st.draftsTotal} signed off
                    </Badge>
                  </td>
                  <td className="px-3 py-3.5">
                    <Badge tone={st.hasFemaDraftAwarenessFlag ? "blue" : "neutral"}>
                      {st.hasFemaDraftAwarenessFlag ? "Verify FC-GPR / Valuer" : "Domestic Routine"}
                    </Badge>
                  </td>
                  <td className="px-6 py-3.5 text-right font-num text-[#52514c] dark:text-[#a8b0ba]">
                    {st.activeLinks} active · {st.revokedOrExpiredLinks} inactive
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0] flex items-center gap-2">
              <Eraser className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />
              DPDP Act 2023 / GDPR Right-to-Erasure Simulator
            </h3>
            <p className="text-xs text-[#787670] mt-0.5">
              Anonymizes matching synthetic recipient labels, revokes their links, preserves numeric cap-table integrity, and appends a SHA-256 audit entry.
            </p>
          </div>
          <Badge tone="neutral">Simulator Drill</Badge>
        </div>

        {resultMsg && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs font-medium border flex items-center gap-2 ${
              resultMsg.tone === "ok"
                ? "bg-emerald-50/90 border-emerald-200 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200"
                : "bg-rose-50/90 border-rose-200 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"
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
          <Field label="Recipient Substring">
            <Input required value={subjectLabel} onChange={(e) => setSubjectLabel(e.target.value)} />
          </Field>
          <Field label="Drill Basis">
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
