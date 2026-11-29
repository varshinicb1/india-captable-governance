"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CheckCircle2, Plus, Printer, ReceiptText, X } from "lucide-react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import type { OpsInvoiceRecord } from "@/lib/ops/extended-store";
import { fmtMoney } from "@/lib/ops/templates";
import { CompanySwitcher } from "./company-switcher";
import { LetterheadSheet } from "./letterhead-sheet";

interface InvoicesStudioProps {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialInvoices: OpsInvoiceRecord[];
}

export function InvoicesStudio({ activeCompany, companies, initialInvoices }: InvoicesStudioProps) {
  const [invoices, setInvoices] = useState<OpsInvoiceRecord[]>(initialInvoices);
  const [selectedId, setSelectedId] = useState<string>(initialInvoices[0]?.id ?? "");
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [settlingId, setSettlingId] = useState<string | null>(null);

  const isUs = activeCompany.jurisdiction === "US";
  const cur = activeCompany.currency;

  const [clientName, setClientName] = useState("");
  const [clientTaxId, setClientTaxId] = useState("");
  const [description, setDescription] = useState(
    isUs ? "Enterprise Software License & SLA (Net-15)" : "Enterprise SaaS Subscription (SAC 998314)",
  );
  const [subtotal, setSubtotal] = useState(isUs ? "35000" : "500000");
  const [taxRatePct, setTaxRatePct] = useState(isUs ? "0" : "18");
  const [commissionRatePct, setCommissionRatePct] = useState("10");
  const [commissionAgent, setCommissionAgent] = useState("");
  const [dueDate, setDueDate] = useState(
    () => new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10),
  );

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedId) ?? invoices[0] ?? null,
    [invoices, selectedId],
  );

  const kpis = useMemo(() => {
    const openAr = invoices.filter((i) => i.status !== "paid").reduce((s, i) => s + i.totalAmount, 0);
    const collected = invoices.filter((i) => i.status === "paid").reduce((s, i) => s + i.totalAmount, 0);
    const taxTotal = invoices.reduce((s, i) => s + i.taxAmount, 0);
    return { openAr, collected, taxTotal };
  }, [invoices]);

  const invoiceBodyText = useMemo(() => {
    if (!selectedInvoice) return "";
    const taxLabel = isUs ? "Sales Tax" : `IGST / GST (${selectedInvoice.taxRatePct}%)`;
    const idLabel = isUs ? "Client EIN / Tax ID" : "Client GSTIN";
    return `INVOICE NO: ${selectedInvoice.invoiceNumber}
Issue Date: ${selectedInvoice.issueDate}     |     Due Date: ${selectedInvoice.dueDate}
Status:     ${selectedInvoice.status.toUpperCase()}

BILL TO:
${selectedInvoice.clientName}
${selectedInvoice.clientTaxId ? `${idLabel}: ${selectedInvoice.clientTaxId}` : ""}

LINE ITEM SUMMARY
---------------------------------------------------------------------------
Description:  ${selectedInvoice.description}
Subtotal:     ${fmtMoney(selectedInvoice.subtotal, cur)}
${taxLabel}:  ${fmtMoney(selectedInvoice.taxAmount, cur)}
---------------------------------------------------------------------------
TOTAL DUE:    ${fmtMoney(selectedInvoice.totalAmount, cur)}

PAYMENT INSTRUCTIONS
Please remit via ${isUs ? "ACH / Domestic Wire" : "NEFT / RTGS / IMPS"} referencing ${selectedInvoice.invoiceNumber}.
${selectedInvoice.commissionAgent ? `Partner Attribution: ${selectedInvoice.commissionAgent} (${selectedInvoice.commissionRatePct}%)` : ""}`;
  }, [selectedInvoice, isUs, cur]);

  const handleIssueInvoice = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/ops/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompany.id,
          clientName,
          clientTaxId,
          description,
          subtotal: Number(subtotal),
          taxRatePct: Number(taxRatePct),
          commissionRatePct: Number(commissionRatePct || 0),
          commissionAgent,
          dueDate,
        }),
      });
      const data = (await res.json()) as { invoice?: OpsInvoiceRecord; invoices?: OpsInvoiceRecord[]; error?: string };
      if (!res.ok || !data.invoices) throw new Error(data.error || "Could not issue invoice.");
      setInvoices(data.invoices);
      if (data.invoice) setSelectedId(data.invoice.id);
      setModalOpen(false);
      setClientName("");
      setClientTaxId("");
      setCommissionAgent("");
      toast.success(`Issued ${data.invoice?.invoiceNumber} on official watermarked letterhead.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to issue invoice.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPaid = async (invoiceId: string) => {
    setSettlingId(invoiceId);
    try {
      const res = await fetch("/api/ops/invoices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
      });
      const data = (await res.json()) as { invoices?: OpsInvoiceRecord[]; error?: string };
      if (!res.ok || !data.invoices) throw new Error(data.error || "Could not settle invoice.");
      setInvoices(data.invoices);
      toast.success("Invoice marked paid — Pay-In & partner commission auto-posted to Finance Ledger!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to mark paid.");
    } finally {
      setSettlingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-5 space-y-5">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[#0f1b16] dark:text-[#fafafa]"
          >
            {isUs ? "US Client Invoicing & AR" : "India GST Tax Invoicing & AR"}
          </h1>
          <p className="text-xs text-[#6f7a74] mt-0.5">
            Watermarked corporate invoices — settling an invoice auto-posts Pay-In &amp; partner commissions to Finance.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {selectedInvoice && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / PDF</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-3.5 py-1.5 text-xs font-semibold shadow-2xs cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Issue Invoice</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="no-print kpi-strip grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#e4e4e7] dark:divide-white/[0.08]">
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Open Receivables (AR)</p>
          <p className="text-2xl font-semibold font-num text-amber-700 dark:text-amber-400 mt-1.5">
            {fmtMoney(kpis.openAr, cur)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Collected Revenue</p>
          <p className="text-2xl font-semibold font-num text-[#047857] dark:text-[#10b981] mt-1.5">
            {fmtMoney(kpis.collected, cur)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">
            {isUs ? "Sales Tax Collected" : "GST Output Tax Liability"}
          </p>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-1.5">
            {fmtMoney(kpis.taxTotal, cur)}
          </p>
        </div>
      </div>

      {/* Split Invoice List + Live Watermarked Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="no-print xl:col-span-5 surface-card rounded-lg p-4 space-y-2.5">
          <div className="flex items-center gap-2 px-1 pb-1">
            <ReceiptText className="h-4 w-4 text-[#047857]" />
            <h2 className="text-sm font-semibold text-[#0f1b16] dark:text-[#fafafa]">
              Issued Invoices ({invoices.length})
            </h2>
          </div>

          {invoices.map((inv) => {
            const active = selectedInvoice?.id === inv.id;
            return (
              <div
                key={inv.id}
                onClick={() => setSelectedId(inv.id)}
                className={`rounded-md p-3.5 border transition cursor-pointer ${
                  active
                    ? "border-[#047857] bg-[#047857]/[0.05]"
                    : "border-black/[0.07] dark:border-white/[0.08] hover:border-black/20"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa] truncate">
                      {inv.clientName}
                    </p>
                    <p className="text-[10.5px] font-mono text-[#6f7a74]">
                      {inv.invoiceNumber} · Due {inv.dueDate}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-semibold font-num text-[#0f1b16] dark:text-[#fafafa]">
                      {fmtMoney(inv.totalAmount, cur)}
                    </p>
                    <span
                      className={`inline-block mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        inv.status === "paid"
                          ? "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
                          : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {inv.status}
                    </span>
                  </div>
                </div>

                {inv.status !== "paid" && (
                  <div className="mt-2.5 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06] flex justify-end">
                    <button
                      type="button"
                      disabled={settlingId === inv.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleMarkPaid(inv.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[#e4e4e7] dark:border-white/[0.12] bg-white dark:bg-[#18181b] hover:bg-[#f4f4f5] text-[#09090b] dark:text-[#fafafa] px-2.5 py-1 text-[11px] font-medium transition cursor-pointer"
                    >
                      <CheckCircle2 className="h-3 w-3 text-[#71717a]" />
                      <span>{settlingId === inv.id ? "Posting…" : "Mark paid"}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <section className="xl:col-span-7">
          {selectedInvoice && (
            <LetterheadSheet
              letterhead={activeCompany}
              documentTitle={isUs ? `INVOICE ${selectedInvoice.invoiceNumber}` : `TAX INVOICE ${selectedInvoice.invoiceNumber}`}
              documentSubtitle={selectedInvoice.status.toUpperCase()}
              bodyText={invoiceBodyText}
              compact
            />
          )}
        </section>
      </div>

      {/* Issue Invoice Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="surface-card w-full max-w-lg rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                Issue {isUs ? "US Invoice (USD)" : "India GST Tax Invoice (INR)"}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg p-1.5 text-[#6f7a74] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleIssueInvoice} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#47524d] mb-1">Client Legal Name</label>
                <input required value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Acme Enterprise Pvt Ltd" className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] mb-1">{isUs ? "Client EIN (Optional)" : "Client GSTIN"}</label>
                <input value={clientTaxId} onChange={(e) => setClientTaxId(e.target.value)} placeholder={isUs ? "84-2190441" : "29AAACN4192F1Z2"} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] mb-1">Due Date</label>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] mb-1">Subtotal ({cur})</label>
                <input required type="number" min={1} value={subtotal} onChange={(e) => setSubtotal(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] mb-1">{isUs ? "Sales Tax (%)" : "GST Rate (%)"}</label>
                <input type="number" min={0} max={28} value={taxRatePct} onChange={(e) => setTaxRatePct(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#47524d] mb-1">Line Description</label>
                <input required value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] mb-1">Partner Commission (%)</label>
                <input type="number" min={0} max={50} value={commissionRatePct} onChange={(e) => setCommissionRatePct(e.target.value)} className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#47524d] mb-1">Partner / Sales Agent</label>
                <input value={commissionAgent} onChange={(e) => setCommissionAgent(e.target.value)} placeholder="Optional partner name" className="w-full rounded-md border border-black/[0.1] bg-white dark:bg-[#18181b] px-3 py-2 text-xs" />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-black/[0.1] px-4 py-2 text-xs font-medium cursor-pointer">Cancel</button>
                <button type="submit" disabled={submitting} className="rounded-md bg-[#047857] text-white px-4 py-2 text-xs font-semibold cursor-pointer">
                  {submitting ? "Issuing…" : "Issue Invoice"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
