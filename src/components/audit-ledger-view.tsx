"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download, Link2, RefreshCw, Search, ShieldAlert } from "lucide-react";
import type { AuditChainVerification } from "@/lib/security/audit-chain";
import type { AuditWhere } from "@/lib/audit/view";
import { Badge, Button, Card, Input, NoticeBanner } from "@/components/ui/primitives";

export interface AuditEntryItem extends Partial<AuditWhere> {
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
  const [show, setShow] = useState<"all" | "documents" | "views" | "vpn">("all");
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
    const shown = entries.filter((e) =>
      show === "all"
        ? true
        : show === "vpn"
          ? Boolean(e.vpnSuspected)
          : show === "views"
            ? e.category === "view"
            : e.category === "document" || e.category === "export",
    );
    if (!q) return shown;
    return shown.filter(
      (e) =>
        (e.ip ?? "").includes(q) ||
        (e.actorEmail ?? "").toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.action.toLowerCase().includes(q) ||
        e.actor.toLowerCase().includes(q) ||
        (e.startupName ?? "").toLowerCase().includes(q) ||
        e.entryHash.toLowerCase().includes(q),
    );
  }, [entries, query, show]);

  return (
    <div className="page space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2">
          <h1 className="page-title text-fg">
            Audit log
          </h1>
          <p className="text-sm text-fg-secondary max-w-2xl leading-relaxed">
            Every change, document and sensitive view, with who did it, for which account and from which IP. Each entry is chained to the last so nobody can quietly edit history.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- API route download, not a page */}
          <a href="/api/audit?export=csv" className="btn btn-secondary" title="Entries you can see, with their hashes and a chain check">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- API route download, not a page */}
          <a href="/api/audit?export=json" className="btn btn-ghost" title="Full entries for independent verification">
            JSON
          </a>
          <Button onClick={reVerify} disabled={verifying}>
            <RefreshCw className={`h-3.5 w-3.5 ${verifying ? "animate-spin" : ""}`} />
            {verifying ? "Checking the chain…" : "Check the chain again"}
          </Button>
        </div>
      </div>

      {verification.valid ? (
        <div className="rounded-xl border border-line border-l-2 border-l-accent bg-surface-subtle/90 dark:bg-surface-subtle px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-accent shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-semibold text-fg">
                Chain intact: {verification.totalEntries} linked entries, none changed
              </p>
              <p className="text-xs font-num text-fg-muted break-all">
                Latest hash (#{verification.latestSeq}): {verification.headHash}
              </p>
            </div>
          </div>
          {lastVerifiedAt && (
            <span className="text-xs font-num text-accent shrink-0">
              Verified {new Date(lastVerifiedAt).toLocaleTimeString("en-IN")}
            </span>
          )}
        </div>
      ) : (
        <NoticeBanner tone="rose" title={`Tampering detected at entry #${verification.brokenAtSeq}`}>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{verification.reason}</span>
          </div>
        </NoticeBanner>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
      <div className="relative max-w-md flex-1">
        <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by action, person, email, IP, company or hash"
          className="pl-10"
        />
      </div>
        <label className="flex items-center gap-2 text-sm text-fg-secondary">
          <span>Show</span>
          <select
            value={show}
            onChange={(e) => setShow(e.target.value as typeof show)}
            className="field w-auto"
          >
            <option value="all">Everything</option>
            <option value="documents">Documents and exports</option>
            <option value="views">Sensitive views</option>
            <option value="vpn">VPN or proxy flagged</option>
          </select>
        </label>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-subtle font-medium text-xs text-fg-muted">
              <tr>
                <th className="px-5 py-3.5 font-medium">Seq</th>
                <th className="px-4 py-3.5 font-medium">Action and person</th>
                <th className="px-4 py-3.5 font-medium">Summary</th>
                <th className="px-4 py-3.5 font-medium">From</th>
                <th className="px-4 py-3.5 font-medium">Hash chain</th>
                <th className="px-5 py-3.5 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {filtered.map((e) => (
                <tr key={e.id} className="hover:bg-surface-subtle/80 dark:hover:bg-white/[0.025] align-top">
                  <td className="px-5 py-3.5 font-num font-semibold text-fg-muted">#{e.seq}</td>
                  <td className="px-4 py-3.5 space-y-1">
                    <Badge
                      tone={
                        // Red is only for money being lost (DESIGN.md): removals get amber, sign-ins stay neutral.
                        e.action.includes("deleted") || e.action.includes("revoked")
                          ? "amber"
                          : e.action.includes("reviewed") || e.action.includes("mfa")
                            ? "emerald"
                            : e.action.includes("auth")
                              ? "neutral"
                              : "blue"
                      }
                    >
                      {e.action}
                    </Badge>
                    <p className="text-xs text-fg-muted">{e.actor}</p>
                    {e.actorEmail && <p className="text-xs text-fg-faint break-all">{e.actorEmail}</p>}
                    {e.actorOrg && <p className="text-xs text-fg-faint">for {e.startupName ?? "this account"}, from {e.actorOrg}</p>}
                  </td>
                  <td className="px-4 py-3.5 max-w-md">
                    <p className="font-medium text-fg">{e.summary}</p>
                    {e.startupSlug && e.startupName && (
                      <Link
                        href={`/startups/${e.startupSlug}`}
                        className="text-xs text-accent hover:underline"
                      >
                        {e.startupName}
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-fg-muted space-y-0.5 min-w-[160px]">
                    {e.ip ? (
                      <>
                        <p className="font-num text-fg break-all">
                          {e.ip}
                          {e.country ? ` · ${e.country}` : ""}
                        </p>
                        {e.network && <p className="break-words">{e.network}</p>}
                        <p
                          className={e.vpnSuspected ? "font-semibold text-due" : "text-fg-faint"}
                          title={e.vpnReasons?.join("\n") || undefined}
                        >
                          {e.networkLabel}
                        </p>
                      </>
                    ) : (
                      <p className="text-fg-faint">Not recorded</p>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-num text-xs text-fg-muted space-y-0.5">
                    <div className="flex items-center gap-1">
                      <Link2 className="h-3 w-3 text-fg-muted shrink-0" />
                      <span>prev: {e.prevHash.slice(0, 14)}…</span>
                    </div>
                    <div className="text-fg font-semibold">
                      hash: {e.entryHash.slice(0, 14)}…
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right font-num text-fg-muted whitespace-nowrap">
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
