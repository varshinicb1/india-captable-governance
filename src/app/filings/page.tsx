import type { Metadata } from "next";
import { getFirmFilingQueue } from "@/lib/filings/queue";
import { requirePageDataScope } from "@/lib/access/server";
import { FilingQueue } from "@/components/filings/filing-queue";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Filing queue — Stakethread",
  description: "PAS-3, MGT-14, FC-GPR, FC-TRS, SH-7 and FLA packs across every client, generated from their registers.",
};

export default async function FilingsPage() {
  const { scope } = await requirePageDataScope("/filings", "filings:read");
  const companies = await getFirmFilingQueue(undefined, scope.startupIds);
  return <FilingQueue companies={companies} />;
}
