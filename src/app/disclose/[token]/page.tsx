import type { Metadata } from "next";
import { DisclosureFormLazy } from "@/components/filings/lazy";

export const metadata: Metadata = {
  title: "Director disclosure — Stakethread",
  robots: { index: false, follow: false },
};

/** Public page for the one-time MBP-1 / DIR-8 link. The token is checked by /api/disclose/[token]. */
export default async function DisclosePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <DisclosureFormLazy token={token} />;
}
