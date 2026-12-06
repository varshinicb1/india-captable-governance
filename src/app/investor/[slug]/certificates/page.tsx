import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { auditCertificateView, ownCertificates } from "@/lib/investor/access";
import { requirePageInvestor } from "@/lib/investor/page";
import { PrintCertificatesButton } from "@/components/capital/print-certificates";
import { ShareCertificate } from "@/components/capital/share-certificate";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your share certificates", robots: { index: false } };

/** The investor's own SH-1 certificates, numbered as in the company's register. Nobody else's. */
export default async function InvestorCertificatesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { ctx, link } = await requirePageInvestor(slug, `/investor/${slug}/certificates`);
  const certs = await ownCertificates(link.startup, link.holder);
  if (certs.length > 0) await auditCertificateView(link, ctx.user, await headers(), certs.length);
  const s = link.startup;
  return (
    <div className="page space-y-6">
      <header className="no-print flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2 max-w-2xl">
          <Link href={`/investor/${slug}`} className="text-[13px] text-fg-muted hover:text-fg hover:underline">
            {s.name}
          </Link>
          <h1 className="page-title text-fg">Your share certificates</h1>
          <p className="text-[15px] text-fg-secondary">
            Form SH-1 for each allotment to {link.holder || "you"}, with the distinctive numbers from the company&apos;s register. The signed
            original is the one the company issues; this copy is for your records.
          </p>
        </div>
        {certs.length > 0 && <PrintCertificatesButton startupSlug={slug} holder={link.holder} count={certs.length} own />}
      </header>
      {certs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-5 text-[14px] text-fg-muted">No certificates on the register for your name yet.</p>
      ) : (
        <div className="cert-print space-y-6">
          {certs.map((c) => (
            <ShareCertificate key={c.certNo} company={s} cert={{ ...c, allottee: link.holder }} />
          ))}
        </div>
      )}
    </div>
  );
}
