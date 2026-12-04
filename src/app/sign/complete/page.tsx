import type { Metadata } from "next";
import Link from "next/link";
import { MascotSlot } from "@/components/marketing/mascot-slot";

export const metadata: Metadata = {
  title: "Signed",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * Where Leegality sends a signer after Aadhaar eSign or DSC (the redirectUrl on their signing link).
 * It carries no data: the signature itself is read back from Leegality by the company's app.
 */
export default function SignCompletePage() {
  return (
    <main className="ledger-paper min-h-[100dvh] bg-canvas flex items-center justify-center px-4 py-12">
      <div className="surface-card max-w-md w-full p-8 text-center space-y-4">
        <MascotSlot pose="cheer" size={112} label="Dhaagu cheering" />
        <h1 className="page-title text-fg">You&apos;ve signed</h1>
        <p className="text-sm text-fg-secondary">
          Your signature is recorded. Leegality will email you the signed copy and its audit trail once everyone has signed. You can close this page.
        </p>
        <p className="text-[13px] text-fg-muted">Dhaagu: &ldquo;Ek aur gaanth pakki.&rdquo;</p>
        <Link href="/" className="text-[13px] text-fg-secondary underline underline-offset-2">
          About Stakethread
        </Link>
      </div>
    </main>
  );
}
