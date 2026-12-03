import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BillingConsole } from "@/components/billing/billing-console";
import { isPlanCode, normalizeCompanyCount } from "@/lib/billing/catalog";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/security/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plans and billing", robots: { index: false } };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ plan?: string; companies?: string }> }) {
  const sp = await searchParams;
  const session = verifySessionToken((await cookies()).get(SESSION_COOKIE_NAME)?.value);
  if (!session) {
    const next = `/billing${sp.plan ? `?plan=${encodeURIComponent(sp.plan)}${sp.companies ? `&companies=${encodeURIComponent(sp.companies)}` : ""}` : ""}`;
    redirect(`/auth?next=${encodeURIComponent(next)}`);
  }
  const plan = isPlanCode(sp.plan) ? sp.plan : null;
  return <BillingConsole initialPlan={plan} initialCompanies={normalizeCompanyCount("firm", Number(sp.companies ?? 10))} />;
}
