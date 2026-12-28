import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock, Download, Eye, FileText, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { getLinkByToken, linkState, ROLE_META, toDomain, type DataRoomRole } from "@/lib/queries";
import { buildCapTable } from "@/lib/domain/captable";
import { fmtNum, fmtPct } from "@/lib/format";
import { Badge, Card, NoticeBanner } from "@/components/ui/primitives";
import { listFiles } from "@/lib/files/vault";
import { formatBytes } from "@/lib/files/policy";
import { getAllowDownload } from "@/lib/dataroom/store";
import { isInlineViewable } from "@/lib/dataroom/share-access";
import { ShareHeartbeat, ShareQuestions } from "@/components/dataroom/share-room-extras";

export const dynamic = "force-dynamic";

export default async function SharePreviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await getLinkByToken(token);
  if (!data) notFound();

  const { link, startup, documents: visibleDocs, instruments } = data;
  const state = linkState(link);
  const roleMeta = ROLE_META[link.role as DataRoomRole] ?? ROLE_META.investor;
  const cap = buildCapTable(instruments.map(toDomain));
  const vaultFiles = state === "active" && !link.documentId ? await listFiles(startup.id) : [];
  const allowDownload = state === "active" ? await getAllowDownload(link.id) : false;

  return (
    <div className="relative min-h-screen overflow-hidden py-10 px-4 sm:px-6 lg:px-8">
      {/* Subtle diagonal repeating watermark overlay when active */}
      {state === "active" && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none fixed inset-0 z-10 overflow-hidden opacity-[0.06] dark:opacity-[0.09] flex flex-wrap items-center justify-center gap-16 -rotate-12 scale-125"
        >
          {Array.from({ length: 18 }).map((_, idx) => (
            <span key={idx} className="text-sm font-mono font-bold tracking-widest uppercase whitespace-nowrap">
              {link.watermark}
            </span>
          ))}
        </div>
      )}

      {state === "active" && <ShareHeartbeat token={token} />}
      <div className="relative z-20 mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/startups/${startup.slug}?tab=dataroom`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-fg"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to data room
          </Link>
          <div className="flex items-center gap-2">
            <Badge tone={roleMeta.tone}>Role: {roleMeta.label}</Badge>
          </div>
        </div>

        <Card className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line/70 dark:border-line/70">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">{startup.name}</h1>
              <p className="text-xs font-mono text-fg-muted mt-0.5">{startup.cin}</p>
            </div>
            <div className="text-xs text-fg-muted sm:text-right space-y-1">
              <div className="flex sm:justify-end items-center gap-1.5">
                {state === "active" ? (
                  <Badge tone="emerald">
                    <ShieldCheck className="h-3 w-3" /> Active
                  </Badge>
                ) : state === "revoked" ? (
                  <Badge tone="rose">
                    <ShieldAlert className="h-3 w-3" /> Revoked
                  </Badge>
                ) : (
                  <Badge tone="amber">
                    <Clock className="h-3 w-3" /> Expired
                  </Badge>
                )}
              </div>
              <p>Recipient: {link.recipientLabel}</p>
            </div>
          </div>

          {state !== "active" ? (
            <div className="py-12 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-late-soft dark:bg-late-soft text-late dark:text-late flex items-center justify-center">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-semibold">
                {state === "revoked" ? "This link has been revoked" : "This link has expired"}
              </h2>
              <p className="text-xs text-fg-muted max-w-md mx-auto leading-relaxed">
                {state === "revoked"
                  ? `Access was revoked on ${link.revokedAt ? new Date(link.revokedAt).toLocaleString("en-IN") : "record"}. Ask the company for a new link.`
                  : `This link expired on ${new Date(link.expiresAt).toLocaleString("en-IN")}. Ask the company for a new link.`}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <NoticeBanner tone="blue" title={`Shared with ${link.recipientLabel}`}>
                <strong>{roleMeta.label} access:</strong> {roleMeta.permissions}. Access ends on{" "}
                {new Date(link.expiresAt).toLocaleString("en-IN")}. {allowDownload ? "Views and downloads are logged." : "Downloads are turned off for this link; you can view files in your browser. Views are logged."}
              </NoticeBanner>

              <div className="space-y-3">
                <h2 className="text-sm font-semibold tracking-tight">Documents ({visibleDocs.length + vaultFiles.length})</h2>
                <div className="divide-y divide-line/70 dark:divide-line/70 rounded-2xl border border-line/70 dark:border-line/70 overflow-hidden">
                  {visibleDocs.map((doc) => (
                    <div key={doc.id} className="px-4 py-3.5 flex items-start justify-between gap-4 bg-white/60 dark:bg-surface/60">
                      <div className="flex items-start gap-3">
                        <FileText className="h-4 w-4 text-accent shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-semibold">{doc.name}</p>
                          <p className="text-xs text-fg-muted mt-0.5">{doc.description}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <Badge tone="neutral">{doc.category}</Badge>
                        <p className="text-xs text-fg-faint mt-1">{doc.sizeLabel}</p>
                      </div>
                    </div>
                  ))}
                  {vaultFiles.map((f) => (
                    <div key={f.id} className="px-4 py-3.5 flex items-start justify-between gap-4 bg-white/60 dark:bg-surface/60">
                      <div className="flex items-start gap-3 min-w-0">
                        <FileText className="h-4 w-4 text-accent shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{f.name}</p>
                          <p className="text-xs text-fg-muted mt-0.5">
                            {f.categoryLabel} · {formatBytes(f.sizeBytes)}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        {isInlineViewable(f.mimeType) && (
                          <a
                            className="btn btn-secondary btn-sm"
                            href={`/api/share/${encodeURIComponent(token)}/files/${f.id}?view=1`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </a>
                        )}
                        {allowDownload && (
                          <a className="btn btn-secondary btn-sm" href={`/api/share/${encodeURIComponent(token)}/files/${f.id}`}>
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Read-only cap table, for data-room links only: a link to one document never shows it. */}
              {!link.documentId && (
                <div className="space-y-3">
                  <h2 className="text-sm font-semibold tracking-tight">Cap table (read only)</h2>
                  <div className="overflow-x-auto rounded-2xl border border-line/70 dark:border-line/70">
                    <table className="w-full text-left text-xs tabular-nums">
                      <thead className="bg-surface-subtle text-xs text-fg-muted">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Stakeholder</th>
                          <th className="px-4 py-2.5 font-medium text-right">Fully diluted shares</th>
                          <th className="px-4 py-2.5 font-medium text-right">Ownership</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/60 dark:divide-line/60">
                        {cap.holdings.map((h) => (
                          <tr key={`${h.holder}-${h.holderType}`}>
                            <td className="px-4 py-2.5 font-medium">{h.holder}</td>
                            <td className="px-4 py-2.5 text-right">{fmtNum(h.fdShares)}</td>
                            <td className="px-4 py-2.5 text-right font-semibold">{fmtPct(h.fdPct)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <ShareQuestions token={token} files={vaultFiles.map((f) => ({ id: f.id, name: f.name }))} />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
