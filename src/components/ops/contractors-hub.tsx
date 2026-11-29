"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { BriefcaseBusiness, CheckCircle2, FileText, Plus, Send, ShieldAlert, X } from "lucide-react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { OpsContractorRecord } from "@/lib/ops/extended-store";
import { fmtMoney } from "@/lib/ops/templates";
import { CompanySwitcher } from "./company-switcher";

interface ContractorsHubProps {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialContractors: OpsContractorRecord[];
}

export function ContractorsHub({ activeCompany, companies, initialContractors }: ContractorsHubProps) {
  const [contractors, setContractors] = useState<OpsContractorRecord[]>(initialContractors);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);

  const isUs = activeCompany.jurisdiction === "US";
  const cur = activeCompany.currency;

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [roleScope, setRoleScope] = useState("");
  const [taxRegime, setTaxRegime] = useState(
    isUs ? "US Form W-9 / 1099-NEC" : "India Sec 194J (10% TDS)",
  );
  const [taxId, setTaxId] = useState("");
  const [monthlyRate, setMonthlyRate] = useState(isUs ? "6000" : "120000");

  const stats = useMemo(() => {
    const monthlySpend = contractors.reduce((s, c) => s + c.monthlyRate, 0);
    const ipSigned = contractors.filter((c) => c.ipAssigned).length;
    return { monthlySpend, ipSigned };
  }, [contractors]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/ops/contractors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompany.id,
          fullName,
          email,
          roleScope,
          taxRegime,
          taxId,
          monthlyRate: Number(monthlyRate),
          ipAssigned: true,
        }),
      });
      const data = (await res.json()) as { contractors?: OpsContractorRecord[]; error?: string };
      if (!res.ok || !data.contractors) throw new Error(data.error || "Could not add contractor.");
      setContractors(data.contractors);
      setModalOpen(false);
      setFullName("");
      setEmail("");
      setRoleScope("");
      setTaxId("");
      toast.success("Contractor added with tax & IP compliance tracking.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add contractor.");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePay = async (c: OpsContractorRecord) => {
    setPayingId(c.id);
    try {
      const res = await fetch("/api/ops/contractors", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contractorId: c.id }),
      });
      if (!res.ok) throw new Error("Failed to post contractor payout.");
      toast.success(`Posted ${fmtMoney(c.monthlyRate, cur)} payout to ${c.fullName} in Finance Ledger & Audit Chain.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Payout failed.");
    } finally {
      setPayingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-5 space-y-5">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[#0f1b16] dark:text-[#fafafa]"
          >
            Contractors, Vendors &amp; IP Compliance
          </h1>
          <p className="text-xs text-[#6f7a74] mt-0.5">
            {isUs
              ? "US Form W-9 / 1099-NEC tracking, PIIA work-for-hire IP verification & 1-click vendor payouts."
              : "India Section 194J / 194C TDS tracking, IP assignment verification & 1-click payouts."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-3.5 py-2 text-xs font-semibold shadow-2xs shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Contractor</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#e4e4e7] dark:divide-white/[0.08]">
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Active Contractors</p>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-1.5">{contractors.length}</p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Monthly Retainer Run-Rate</p>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-1.5">
            {fmtMoney(stats.monthlySpend, cur)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">IP Assignment / PIIA Coverage</p>
          <p className="text-2xl font-semibold font-num text-[#047857] dark:text-[#10b981] mt-1.5">
            {stats.ipSigned} / {contractors.length} Signed
          </p>
        </div>
      </div>

      {/* Contractors Table */}
      <section className="surface-card rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2">
          <BriefcaseBusiness className="h-4 w-4 text-[#047857]" />
          <h2 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
            Contractor &amp; Vendor Roster ({contractors.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-black/[0.08] dark:border-white/[0.08] text-[10.5px] uppercase tracking-[0.08em] text-[#6f7a74]">
                <th className="py-2.5 pr-4 font-semibold">Contractor / Vendor</th>
                <th className="py-2.5 px-3 font-semibold">Tax Regime &amp; ID</th>
                <th className="py-2.5 px-3 font-semibold">IP / PIIA</th>
                <th className="py-2.5 px-3 text-right font-semibold">Monthly Rate</th>
                <th className="py-2.5 pl-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {contractors.map((c) => (
                <tr key={c.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                  <td className="py-3.5 pr-4">
                    <p className="font-semibold text-[#0f1b16] dark:text-[#fafafa]">{c.fullName}</p>
                    <p className="text-[11px] text-[#6f7a74]">{c.roleScope} · {c.email}</p>
                  </td>
                  <td className="py-3.5 px-3">
                    <p className="font-medium text-[#0f1b16] dark:text-[#fafafa]">{c.taxRegime}</p>
                    <p className="text-[10.5px] font-mono text-[#6f7a74]">{c.taxId || "Pending"}</p>
                  </td>
                  <td className="py-3.5 px-3">
                    {c.ipAssigned ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-medium">
                        <CheckCircle2 className="h-3 w-3" />
                        PIIA Signed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[11px] font-medium">
                        <ShieldAlert className="h-3 w-3" />
                        IP Missing
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-3 text-right font-num font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                    {fmtMoney(c.monthlyRate, cur)}
                  </td>
                  <td className="py-3.5 pl-3 text-right whitespace-nowrap space-x-1.5">
                    <Link
                      href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=legal-consultant-ip`}
                      className="inline-flex items-center gap-1 rounded-lg border border-black/[0.1] dark:border-white/[0.12] px-2.5 py-1 text-[11px] font-medium hover:border-[#047857] transition"
                    >
                      <FileText className="h-3 w-3" />
                      Draft PIIA
                    </Link>
                    <button
                      type="button"
                      disabled={payingId === c.id}
                      onClick={() => handlePay(c)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#e4e4e7] dark:border-white/[0.12] bg-white dark:bg-[#18181b] hover:bg-[#f4f4f5] dark:hover:bg-white/[0.06] text-[#09090b] dark:text-[#fafafa] px-2.5 py-1 text-[11px] font-medium transition cursor-pointer"
                    >
                      <Send className="h-3 w-3 text-[#71717a]" />
                      {payingId === c.id ? "Posting…" : "Pay"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="surface-card w-full max-w-md rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Add Contractor / Vendor</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-[#6f7a74] cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleAdd} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium mb-1">Full Name / Agency</label>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Email</label>
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">Scope / Deliverables</label>
                <input required value={roleScope} onChange={(e) => setRoleScope(e.target.value)} placeholder="Frontend Architecture / Legal Counsel" className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium mb-1">Tax Regime</label>
                  <select value={taxRegime} onChange={(e) => setTaxRegime(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs">
                    <option value="India Sec 194J (10% TDS)">India 194J (10% TDS)</option>
                    <option value="India Sec 194C (2% TDS)">India 194C (2% TDS)</option>
                    <option value="US Form W-9 / 1099-NEC">US W-9 / 1099-NEC</option>
                    <option value="Foreign W-8BEN">Foreign W-8BEN</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Monthly Rate ({cur})</label>
                  <input required type="number" min={0} value={monthlyRate} onChange={(e) => setMonthlyRate(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">{isUs ? "W-9 / EIN Reference" : "PAN / GSTIN"}</label>
                <input value={taxId} onChange={(e) => setTaxId(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-mono" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-black/[0.1] px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
                <button type="submit" disabled={submitting} className="rounded-md bg-[#047857] text-white px-4 py-2 text-xs font-semibold cursor-pointer">
                  {submitting ? "Adding…" : "Add Contractor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
