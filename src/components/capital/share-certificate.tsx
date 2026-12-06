import { fmtDay, fmtInr2, fmtNum } from "@/lib/format";

export interface CertificateData {
  certNo: number;
  allottee: string;
  kind: string;
  series: string;
  quantity: number;
  distinctive: string;
  date: string;
  folio: string | null;
}

/**
 * One share certificate in Form SH-1 (Companies Act s.46, Share Capital Rules r.5). Printed by the company from
 * its registers, and by an investor for their own holding only.
 */
export function ShareCertificate({
  company,
  cert: c,
}: {
  company: { name: string; cin: string; city: string; state: string; faceValueInr: number };
  cert: CertificateData;
}) {
  const paidUp = company.faceValueInr;
  return (
    <article className="cert-sheet mx-auto max-w-[820px] rounded-2xl border-[3px] border-double border-fg/40 bg-white p-8 text-[13px] leading-relaxed text-black shadow-sm sm:p-10">
      <div className="text-center">
        <p className="text-[11px] tracking-[0.2em] text-neutral-600">FORM NO. SH-1</p>
        <p className="text-[11px] text-neutral-600">
          [Pursuant to sub-section (3) of section 46 of the Companies Act, 2013 and rule 5(2) of the Companies (Share Capital and Debentures) Rules, 2014]
        </p>
        <h2 className="mt-4 text-2xl font-semibold tracking-tight">SHARE CERTIFICATE</h2>
        <p className="mt-3 text-lg font-semibold uppercase">{company.name}</p>
        <p className="text-[12px] text-neutral-700">CIN: {company.cin}</p>
        <p className="text-[12px] text-neutral-700">
          Registered office: {company.city}, {company.state}
        </p>
      </div>

      <p className="mt-6 text-justify">
        This is to certify that the person(s) named in this Certificate is/are the Registered Holder(s) of the within mentioned share(s)
        bearing the distinctive number(s) herein specified in the above named Company subject to the Memorandum and Articles of
        Association of the Company and that the amount endorsed herein has been paid up on each such share.
      </p>

      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-neutral-300 py-4 sm:grid-cols-3">
        <Item label="Class of shares">{c.kind === "equity" ? "Equity shares" : `${c.series} (preference shares)`}</Item>
        <Item label="Nominal value per share">{fmtInr2(company.faceValueInr)}</Item>
        <Item label="Amount paid up per share">{fmtInr2(paidUp)}</Item>
        <Item label="Register folio no.">{c.folio || "________"}</Item>
        <Item label="Certificate no.">{String(c.certNo).padStart(4, "0")}</Item>
        <Item label="Date of allotment">{fmtDay(c.date)}</Item>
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
        Note: No transfer of the share(s) comprised in this certificate can be registered unless accompanied by this certificate. Draft
        generated from the register of allotments; check before signing.
      </p>
    </article>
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
