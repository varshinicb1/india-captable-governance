import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePageStartupAccess } from "@/lib/access/server";
import { getInstruments, getLedgerData } from "@/lib/queries";
import { buildRegisters } from "@/lib/registers/registers";
import { fmtInr2, fmtNum } from "@/lib/format";
import { PrintCertificatesButton } from "@/components/capital/print-certificates";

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
        <PrintCertificatesButton />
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
          {certs.map((c) => {
            const paidUp = startup.faceValueInr;
            return (
              <article
                key={c.certNo}
                className="cert-sheet mx-auto max-w-[820px] rounded-2xl border-[3px] border-double border-fg/40 bg-white p-8 text-[13px] leading-relaxed text-black shadow-sm sm:p-10"
              >
                <div className="text-center">
                  <p className="text-[11px] tracking-[0.2em] text-neutral-600">FORM NO. SH-1</p>
                  <p className="text-[11px] text-neutral-600">[Pursuant to sub-section (3) of section 46 of the Companies Act, 2013 and rule 5(2) of the Companies (Share Capital and Debentures) Rules, 2014]</p>
                  <h2 className="mt-4 text-2xl font-semibold tracking-tight">SHARE CERTIFICATE</h2>
                  <p className="mt-3 text-lg font-semibold uppercase">{startup.name}</p>
                  <p className="text-[12px] text-neutral-700">CIN: {startup.cin}</p>
                  <p className="text-[12px] text-neutral-700">Registered office: {startup.city}, {startup.state}</p>
                </div>

                <p className="mt-6 text-justify">
                  This is to certify that the person(s) named in this Certificate is/are the Registered Holder(s) of the within mentioned
                  share(s) bearing the distinctive number(s) herein specified in the above named Company subject to the Memorandum and
                  Articles of Association of the Company and that the amount endorsed herein has been paid up on each such share.
                </p>

                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-neutral-300 py-4 sm:grid-cols-3">
                  <Item label="Class of shares">{c.kind === "equity" ? "Equity shares" : `${c.series} (preference shares)`}</Item>
                  <Item label="Nominal value per share">{fmtInr2(startup.faceValueInr)}</Item>
                  <Item label="Amount paid up per share">{fmtInr2(paidUp)}</Item>
                  <Item label="Register folio no.">{folios.get(c.allottee.trim().toLowerCase()) || "________"}</Item>
                  <Item label="Certificate no.">{String(c.certNo).padStart(4, "0")}</Item>
                  <Item label="Date of allotment">{c.date}</Item>
                </dl>

                <table className="mt-5 w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-neutral-400 text-left">
                      <th className="py-2 pr-3 font-semibold">Name(s) of holder(s)</th>
                      <th className="py-2 pr-3 font-semibold text-right">No. of shares</th>
                      <th className="py-2 font-semibold">Distinctive no(s).</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="py-2 pr-3">{c.allottee}</td>
                      <td className="py-2 pr-3 text-right font-num">{fmtNum(c.quantity)}</td>
                      <td className="py-2 font-num">{c.distinctive || "________ to ________"}</td>
                    </tr>
                  </tbody>
                </table>

                <p className="mt-8">Given under the common seal of the Company (if any) / signed on ____________ (date).</p>
                <div className="mt-12 grid grid-cols-3 gap-6 text-center text-[12px]">
                  <span className="border-t border-neutral-500 pt-1">Director</span>
                  <span className="border-t border-neutral-500 pt-1">Director</span>
                  <span className="border-t border-neutral-500 pt-1">Company Secretary / Authorised signatory</span>
                </div>
                <p className="mt-8 text-[11px] text-neutral-600">
                  Note: No transfer of the share(s) comprised in this certificate can be registered unless accompanied by this
                  certificate. Draft generated from the register of allotments; check before signing.
                </p>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-neutral-500">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
