"use client";

import { useState } from "react";
import Link from "next/link";
import { Ban, Check, Copy, ExternalLink, FolderLock, Link2, RefreshCw, Shield, Trash2 } from "lucide-react";
import { ROLE_META, type DataRoomRole, type LinkState } from "@/lib/dataroom";
import type { DocumentRow, ShareLinkRow, StartupRow } from "@/lib/queries";
import { Badge, Button, Card, Field, Input, NoticeBanner, Select } from "@/components/ui/primitives";

export type ShareLinkWithState = ShareLinkRow & { state: LinkState };

interface Props {
  startup: StartupRow;
  documents: DocumentRow[];
  shareLinks: ShareLinkWithState[];
  onRefresh: () => Promise<void>;
}

const STATE_TONE: Record<LinkState, "emerald" | "amber" | "rose"> = {
  active: "emerald",
  expired: "amber",
  revoked: "rose",
};

export function DataRoomTab({ startup, documents, shareLinks, onRefresh }: Props) {
  const [recipientLabel, setRecipientLabel] = useState("");
  const [role, setRole] = useState<DataRoomRole>("investor");
  const [documentId, setDocumentId] = useState<string>("all");
  const [expiresInDays, setExpiresInDays] = useState<string>("7");
  const [watermark, setWatermark] = useState("");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [filterState, setFilterState] = useState<"all" | LinkState>("all");
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; msg: string } | null>(null);

  const docsById = new Map(documents.map((d) => [d.id, d]));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/startups/${startup.slug}/links`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          recipientLabel: recipientLabel.trim(),
          role,
          documentId: documentId === "all" ? null : documentId,
          expiresInDays: Number(expiresInDays) || 7,
          watermark: watermark.trim() || undefined,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to create link");
      setRecipientLabel("");
      setWatermark("");
      await onRefresh();
      setFeedback({ tone: "ok", msg: "Simulated expiring watermark link created." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Failed to create link" });
    } finally {
      setCreating(false);
    }
  };

  const mutateLink = async (id: string, action: "revoke" | "extend") => {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/links/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, extendDays: 7 }),
      });
      if (!res.ok) throw new Error("Failed to update link");
      await onRefresh();
      setFeedback({ tone: "ok", msg: action === "revoke" ? "Link revoked immediately." : "Link reactivated for +7 days." });
    } catch (err) {
      setFeedback({ tone: "err", msg: err instanceof Error ? err.message : "Action failed" });
    } finally {
      setBusyId(null);
    }
  };

  const deleteLink = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/links/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete link");
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const copyShareUrl = async (token: string) => {
    const url = `${window.location.origin}/share/${token}`;
    await navigator.clipboard.writeText(url);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 1800);
  };

  const visibleLinks = filterState === "all" ? shareLinks : shareLinks.filter((l) => l.state === filterState);

  return (
    <div className="space-y-6">
      <NoticeBanner tone="blue" title="Data-Room Sharing Simulator Mode — No External File Hosting">
        This module simulates role-based data-room access (Founder, CA/CS, Investor, Auditor), expiring links, instant revocation, and dynamic recipient watermarks using synthetic metadata. No real external files are uploaded or transmitted.
      </NoticeBanner>

      {feedback && (
        <div
          className={`rounded-2xl px-4 py-2.5 text-xs font-medium border ${
            feedback.tone === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-200"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Create Mock Link Form */}
        <Card className="lg:col-span-5 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <Link2 className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
              Generate Mock Expiring Share Link
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Assign a role, expiry window, and watermark overlay. Preview the recipient experience live via the generated link.
            </p>
          </div>

          <form onSubmit={handleCreate} className="space-y-3.5">
            <Field label="Recipient Label">
              <Input
                required
                value={recipientLabel}
                onChange={(e) => setRecipientLabel(e.target.value)}
                placeholder="e.g. Series A Legal Diligence Counsel (synthetic)"
              />
            </Field>

            <Field label="Role-Based Access Level" hint={ROLE_META[role].permissions}>
              <Select value={role} onChange={(e) => setRole(e.target.value as DataRoomRole)}>
                <option value="founder">Founder — Full room &amp; link controls</option>
                <option value="ca_cs">CA / CS — Secretarial registers &amp; compliance pack</option>
                <option value="investor">Investor — Watermarked read-only diligence</option>
                <option value="auditor">Auditor — Read-only statutory audit view</option>
              </Select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Scope">
                <Select value={documentId} onChange={(e) => setDocumentId(e.target.value)}>
                  <option value="all">Entire Data Room ({documents.length} items)</option>
                  {documents.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Expires In (Days)">
                <Select value={expiresInDays} onChange={(e) => setExpiresInDays(e.target.value)}>
                  <option value="1">24 Hours (1 day)</option>
                  <option value="7">7 Days</option>
                  <option value="14">14 Days</option>
                  <option value="30">30 Days</option>
                </Select>
              </Field>
            </div>

            <Field label="Watermark Text (Optional)" hint="Auto-generated with role & company name if left blank">
              <Input
                value={watermark}
                onChange={(e) => setWatermark(e.target.value)}
                placeholder={`CONFIDENTIAL · ${ROLE_META[role].label.toUpperCase()} · ${startup.name}`}
              />
            </Field>

            <Button type="submit" disabled={creating} className="w-full">
              {creating ? "Creating Mock Link…" : "Create Watermarked Link"}
            </Button>
          </form>
        </Card>

        {/* Right: Document Index */}
        <Card className="lg:col-span-7 overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between">
            <h4 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <FolderLock className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
              Synthetic Data-Room Index
            </h4>
            <Badge tone="neutral">{documents.length} placeholders</Badge>
          </div>
          <div className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
            {documents.map((doc) => (
              <div key={doc.id} className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{doc.name}</p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">{doc.description}</p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <Badge tone="neutral">{doc.category}</Badge>
                  <p className="text-[11px] text-zinc-400">{doc.sizeLabel}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Share Links Table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200/70 dark:border-zinc-800/70 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Share Links, Watermarks &amp; Revocation Control
            </h4>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Click &ldquo;Preview&rdquo; on any active, expired, or revoked link to test the recipient watermarked gate.
            </p>
          </div>
          <div className="flex gap-1.5">
            {(["all", "active", "expired", "revoked"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterState(st)}
                className={`rounded-full px-3 py-1 text-[11px] font-medium capitalize transition cursor-pointer ${
                  filterState === st
                    ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
          {visibleLinks.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-zinc-500">No share links match this status filter.</div>
          ) : (
            visibleLinks.map((l) => {
              const roleMeta = ROLE_META[l.role as DataRoomRole] ?? ROLE_META.investor;
              const docName = l.documentId ? docsById.get(l.documentId)?.name ?? "Single document" : "Full Data Room";
              return (
                <div key={l.id} className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{l.recipientLabel}</span>
                      <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                      <Badge tone={STATE_TONE[l.state]}>{l.state.toUpperCase()}</Badge>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Scope: <strong className="text-zinc-700 dark:text-zinc-300">{docName}</strong> ·{" "}
                      {l.revokedAt
                        ? `Revoked on ${new Date(l.revokedAt).toLocaleDateString("en-IN")}`
                        : `Expires ${new Date(l.expiresAt).toLocaleDateString("en-IN")}`}
                    </p>
                    <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 bg-zinc-100/80 dark:bg-zinc-900 inline-block px-2 py-0.5 rounded-md max-w-full truncate">
                      Watermark: {l.watermark}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Link
                      href={`/share/${l.token}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Preview
                    </Link>
                    <Button variant="secondary" size="sm" onClick={() => copyShareUrl(l.token)}>
                      {copiedToken === l.token ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedToken === l.token ? "Copied" : "Copy"}
                    </Button>
                    {l.state === "active" ? (
                      <Button variant="danger" size="sm" disabled={busyId === l.id} onClick={() => mutateLink(l.id, "revoke")}>
                        <Ban className="h-3.5 w-3.5" />
                        Revoke
                      </Button>
                    ) : (
                      <Button variant="secondary" size="sm" disabled={busyId === l.id} onClick={() => mutateLink(l.id, "extend")}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        Re-enable (+7d)
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" disabled={busyId === l.id} onClick={() => deleteLink(l.id)} aria-label="Delete link">
                      <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-rose-500" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}
