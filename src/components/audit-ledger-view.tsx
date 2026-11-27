"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Link2, RefreshCw, Search, ShieldAlert } from "lucide-react";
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
    <div className="mx-auto max-w-6xl px-4 sm:px-8 py-10 space-y-7">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f766e] dark:text-[#14b8a6]">
            Cryptographic Corporate Audit Trail
          </p>
          <h1 className="font-editorial text-4xl sm:text-[46px] leading-[1.05] text-[#141413] dark:text-[#f5f4f0]">
            SHA-256 Audit Ledger
          </h1>
          <p className="text-sm text-[#52514c] dark:text-[#98a1ab] max-w-2xl leading-relaxed">
            Every cap-table mutation, secretarial draft generation, CA/CS human review sign-off, data-room revocation, and authentication event chains <code className="font-mono text-xs">prevHash → entryHash</code>.
          </p>
        </div>

        <Button onClick={reVerify} disabled={verifying}>
          <RefreshCw className={`h-3.5 w-3.5 ${verifying ? "animate-spin" : ""}`} />
          {verifying ? "Verifying Chain…" : "Re-Verify Chain"}
        </Button>
      </div>

      {verification.valid ? (
        <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] border-l-2 border-l-[#0f766e] dark:border-l-[#14b8a6] bg-[#f3f1ec]/90 dark:bg-[#141820] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-[#0f766e] dark:text-[#14b8a6] shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-semibold text-[#141413] dark:text-[#f5f4f0]">
                Chain Integrity Verified — 0 Tampered Entries ({verification.totalEntries} linked records)
              </p>
              <p className="text-[11px] font-num text-[#787670] dark:text-[#8c96a2] break-all">
                Head Hash (#{verification.latestSeq}): {verification.headHash}
              </p>
            </div>
          </div>
          {lastVerifiedAt && (
            <span className="text-[11px] font-num text-[#0f766e] dark:text-[#2dd4bf] shrink-0">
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

      <div className="relative max-w-md">
        <Search className="h-4 w-4 text-[#8c8a84] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by action, actor, startup, or SHA-256 hash…"
          className="pl-10"
        />
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f8f7f4] dark:bg-[#0e1116] text-[11px] uppercase tracking-[0.08em] text-[#787670]">
              <tr>
                <th className="px-5 py-3.5 font-medium">Seq</th>
                <th className="px-4 py-3.5 font-medium">Action &amp; Actor</th>
                <th className="px-4 py-3.5 font-medium">Summary</th>
                <th className="px-4 py-3.5 font-medium">Hash Chain (`prev → entry`)</th>
                <th className="px-5 py-3.5 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {filtered.map((e) => (
                <tr key={e.id} className="hover:bg-[#f8f7f4]/80 dark:hover:bg-white/[0.025] align-top">
                  <td className="px-5 py-3.5 font-num font-semibold text-[#787670]">#{e.seq}</td>
                  <td className="px-4 py-3.5 space-y-1">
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
                    <p className="text-[11px] text-[#787670]">{e.actor}</p>
                  </td>
                  <td className="px-4 py-3.5 max-w-md">
                    <p className="font-medium text-[#141413] dark:text-[#f5f4f0]">{e.summary}</p>
                    {e.startupSlug && e.startupName && (
                      <Link
                        href={`/startups/${e.startupSlug}`}
                        className="text-[11px] text-[#0f766e] dark:text-[#2dd4bf] hover:underline"
                      >
                        {e.startupName}
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-num text-[10px] text-[#787670] space-y-0.5">
                    <div className="flex items-center gap-1">
                      <Link2 className="h-3 w-3 text-[#8c8a84] shrink-0" />
                      <span>prev: {e.prevHash.slice(0, 14)}…</span>
                    </div>
                    <div className="text-[#141413] dark:text-[#f5f4f0] font-semibold">
                      hash: {e.entryHash.slice(0, 14)}…
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right font-num text-[#787670] whitespace-nowrap">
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
