"use client";

import { useState } from "react";
import { EmptyState } from "@/components/brand/RiveAsset";
import Link from "next/link";
import { toast } from "sonner";
import { Ban, Check, Copy, ExternalLink, FolderLock, Link2, RefreshCw, Shield, Trash2 } from "lucide-react";
import { ROLE_META, type DataRoomRole, type LinkState } from "@/lib/dataroom";
import type { DocumentRow, ShareLinkRow, StartupRow } from "@/lib/queries";
import { Badge, Button, Card, Field, Input, Select } from "@/components/ui/primitives";
import { FileVault } from "./file-vault";
import { DdIndexCard, LinkActivityRow, QuestionsInbox, useDataRoomInsights } from "./dataroom-insights";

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
  const [allowDownload, setAllowDownload] = useState(true);
  const insights = useDataRoomInsights(startup.slug);

  const docsById = new Map(documents.map((d) => [d.id, d]));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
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
          allowDownload,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not create the link.");
      setRecipientLabel("");
      setWatermark("");
      await Promise.all([onRefresh(), insights.reload()]);
      toast.success("Share link created and added to the audit log.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the link.");
    } finally {
      setCreating(false);
    }
  };

  const mutateLink = async (id: string, action: "revoke" | "extend") => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/links/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, extendDays: 7 }),
      });
      if (!res.ok) throw new Error("Could not update the link.");
      await onRefresh();
      toast.success(action === "revoke" ? "Link revoked." : "Link extended by 7 days.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const deleteLink = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/links/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Could not delete the link.");
      await onRefresh();
      toast.success("Share link deleted.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusyId(null);
    }
  };

  const copyShareUrl = async (token: string) => {
    const url = `${window.location.origin}/share/${token}`;
    await navigator.clipboard.writeText(url);
    setCopiedToken(token);
    toast.success("Share link copied.");
    setTimeout(() => setCopiedToken(null), 1800);
  };

  const visibleLinks = filterState === "all" ? shareLinks : shareLinks.filter((l) => l.state === filterState);

  return (
    <div className="space-y-6">
      <FileVault slug={startup.slug} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-5 p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg flex items-center gap-2">
              <Link2 className="h-4 w-4 text-accent" />
              Share the data room
            </h2>
            <p className="text-xs text-fg-muted mt-0.5">
              Choose who it is for, what they can see, and when access ends. Every page they open carries a watermark with their name.
            </p>
          </div>

          <form onSubmit={handleCreate} className="space-y-3.5">
            <Field label="Recipient">
              <Input
                required
                value={recipientLabel}
                onChange={(e) => setRecipientLabel(e.target.value)}
                placeholder="e.g. Series A legal counsel"
              />
            </Field>

            <Field label="Access level" hint={ROLE_META[role].permissions}>
              <Select value={role} onChange={(e) => setRole(e.target.value as DataRoomRole)}>
                <option value="founder">Founder: full data room</option>
                <option value="ca_cs">CA / CS: registers and compliance pack</option>
                <option value="investor">Investor: read-only diligence</option>
                <option value="auditor">Auditor: read-only audit view</option>
              </Select>
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Scope">
                <Select value={documentId} onChange={(e) => setDocumentId(e.target.value)}>
                  <option value="all">Entire data room</option>
                  {documents.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Expires in">
                <Select value={expiresInDays} onChange={(e) => setExpiresInDays(e.target.value)}>
                  <option value="1">24 hours</option>
                  <option value="7">7 days</option>
                  <option value="14">14 days</option>
                  <option value="30">30 days</option>
                </Select>
              </Field>
            </div>

            <Field label="Watermark text (optional)">
              <Input
                value={watermark}
                onChange={(e) => setWatermark(e.target.value)}
                placeholder={`CONFIDENTIAL · ${ROLE_META[role].label.toUpperCase()} · ${startup.name}`}
              />
            </Field>

            <label className="flex items-start gap-2 text-xs text-fg-secondary cursor-pointer">
              <input type="checkbox" checked={allowDownload} onChange={(e) => setAllowDownload(e.target.checked)} className="mt-0.5" />
              <span>
                Allow downloads. Turn off for view-only access: PDFs and images open in the browser, and every view is logged.
              </span>
            </label>

            <Button type="submit" disabled={creating} className="w-full">
              {creating ? "Creating link…" : "Create share link"}
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-7 overflow-hidden">
          <div className="px-6 py-4 border-b border-line flex items-center justify-between">
            <h4 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <FolderLock className="h-4 w-4 text-accent" />
              Data room index
            </h4>
            <Badge tone="neutral">{documents.length} items</Badge>
          </div>
          <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            {documents.map((doc) => (
              <div key={doc.id} className="px-6 py-4 flex items-start justify-between gap-4 hover:bg-surface-subtle/80 dark:hover:bg-white/[0.025]">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-fg">{doc.name}</p>
                  <p className="text-xs text-fg-muted mt-0.5">{doc.description}</p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <Badge tone="neutral">{doc.category}</Badge>
                  <p className="text-xs font-num text-fg-muted">{doc.sizeLabel}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold tracking-tight flex items-center gap-2">
              <Shield className="h-4 w-4 text-accent" />
              Share links
            </h4>
            <p className="text-xs text-fg-muted">Preview what a recipient sees, extend access, or revoke it at any time.</p>
          </div>
          <div className="flex gap-1.5">
            {(["all", "active", "expired", "revoked"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterState(st)}
                className={`rounded-lg px-3 py-1 text-xs font-medium capitalize transition cursor-pointer ${
                  filterState === st
                    ? "bg-surface text-fg shadow-[0_1px_2px_rgba(46,38,24,0.12)]"
                    : "bg-surface-subtle text-fg-secondary hover:bg-black/[0.08] dark:bg-white/[0.06]"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {visibleLinks.length === 0 ? (
            <EmptyState compact kind="search" title="No links match this filter">Try another status above.</EmptyState>
          ) : (
            visibleLinks.map((l) => {
              const roleMeta = ROLE_META[l.role as DataRoomRole] ?? ROLE_META.investor;
              const docName = l.documentId ? docsById.get(l.documentId)?.name ?? "Single document" : "Entire data room";
              return (
                <div key={l.id} className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-fg">{l.recipientLabel}</span>
                      <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                      <Badge tone={STATE_TONE[l.state]}>{l.state.toUpperCase()}</Badge>
                    </div>
                    <p className="text-xs text-fg-muted">
                      Scope: <strong className="text-fg-secondary">{docName}</strong> ·{" "}
                      {l.revokedAt
                        ? `Revoked ${new Date(l.revokedAt).toLocaleDateString("en-IN")}`
                        : `Expires ${new Date(l.expiresAt).toLocaleDateString("en-IN")}`}
                    </p>
                    <p className="text-xs font-num text-fg-muted bg-surface-subtle inline-block px-2.5 py-0.5 rounded-md max-w-full truncate">
                      Watermark: {l.watermark}
                    </p>
                    {insights.data && (
                      <LinkActivityRow
                        slug={startup.slug}
                        linkId={l.id}
                        analytics={insights.data.analytics[l.id]}
                        allowDownload={insights.data.allowDownload[l.id] ?? true}
                        onChanged={() => void insights.reload()}
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Link
                      href={`/share/${l.token}`}
                      className="btn btn-secondary btn-sm"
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
                        +7d
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" disabled={busyId === l.id} onClick={() => deleteLink(l.id)} aria-label="Delete link">
                      <Trash2 className="h-3.5 w-3.5 text-fg-muted hover:text-late" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>

      {insights.data && (
        <>
          <QuestionsInbox
            slug={startup.slug}
            questions={insights.data.questions}
            links={shareLinks}
            onChanged={() => void insights.reload()}
          />
          <DdIndexCard index={insights.data.ddIndex} />
        </>
      )}
    </div>
  );
}
