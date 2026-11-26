"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Link2, RefreshCw, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AuditChainVerification } from "@/lib/security/audit-chain";
import { Badge, Button, Card, Input, NoticeBanner } from "@/components/ui/primitives";

export interface AuditEntryItem {
  id: string;
  seq: number;
  startupId: string | null;
  startupName: string | null;
  startupSlug: string | null;
  actor: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  prevHash: string;
  entryHash: string;
  createdAt: string;
}

export function AuditLedgerView({
  initialVerification,
  initialEntries,
}: {
  initialVerification: AuditChainVerification;
  initialEntries: AuditEntryItem[];
}) {
  const [verification, setVerification] = useState(initialVerification);
  const [entries, setEntries] = useState(initialEntries);
  const [verifying, setVerifying] = useState(false);
  const [query, setQuery] = useState("");
  const [lastVerifiedAt, setLastVerifiedAt] = useState<string | null>(null);

  const reVerify = async () => {
    setVerifying(true);
    try {
      const [vRes, listRes] = await Promise.all([
        fetch("/api/audit/verify", { method: "POST" }),
        fetch("/api/audit?limit=120", { cache: "no-store" }),
      ]);
      if (vRes.ok) {
        const vJson = (await vRes.json()) as { verification: AuditChainVerification; verifiedAt: string };
        setVerification(vJson.verification);
        setLastVerifiedAt(vJson.verifiedAt);
      }
      if (listRes.ok) {
        const lJson = (await listRes.json()) as { entries: AuditEntryItem[] };
        setEntries(lJson.entries);
      }
    } finally {
      setVerifying(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.summary.toLowerCase().includes(q) ||
        e.action.toLowerCase().includes(q) ||
        e.actor.toLowerCase().includes(q) ||
        (e.startupName ?? "").toLowerCase().includes(q) ||
        e.entryHash.toLowerCase().includes(q),
    );
  }, [entries, query]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0071e3] dark:text-[#2997ff]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Cryptographic Corporate Audit Trail</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            Tamper-Evident SHA-256 Audit Ledger
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            Every cap-table mutation, secretarial draft generation, CA/CS human review sign-off, data-room link revocation, and authentication event is cryptographically linked (`prevHash → entryHash`).
          </p>
        </div>

        <Button onClick={reVerify} disabled={verifying}>
          <RefreshCw className={`h-3.5 w-3.5 ${verifying ? "animate-spin" : ""}`} />
          {verifying ? "Verifying Chain…" : "Re-Verify Cryptographic Chain"}
        </Button>
      </div>

      {/* Chain Integrity Banner */}
      {verification.valid ? (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/35 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                Chain Integrity Verified — 0 Tampered Entries ({verification.totalEntries} linked records)
              </p>
              <p className="text-xs font-mono text-emerald-800/90 dark:text-emerald-300/90 break-all">
                Head Hash (#{verification.latestSeq}): {verification.headHash}
              </p>
            </div>
          </div>
          {lastVerifiedAt && (
            <span className="text-[11px] text-emerald-700 dark:text-emerald-300 shrink-0">
              Verified {new Date(lastVerifiedAt).toLocaleTimeString("en-IN")}
            </span>
          )}
        </div>
      ) : (
        <NoticeBanner tone="rose" title={`TAMPERING DETECTED AT SEQUENCE #${verification.brokenAtSeq}`}>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{verification.reason}</span>
          </div>
        </NoticeBanner>
      )}

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by action, actor, startup, or SHA-256 hash…"
          className="pl-10 rounded-full"
        />
      </div>

      {/* Ledger Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-zinc-50/80 dark:bg-zinc-900/50 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-medium">Seq</th>
                <th className="px-4 py-3 font-medium">Action &amp; Actor</th>
                <th className="px-4 py-3 font-medium">Summary</th>
                <th className="px-4 py-3 font-medium">Hash Chain (`prev → entry`)</th>
                <th className="px-4 py-3 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
              {filtered.map((e) => (
                <tr key={e.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40 align-top">
                  <td className="px-4 py-3 font-mono font-semibold text-zinc-500">#{e.seq}</td>
                  <td className="px-4 py-3 space-y-1">
                    <Badge
                      tone={
                        e.action.includes("deleted") || e.action.includes("revoked")
                          ? "rose"
                          : e.action.includes("reviewed") || e.action.includes("mfa")
                            ? "emerald"
                            : e.action.includes("auth")
                              ? "violet"
                              : "blue"
                      }
                    >
                      {e.action}
                    </Badge>
                    <p className="text-[11px] text-zinc-500">{e.actor}</p>
                  </td>
                  <td className="px-4 py-3 max-w-md">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">{e.summary}</p>
                    {e.startupSlug && e.startupName && (
                      <Link
                        href={`/startups/${e.startupSlug}`}
                        className="text-[11px] text-[#0071e3] dark:text-[#2997ff] hover:underline"
                      >
                        {e.startupName}
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-zinc-500 space-y-0.5">
                    <div className="flex items-center gap-1">
                      <Link2 className="h-3 w-3 text-zinc-400 shrink-0" />
                      <span>prev: {e.prevHash.slice(0, 14)}…</span>
                    </div>
                    <div className="text-zinc-800 dark:text-zinc-200 font-semibold">
                      hash: {e.entryHash.slice(0, 14)}…
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right text-zinc-500 whitespace-nowrap">
                    {new Date(e.createdAt).toLocaleString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
