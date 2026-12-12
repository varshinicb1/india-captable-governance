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


/** Render an ALL-CAPS legal lead-in in sentence case: same words, no shouting. */
function calmCase(text: string) {
  const end = text.indexOf(". ");
  const lead = end === -1 ? text : text.slice(0, end + 1);
  if (lead !== lead.toUpperCase()) return text;
  const calm = lead.charAt(0) + lead.slice(1).toLowerCase();
  return calm + text.slice(lead.length);
}

export function ComplianceCenter({ initial }: { initial: ComplianceSnapshotData }) {
  const [snap, setSnap] = useState(initial);
  const [erasureStartup, setErasureStartup] = useState(initial.startups[0]?.slug ?? "kaveri-agritech");
  const [subjectLabel, setSubjectLabel] = useState("");
  const [reason, setReason] = useState("Erasure request under DPDP Act 2023 s.12");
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
      if (!res.ok) throw new Error(json.error ?? "The erasure request failed.");
      setResultMsg({
        tone: "ok",
        text: `Erasure completed and logged (audit entry #${json.auditSeq}). ${json.anonymizedLinks} matching share link(s) anonymised and revoked.`,
      });
      const refresh = await fetch("/api/compliance/status", { cache: "no-store" });
      if (refresh.ok) setSnap((await refresh.json()) as ComplianceSnapshotData);
    } catch (err) {
      setResultMsg({ tone: "err", text: err instanceof Error ? err.message : "The erasure request failed." });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="page space-y-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-medium text-fg-muted">
            India Corporate &amp; Privacy Technical Readiness
          </p>
          <h1 className="page-title text-fg">
            Compliance checks
          </h1>
          <p className="text-sm text-fg-secondary max-w-2xl leading-relaxed">
            Companies Act, FEMA, DPDP and security controls at a glance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- API route download, not a page */}
          <a
            href="/api/compliance/report?format=markdown"
            className="btn btn-primary"
          >
            <Download className="h-3.5 w-3.5" />
            Readiness Pack (.md)
          </a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- API route download, not a page */}
          <a
            href="/api/compliance/report?format=json"
            className="btn btn-secondary btn-sm"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </a>
        </div>
      </div>

      <NoticeBanner tone="amber" title="Readiness overview, not legal advice">
        {calmCase(snap.disclaimer)}
      </NoticeBanner>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {snap.frameworks.map((fw) => (
          <Card key={fw.id} className="p-6 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold tracking-tight">{fw.name}</h2>
                <p className="text-xs text-fg-muted mt-0.5">{fw.scope}</p>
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
            <p className="text-xs text-fg-secondary leading-relaxed">{fw.summary}</p>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-fg-muted flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-accent" />
              Encryption at Rest
            </span>
            <Badge tone={snap.encryption.source === "env-configured" ? "emerald" : "blue"}>
              {snap.encryption.source === "env-configured" ? "Configured key" : "Development key"}
            </Badge>
          </div>
          <p className="font-num text-base font-semibold">
            {snap.encryption.algorithm} · {snap.encryption.kdf}
          </p>
          <p className="text-xs text-fg-muted font-num">
            {snap.encryption.encryptedReviewNotes}/{snap.encryption.totalReviewNotes} review notes · {snap.encryption.encryptedInstrumentNotes}/{snap.encryption.totalInstrumentNotes} instrument notes encrypted
          </p>
        </Card>

        <Card className="p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-fg-muted flex items-center gap-1.5">
              {snap.auditChain.valid ? (
                <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-late" />
              )}
              SHA-256 Audit Chain
            </span>
            <Badge tone={snap.auditChain.valid ? "emerald" : "rose"}>
              {snap.auditChain.valid ? "VERIFIED" : "TAMPER ALERT"}
            </Badge>
          </div>
          <p className="font-num text-base font-semibold">{snap.auditChain.totalEntries} Chained Entries</p>
          <p className="text-xs font-num text-fg-muted truncate">Head: {snap.auditChain.headHash}</p>
          <Link href="/audit" className="inline-block text-xs font-medium text-accent hover:underline">
            Inspect &amp; Verify Chain →
          </Link>
        </Card>

        <Card className="p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-fg-muted flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-accent" />
              Auth &amp; Edge Controls
            </span>
            <Badge tone="violet">
              {snap.authPosture.mfaEnrolledUsers}/{snap.authPosture.usersCount} MFA
            </Badge>
          </div>
          <p className="text-xs text-fg-secondary leading-relaxed">
            {snap.authPosture.passwordKdf}. {snap.authPosture.csrfProtection}.
          </p>
          <Link href="/account" className="inline-block text-xs font-medium text-accent hover:underline">
            Manage MFA &amp; Sessions in Portal →
          </Link>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-line flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">Secretarial and privacy readiness by company</h3>
            <p className="text-xs text-fg-muted">Live figures for every company you manage.</p>
          </div>
          <Badge tone="neutral">Live DB</Badge>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-subtle font-medium text-xs text-fg-muted">
              <tr>
                <th className="px-6 py-3.5 font-medium">Entity &amp; CIN</th>
                <th className="px-3 py-3.5 font-medium text-right">Auth. Cap Used</th>
                <th className="px-3 py-3.5 font-medium text-right">Human-Reviewed Drafts</th>
                <th className="px-3 py-3.5 font-medium">FEMA / FC-GPR</th>
                <th className="px-6 py-3.5 font-medium text-right">Data-Room Links</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {snap.startups.map((st) => (
                <tr key={st.id} className="hover:bg-surface-subtle/80 dark:hover:bg-white/[0.025]">
                  <td className="px-6 py-3.5">
                    <Link href={`/startups/${st.slug}`} className="font-semibold hover:text-accent">
                      {st.name}
                    </Link>
                    <p className="text-xs font-num text-fg-muted">{st.cin}</p>
                  </td>
                  <td className="px-3 py-3.5 text-right font-num">
                    <span className={st.needsSh7Attention ? "font-semibold text-due dark:text-due" : ""}>
                      {st.authorisedHeadroomPct}%
                    </span>
                    {st.needsSh7Attention && <div className="text-xs text-due">Check SH-7</div>}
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
                  <td className="px-6 py-3.5 text-right font-num text-fg-secondary">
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
            <h3 className="text-lg font-semibold tracking-[-0.015em] text-fg flex items-center gap-2">
              <Eraser className="h-4 w-4 text-accent" />
              Right to erasure (DPDP Act 2023 and GDPR)
            </h3>
            <p className="text-xs text-fg-muted mt-0.5">
              Removes a person&rsquo;s name from share links and revokes their access. Statutory cap-table records are kept as the law requires, and the request is written to the audit log.
            </p>
          </div>
          <Badge tone="neutral">DPDP</Badge>
        </div>

        {resultMsg && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs font-medium border flex items-center gap-2 ${
              resultMsg.tone === "ok"
                ? "bg-pos-soft border-pos/30 text-pos dark:bg-pos-soft dark:border-pos/30 dark:text-pos"
                : "bg-late-soft border-late/30 text-late dark:bg-late-soft dark:border-late/30 dark:text-late"
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {resultMsg.text}
          </div>
        )}

        <form onSubmit={runErasure} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <Field label="Company">
            <Select value={erasureStartup} onChange={(e) => setErasureStartup(e.target.value)}>
              {snap.startups.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Person or recipient name">
            <Input required value={subjectLabel} onChange={(e) => setSubjectLabel(e.target.value)} placeholder="e.g. Priya Sharma" />
          </Field>
          <Field label="Reason">
            <Input required value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Button type="submit" disabled={running}>
            {running ? "Erasing…" : "Erase personal data"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
