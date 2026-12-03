import type { Metadata } from "next";
import { VerifyEmailPanel } from "@/components/auth/verify-email-panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirm email — Stakethread", referrer: "no-referrer" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string; kind?: string }> }) {
  const { token, kind } = await searchParams;
  return <VerifyEmailPanel token={(token ?? "").slice(0, 200)} kind={kind === "email_change" ? "email_change" : "verify"} />;
}
