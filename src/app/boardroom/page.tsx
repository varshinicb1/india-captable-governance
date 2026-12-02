import { Suspense } from "react";
import type { Metadata } from "next";
import { getLetterhead, listCompanies } from "@/lib/ops/store";
import { listBoardMeetings } from "@/lib/ops/extended-store";
import { BoardroomHub } from "@/components/ops/boardroom-hub";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Boardroom, Resolutions & Minute Book — SutraLedger OS",
  description:
    "Manage India Companies Act Board Meetings and US Delaware DGCL §141(f) Written Consents with signed minutes and audit logging.",
};

export default async function BoardroomPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const [activeCompany, companies, meetings] = await Promise.all([
    getLetterhead(company),
    listCompanies(),
    listBoardMeetings(company),
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-[#71717a]">Loading Boardroom…</div>}>
      <BoardroomHub
        key={activeCompany.id}
        activeCompany={activeCompany}
        companies={companies}
        initialMeetings={meetings}
      />
    </Suspense>
  );
}
