"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Plus, Printer, Trash2 } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { api, todayIso } from "@/components/firm/shared";
import {
  CERT_KINDS,
  CERT_LABELS,
  directorsCertificate,
  loansCertificate,
  netWorthCertificate,
  netWorthValue,
  shareholdingCertificate,
  turnoverCertificate,
  type CertKind,
  type CertSigner,
  type Certificate,
  type DirectorIn,
  type Holding,
  type LoanIn,
  type NetWorthIn,
  type TurnoverIn,
} from "@/lib/cacs/certificates";

interface CertData {
  company: { name: string; cin: string; address: string };
  holdings: Holding[];
  directors: DirectorIn[];
  letterhead: { name: string; tagline: string; address: string; email: string; phone: string; website: string; logoDataUrl: string; accent: string };
  canUdin: boolean;
}

const SIGNER_KEY = "stakethread.cert.signer";
const emptySigner = (firmName: string): CertSigner => ({
  firmName,
  firmRegNo: "",
  memberName: "",
  membershipNo: "",
  body: "CA",
  place: "",
  date: todayIso(),
  udin: "",
  purpose: "",
  addressee: "To whom it may concern",
});
const amount = (s: string) => {
  const n = Number(s.replace(/[,\s₹]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** Common CA/CS certificates, a few clicks each, printed on the firm's letterhead. */
export default function CertificatesPanel({ clients }: { clients: Array<{ id: string; name: string }> }) {
  const [startupId, setStartupId] = useState(clients[0]?.id ?? "");
  const [kind, setKind] = useState<CertKind>("shareholding");
  const [data, setData] = useState<CertData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asOn, setAsOn] = useState(todayIso());
  const [signer, setSigner] = useState<CertSigner>(emptySigner(""));
  const [loans, setLoans] = useState<Array<{ lender: string; facility: string; sanctioned: string; outstanding: string; security: string }>>([]);
  const [years, setYears] = useState<Array<{ year: string; revenue: string }>>([{ year: "", revenue: "" }]);
  const [source, setSource] = useState("the audited financial statements");
  const [nw, setNw] = useState({ paidUp: "", premium: "", reserves: "", pl: "", deductions: "" });

  const load = useCallback(async () => {
    if (!startupId) return;
    try {
      const d = await api<CertData>(`/api/cacs?view=cert&startupId=${encodeURIComponent(startupId)}`);
      setData(d);
      setError(null);
      setSigner((s) => {
        if (s.firmName) return s;
        try {
          const saved = JSON.parse(localStorage.getItem(SIGNER_KEY) ?? "null") as Partial<CertSigner> | null;
          if (saved) return { ...emptySigner(d.letterhead.name), ...saved, date: todayIso(), udin: "", purpose: "", addressee: "To whom it may concern" };
        } catch {
          /* private mode */
        }
        return emptySigner(d.letterhead.name);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load this client.");
    }
  }, [startupId]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const nwIn: NetWorthIn = { paidUpCapitalInr: amount(nw.paidUp), securitiesPremiumInr: amount(nw.premium), freeReservesInr: amount(nw.reserves), profitLossBalanceInr: amount(nw.pl), deductionsInr: amount(nw.deductions) };

  const cert: Certificate | null = useMemo(() => {
    if (!data) return null;
    const company = data.company;
    if (kind === "shareholding") return shareholdingCertificate(company, asOn, data.holdings, signer);
    if (kind === "directors") return directorsCertificate(company, asOn, data.directors, signer);
    if (kind === "loans")
      return loansCertificate(
        company,
        asOn,
        loans.map<LoanIn>((l) => ({ lender: l.lender, facility: l.facility, sanctionedInr: l.sanctioned ? amount(l.sanctioned) : null, outstandingInr: amount(l.outstanding), security: l.security })),
        signer,
      );
    if (kind === "turnover") return turnoverCertificate(company, years.map<TurnoverIn>((y) => ({ year: y.year, revenueInr: amount(y.revenue) })), signer, source);
    return netWorthCertificate(company, asOn, nwIn, signer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, kind, asOn, signer, loans, years, source, nw]);

  const print = async () => {
    if (!cert || cert.missing.length) return;
    try {
      localStorage.setItem(SIGNER_KEY, JSON.stringify({ firmName: signer.firmName, firmRegNo: signer.firmRegNo, memberName: signer.memberName, membershipNo: signer.membershipNo, body: signer.body, place: signer.place }));
    } catch {
      /* ignore */
    }
    try {
      const r = await api<{ udinLogged: boolean }>("/api/cacs", {
        method: "POST",
        body: JSON.stringify({ action: "certificate", startupId, kind, udin: signer.udin, memberName: signer.memberName, membershipNo: signer.membershipNo, body: signer.body === "CS" ? "icsi" : "icai", issuedOn: signer.date }),
      });
      if (r.udinLogged) toast.success("UDIN added to your UDIN log.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't record this certificate.");
      return;
    }
    window.print();
  };

  if (clients.length === 0) return <Card className="p-6 text-sm text-fg-secondary">Add a client first. Certificates are drawn from a client&apos;s cap table and registers.</Card>;
  if (error) return <Card className="p-6 text-sm text-fg-secondary">{error}</Card>;

  const lh = data?.letterhead;
  const set = (k: keyof CertSigner) => (e: { target: { value: string } }) => setSigner({ ...signer, [k]: e.target.value });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <style>{`@media print { body * { visibility: hidden !important; } #cert-sheet, #cert-sheet * { visibility: visible !important; } #cert-sheet { position: absolute; inset: 0 auto auto 0; width: 100%; box-shadow: none !important; border: 0 !important; } .cert-review { display: none !important; } @page { size: A4; margin: 16mm; } }`}</style>
      <div className="space-y-4 print:hidden">
        <Card className="p-5 space-y-3">
          <Field label="Client">
            <Select value={startupId} onChange={(e) => setStartupId(e.target.value)}>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Certificate">
            <Select value={kind} onChange={(e) => setKind(e.target.value as CertKind)}>
              {CERT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {CERT_LABELS[k].title}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-xs text-fg-muted">{CERT_LABELS[kind].blurb}</p>
          {kind !== "turnover" && (
            <Field label={kind === "networth" ? "Balance sheet date" : "As on"}>
              <Input type="date" value={asOn} onChange={(e) => setAsOn(e.target.value)} />
            </Field>
          )}
        </Card>

        {kind === "loans" && (
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-fg">Loans outstanding</h3>
            {loans.map((l, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 border-b border-line pb-3">
                <Input className="col-span-2" placeholder="Lender" value={l.lender} onChange={(e) => setLoans(loans.map((x, j) => (j === i ? { ...x, lender: e.target.value } : x)))} aria-label="Lender" />
                <Input placeholder="Facility (term loan, OD…)" value={l.facility} onChange={(e) => setLoans(loans.map((x, j) => (j === i ? { ...x, facility: e.target.value } : x)))} aria-label="Facility" />
                <Input placeholder="Security / charge" value={l.security} onChange={(e) => setLoans(loans.map((x, j) => (j === i ? { ...x, security: e.target.value } : x)))} aria-label="Security" />
                <Input inputMode="decimal" placeholder="Sanctioned ₹" value={l.sanctioned} onChange={(e) => setLoans(loans.map((x, j) => (j === i ? { ...x, sanctioned: e.target.value } : x)))} aria-label="Sanctioned amount" />
                <span className="flex gap-1">
                  <Input inputMode="decimal" placeholder="Outstanding ₹" value={l.outstanding} onChange={(e) => setLoans(loans.map((x, j) => (j === i ? { ...x, outstanding: e.target.value } : x)))} aria-label="Outstanding amount" />
                  <button type="button" aria-label="Remove loan" onClick={() => setLoans(loans.filter((_, j) => j !== i))} className="btn btn-ghost btn-icon btn-sm">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </span>
              </div>
            ))}
            <button type="button" onClick={() => setLoans([...loans, { lender: "", facility: "", sanctioned: "", outstanding: "", security: "" }])} className="inline-flex items-center gap-1 text-sm underline underline-offset-4 text-fg cursor-pointer">
              <Plus className="h-4 w-4" aria-hidden /> Add a loan
            </button>
            {loans.length === 0 && <p className="text-xs text-fg-muted">With no loans added, the certificate says the company had no borrowings.</p>}
          </Card>
        )}

        {kind === "turnover" && (
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-fg">Turnover by year</h3>
            {years.map((y, i) => (
              <div key={i} className="grid grid-cols-[7rem_1fr_auto] gap-2">
                <Input placeholder="2025-26" value={y.year} onChange={(e) => setYears(years.map((x, j) => (j === i ? { ...x, year: e.target.value } : x)))} aria-label="Financial year" />
                <Input inputMode="decimal" placeholder="Revenue ₹" value={y.revenue} onChange={(e) => setYears(years.map((x, j) => (j === i ? { ...x, revenue: e.target.value } : x)))} aria-label="Revenue from operations" />
                <button type="button" aria-label="Remove year" onClick={() => setYears(years.filter((_, j) => j !== i))} className="btn btn-ghost btn-icon btn-sm">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            <button type="button" onClick={() => setYears([...years, { year: "", revenue: "" }])} className="inline-flex items-center gap-1 text-sm underline underline-offset-4 text-fg cursor-pointer">
              <Plus className="h-4 w-4" aria-hidden /> Add a year
            </button>
            <Field label="Based on">
              <Input value={source} onChange={(e) => setSource(e.target.value)} />
            </Field>
          </Card>
        )}

        {kind === "networth" && (
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-fg">From the audited balance sheet</h3>
            {(
              [
                ["paidUp", "Paid-up share capital"],
                ["premium", "Securities premium"],
                ["reserves", "Reserves out of profits"],
                ["pl", "Profit and loss balance (minus if debit)"],
                ["deductions", "Accumulated losses, deferred and misc. expenditure not written off"],
              ] as const
            ).map(([k, label]) => (
              <Field key={k} label={label}>
                <Input inputMode="decimal" value={nw[k]} onChange={(e) => setNw({ ...nw, [k]: e.target.value })} placeholder="₹" />
              </Field>
            ))}
            <p className="text-sm text-fg">
              Net worth <span className="font-num font-semibold">₹{netWorthValue(nwIn).toLocaleString("en-IN")}</span>
            </p>
          </Card>
        )}

        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-fg">Signed by</h3>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Firm">
              <Input value={signer.firmName} onChange={set("firmName")} />
            </Field>
            <Field label={signer.body === "CA" ? "FRN" : "Firm reg. no."}>
              <Input value={signer.firmRegNo} onChange={set("firmRegNo")} />
            </Field>
            <Field label="Member">
              <Input value={signer.memberName} onChange={set("memberName")} />
            </Field>
            <Field label="Membership no.">
              <Input value={signer.membershipNo} onChange={set("membershipNo")} />
            </Field>
            <Field label="Profession">
              <Select value={signer.body} onChange={(e) => setSigner({ ...signer, body: e.target.value as "CA" | "CS" })}>
                <option value="CA">Chartered Accountant</option>
                <option value="CS">Company Secretary</option>
              </Select>
            </Field>
            <Field label="UDIN">
              <Input value={signer.udin} onChange={set("udin")} className="font-mono" maxLength={30} />
            </Field>
            <Field label="Place">
              <Input value={signer.place} onChange={set("place")} />
            </Field>
            <Field label="Date">
              <Input type="date" value={signer.date} onChange={set("date")} />
            </Field>
          </div>
          <Field label="Addressed to">
            <Input value={signer.addressee} onChange={set("addressee")} />
          </Field>
          <Field label="Purpose (optional)" hint="Printed in the use restriction, e.g. 'submission to HDFC Bank for a term loan'.">
            <Textarea rows={2} value={signer.purpose} onChange={set("purpose")} />
          </Field>
        </Card>
      </div>

      <div className="space-y-3 min-w-0">
        {cert && (
          <div className="cert-review print:hidden rounded-2xl border border-due/30 bg-due-soft p-4 space-y-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-fg">
              <AlertTriangle className="h-4 w-4 text-due" aria-hidden /> Check before you sign
            </p>
            <ul className="list-disc pl-5 text-xs text-fg-secondary space-y-1">
              {cert.reviewNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            {cert.missing.length > 0 && <p className="text-xs text-fg">Still needed: {cert.missing.join(", ")}.</p>}
          </div>
        )}

        {!data || !cert || !lh ? (
          <div className="skeleton h-[36rem] rounded-2xl" aria-busy />
        ) : (
          <div id="cert-sheet" className="bg-white text-black rounded-2xl border border-line shadow-sm p-6 sm:p-10 text-[13px] leading-relaxed overflow-x-auto">
            <header className="flex items-start gap-4 pb-4 mb-6 border-b-2" style={{ borderColor: lh.accent || "currentColor" }}>
              {lh.logoDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={lh.logoDataUrl} alt="" className="h-14 w-14 object-contain shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-lg font-semibold">{signer.firmName || lh.name}</p>
                {lh.tagline && <p className="text-xs">{lh.tagline}</p>}
                <p className="text-xs">{[lh.address, lh.phone, lh.email, lh.website].filter(Boolean).join(" · ")}</p>
              </div>
            </header>
            {cert.addressee && <p className="mb-4">{cert.addressee}</p>}
            <h3 className="text-center font-semibold underline mb-4">{cert.title.toUpperCase()}</h3>
            {cert.paragraphs.map((p) => (
              <p key={p} className="mb-3">
                {p}
              </p>
            ))}
            {cert.table && (
              <table className="w-full border-collapse my-4 text-[12px]">
                <thead>
                  <tr>
                    {cert.table.head.map((h, i) => (
                      <th key={h} className={`border border-black/40 px-2 py-1.5 font-semibold ${cert.table!.numeric.includes(i) ? "text-right" : "text-left"}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cert.table.rows.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((c, i) => (
                        <td key={i} className={`border border-black/40 px-2 py-1.5 ${cert.table!.numeric.includes(i) ? "text-right font-num" : ""}`}>
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {cert.table.total && (
                    <tr className="font-semibold">
                      {cert.table.total.map((c, i) => (
                        <td key={i} className={`border border-black/40 px-2 py-1.5 ${cert.table!.numeric.includes(i) || i === cert.table!.total!.length - 1 ? "text-right font-num" : ""}`}>
                          {c}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            )}
            {cert.closing.map((p) => (
              <p key={p} className="mb-3">
                {p}
              </p>
            ))}
            <div className="mt-10 space-y-0.5">
              <p>For {signer.firmName || lh.name}</p>
              <p>{signer.body === "CA" ? "Chartered Accountants" : "Company Secretaries"}{signer.firmRegNo ? ` · ${signer.body === "CA" ? "FRN " : ""}${signer.firmRegNo}` : ""}</p>
              <div className="h-14" />
              <p className="font-semibold">{signer.memberName || "[Name]"}</p>
              <p>Membership No. {signer.membershipNo || "[number]"}</p>
              <p>UDIN: {signer.udin || "[to be generated]"}</p>
              <p>Place: {signer.place || "[place]"}</p>
              <p>Date: {signer.date}</p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 print:hidden">
          {!signer.udin && <span className="text-xs text-fg-muted">Add the UDIN before printing the final copy.</span>}
          <Button onClick={() => void print()} disabled={!cert || cert.missing.length > 0}>
            <Printer className="h-4 w-4" aria-hidden /> Print or save as PDF
          </Button>
        </div>
      </div>
    </div>
  );
}
