import type { Metadata } from "next";
import { SignDocumentLazy as SignDocument } from "@/components/board/lazy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Review and sign — Stakethread",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Public signing page: the token in the URL is the only key, and all data loads from /api/sign/[token]. */
export default async function SignPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SignDocument token={token} />;
}
