import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock, FileText, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { getLinkByToken, linkState, ROLE_META, toDomain, type DataRoomRole } from "@/lib/queries";
import { buildCapTable } from "@/lib/domain/captable";
import { fmtNum, fmtPct } from "@/lib/format";
import { Badge, Card, NoticeBanner } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function SharePreviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await getLinkByToken(token);
  if (!data) notFound();

  const { link, startup, document: singleDoc, documents, instruments } = data;
  const state = linkState(link);
  const roleMeta = ROLE_META[link.role as DataRoomRole] ?? ROLE_META.investor;
  const visibleDocs = singleDoc ? [singleDoc] : documents;
  const cap = buildCapTable(instruments.map(toDomain));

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

      <div className="relative z-20 mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/startups/${startup.slug}?tab=dataroom`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Data-Room Controls
          </Link>
          <div className="flex items-center gap-2">
            <Badge tone="amber">Data-Room Simulator Preview</Badge>
            <Badge tone={roleMeta.tone}>Role: {roleMeta.label}</Badge>
          </div>
        </div>

        <Card className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200/70 dark:border-zinc-800/70">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">{startup.name}</h1>
              <p className="text-xs font-mono text-zinc-500 mt-0.5">{startup.cin}</p>
            </div>
            <div className="text-xs text-zinc-500 sm:text-right space-y-1">
              <div className="flex sm:justify-end items-center gap-1.5">
                {state === "active" ? (
                  <Badge tone="emerald">
                    <ShieldCheck className="h-3 w-3" /> ACTIVE LINK
                  </Badge>
                ) : state === "revoked" ? (
                  <Badge tone="rose">
                    <ShieldAlert className="h-3 w-3" /> REVOKED
                  </Badge>
                ) : (
                  <Badge tone="amber">
                    <Clock className="h-3 w-3" /> EXPIRED
                  </Badge>
                )}
              </div>
              <p>Recipient: {link.recipientLabel}</p>
            </div>
          </div>

          {state !== "active" ? (
            <div className="py-12 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <Lock className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-semibold">
                {state === "revoked" ? "This data-room link has been revoked" : "This data-room link has expired"}
              </h2>
              <p className="text-xs text-zinc-500 max-w-md mx-auto leading-relaxed">
                {state === "revoked"
                  ? `Access was revoked on ${link.revokedAt ? new Date(link.revokedAt).toLocaleString("en-IN") : "record"}. Contact the company's Founder or CS team for a fresh link.`
                  : `This mock share link expired on ${new Date(link.expiresAt).toLocaleString("en-IN")}.`}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <NoticeBanner tone="blue" title={`Active Watermark: ${link.watermark}`}>
                <strong>Role Permissions ({roleMeta.label}):</strong> {roleMeta.permissions}. Expires on{" "}
                {new Date(link.expiresAt).toLocaleString("en-IN")}. Simulator mode only — no actual binary files are hosted or downloaded.
              </NoticeBanner>

              <div className="space-y-3">
                <h2 className="text-sm font-semibold tracking-tight">Shared Documents ({visibleDocs.length})</h2>
                <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 rounded-2xl border border-zinc-200/70 dark:border-zinc-800/70 overflow-hidden">
                  {visibleDocs.map((doc) => (
                    <div key={doc.id} className="px-4 py-3.5 flex items-start justify-between gap-4 bg-white/60 dark:bg-zinc-950/60">
                      <div className="flex items-start gap-3">
                        <FileText className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff] shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-semibold">{doc.name}</p>
                          <p className="text-[11px] text-zinc-500 mt-0.5">{doc.description}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <Badge tone="neutral">{doc.category}</Badge>
                        <p className="text-[10px] text-zinc-400 mt-1">{doc.sizeLabel}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Read-Only Watermarked Cap-Table Snapshot */}
              <div className="space-y-3">
                <h2 className="text-sm font-semibold tracking-tight">Read-Only Synthetic Cap-Table Snapshot</h2>
                <div className="overflow-x-auto rounded-2xl border border-zinc-200/70 dark:border-zinc-800/70">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="bg-zinc-50 dark:bg-zinc-900/60 text-[11px] uppercase tracking-wider text-zinc-500">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Stakeholder</th>
                        <th className="px-4 py-2.5 font-medium text-right">FD Shares</th>
                        <th className="px-4 py-2.5 font-medium text-right">Ownership</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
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
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
