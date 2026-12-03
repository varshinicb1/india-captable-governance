import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { getLetterhead} from "@/lib/ops/store";
import { listBoardMeetings } from "@/lib/ops/extended-store";
import { BoardroomHubLazy as BoardroomHub } from "@/components/board/lazy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Boardroom, Resolutions & Minute Book — Stakethread",
  description:
    "Board meetings, minutes, resolutions by circulation and in-app e-signatures.",
};

export default async function BoardroomPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/boardroom", "secretarial");
  const companyId = access.companyId;
  const [activeCompany, companies, meetings] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listBoardMeetings(companyId),
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading Boardroom…</div>}>
      <BoardroomHub
        key={activeCompany.id}
        activeCompany={activeCompany}
        companies={companies}
        initialMeetings={meetings}
      />
    </Suspense>
  );
}
