import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePageStartupAccess } from "@/lib/access/server";
import { getInstruments, getLedgerData } from "@/lib/queries";
import { buildRegisters } from "@/lib/registers/registers";
import { PrintCertificatesButton } from "@/components/capital/print-certificates";
import { ShareCertificate } from "@/components/capital/share-certificate";
import { auditRequestFromHeaders, recordSensitiveView } from "@/lib/audit/trail";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Share certificates (Form SH-1)" };

/**
 * Draft share certificates in Form SH-1 (Companies Act s.46, Share Capital Rules r.5), one per allotment,
 * built from the register of allotments so the distinctive numbers match the registers.
 */
export default async function CertificatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ holder?: string }>;
}) {
  const { slug } = await params;
  const { holder } = await searchParams;
  const ctx = await requirePageStartupAccess(slug, "company:read", `/capital/${slug}/certificates`);
  if (!ctx.permissions.has("captable:read")) redirect(`/founder/${slug}`);
  const startup = ctx.startup!;
  const ledger = await getLedgerData(startup);
  const instruments = await getInstruments(startup.id);
  const registers = buildRegisters({
    company: { name: startup.name, cin: startup.cin, faceValueInr: startup.faceValueInr },
    events: ledger.events,
    instruments,
    stakeholders: ledger.stakeholders,
  });
  const folios = new Map(ledger.stakeholders.map((s) => [s.name.trim().toLowerCase(), s.folio]));
  const all = registers.allotments.map((a, i) => ({ ...a, certNo: i + 1 }));
  const certs = holder ? all.filter((a) => a.allottee.trim().toLowerCase() === holder.trim().toLowerCase()) : all;
  const holders = [...new Set(all.map((a) => a.allottee))].sort();
  // Certificates carry holders' names, folios and distinctive numbers: a sensitive view.
  await recordSensitiveView(await auditRequestFromHeaders(), ctx, {
    action: "certificates.viewed",
    resourceType: "share_certificates",
    resourceId: holder ? `${startup.id}:${holder.trim().toLowerCase()}` : startup.id,
    summary: holder ? `Viewed share certificates (SH-1) of ${holder}` : "Viewed all share certificates (SH-1)",
  });

  return (
    <div className="page space-y-6">
      <header className="no-print flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2 max-w-2xl">
          <p className="eyebrow">
            <Link href={`/capital/${slug}`} className="hover:underline">Capital</Link> · {startup.name}
          </p>
          <h1 className="page-title text-fg">Share certificates (Form SH-1)</h1>
          <p className="text-[15px] text-fg-secondary">
            One draft certificate per allotment, with the distinctive numbers from your register. Issue within two months of
            allotment (s.56(4)), signed by two directors, or a director and the company secretary. Physical certificates attract
            stamp duty under your state&apos;s stamp law.
          </p>
        </div>
        <PrintCertificatesButton startupSlug={slug} holder={holder ?? null} count={certs.length} />
      </header>

      <nav className="no-print flex flex-wrap gap-2" aria-label="Filter by holder">
        <Link href={`/capital/${slug}/certificates`} className={`chip ${!holder ? "bg-fg text-canvas" : "bg-surface-subtle text-fg-secondary border-line"}`}>
          All ({all.length})
        </Link>
        {holders.map((h) => (
          <Link
            key={h}
            href={`/capital/${slug}/certificates?holder=${encodeURIComponent(h)}`}
            className={`chip ${holder?.toLowerCase() === h.toLowerCase() ? "bg-fg text-canvas" : "bg-surface-subtle text-fg-secondary border-line"}`}
          >
            {h}
          </Link>
        ))}
      </nav>

      {certs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-5 text-[14px] text-fg-muted">No allotments on the register yet.</p>
      ) : (
        <div className="cert-print space-y-6">
          {certs.map((c) => (
            <ShareCertificate
              key={c.certNo}
              company={startup}
              cert={{ ...c, folio: folios.get(c.allottee.trim().toLowerCase()) || null }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
