import type { Metadata } from "next";
import Link from "next/link";
import { requirePageSession } from "@/lib/access/server";
import { Card } from "@/components/ui/primitives";
import { OrbitNote } from "@/components/brand/OrbitMascot";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "No access", robots: { index: false } };

const AREAS: Record<string, string> = {
  hr: "Team and payroll",
  finance: "Contractor payouts and earlier books",
  legal: "Contracts",
  secretarial: "Board and secretarial work",
};

/** Shown instead of a 404 when someone in the organisation opens an area their role doesn't include. */
export default async function NoAccessPage({ searchParams }: { searchParams: Promise<{ area?: string }> }) {
  await requirePageSession("/no-access");
  const { area } = await searchParams;
  const label = (area && AREAS[area]) || "This page";
  return (
    <div className="page max-w-2xl">
      <Card className="p-6">
        <OrbitNote
          pose="think"
          title={`${label} isn't part of your role`}
          action={
            <Link href="/dashboard" className="btn btn-secondary">
              Back to Today
            </Link>
          }
        >
          It holds salaries, bank or contract details, so only people given access to it can open it. Ask an owner or admin of your
          organisation to give you access in Team &amp; roles.
        </OrbitNote>
      </Card>
    </div>
  );
}
