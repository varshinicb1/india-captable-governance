import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { areaFilter } from "@/lib/access/ops-scope";
import { listOpsDocuments } from "@/lib/ops/store";
import { listBoardMeetings } from "@/lib/ops/extended-store";
import { ApprovalInbox, type ApprovalItem } from "@/components/approve/approval-inbox";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Approvals" };

const PREVIEW_CHARS = 6000;

/** Phone-first inbox: everything waiting for the signed-in person's signature or approval. */
export default async function ApprovePage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/approve");
  const view = areaFilter(access.ctx.permissions);
  const [documents, meetings] = await Promise.all([
    listOpsDocuments(access.companyId).then((r) => view.documents(r)),
    listBoardMeetings(access.companyId).then((r) => view.only("secretarial", r)),
  ]);
  const q = `?company=${encodeURIComponent(access.companyId)}`;

  const items: ApprovalItem[] = [
    ...documents
      .filter((d) => d.status === "review")
      .map(
        (d): ApprovalItem => ({
          id: `doc:${d.id}`,
          kind: "document",
          recordId: d.id,
          title: d.title,
          subtitle: d.counterparty || "Document",
          when: "Ready to sign",
          urgent: true,
          preview: d.bodyText.slice(0, PREVIEW_CHARS),
          truncated: d.bodyText.length > PREVIEW_CHARS,
          href: `/studio${q}`,
        }),
      ),
    ...meetings
      .filter((m) => m.status === "held")
      .map(
        (m): ApprovalItem => ({
          id: `meeting:${m.id}`,
          kind: "minutes",
          recordId: m.id,
          title: `Minutes: ${m.meetingTitle}`,
          subtitle: `${m.meetingType} on ${new Date(`${m.meetingDate}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`,
          when: "Minutes pending",
          urgent: true,
          preview: `${m.agendaSummary}\n\nQuorum: ${m.quorumStatus}`,
          truncated: false,
          href: `/boardroom${q}`,
        }),
      ),
  ];
  // Drafts are listed after, so nothing half-written is signed by mistake.
  const drafts = documents.filter((d) => d.status === "draft").length;

  return <ApprovalInbox items={items} draftCount={drafts} signerName={access.ctx.name} studioHref={`/studio${q}`} />;
}
