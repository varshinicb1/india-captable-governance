"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Percent,
  Plus,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import type { CompanyLetterhead, FinanceTxRecord } from "@/lib/ops/store";
import { fmtMoney } from "@/lib/ops/templates";
import { CompanySwitcher } from "./company-switcher";

export interface FinanceSummary {
  totalPayIn: number;
  totalPayOut: number;
  pendingCommissions: number;
  paidCommissions: number;
  netProfit: number;
  profitMarginPct: number;
}

interface FinanceLedgerProps {
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  initialTransactions: FinanceTxRecord[];
  initialSummary: FinanceSummary;
}

export function FinanceLedger({
  activeCompany,
  companies,
  initialTransactions,
  initialSummary,
}: FinanceLedgerProps) {
  const cur = activeCompany.currency;
  const [transactions, setTransactions] = useState<FinanceTxRecord[]>(initialTransactions);
  const [summary, setSummary] = useState<FinanceSummary>(initialSummary);
  const [filter, setFilter] = useState<"all" | "pay_in" | "pay_out" | "commissions">("all");
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [settlingId, setSettlingId] = useState<string | null>(null);

  // New transaction form state
  const [txType, setTxType] = useState<"pay_in" | "pay_out">("pay_in");
  const [category, setCategory] = useState("Client Revenue");
  const [partyName, setPartyName] = useState("");
  const [description, setDescription] = useState("");
  const [amountInr, setAmountInr] = useState("");
  const [commissionRatePct, setCommissionRatePct] = useState("10");
  const [commissionAgent, setCommissionAgent] = useState("");
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));

  const pendingCommissionTxs = useMemo(
    () => transactions.filter((t) => t.commissionStatus === "pending"),
    [transactions],
  );

  const filteredTransactions = useMemo(() => {
    const base =
      filter === "pay_in"
        ? transactions.filter((t) => t.txType === "pay_in")
        : filter === "pay_out"
          ? transactions.filter((t) => t.txType === "pay_out")
          : filter === "commissions"
            ? transactions.filter((t) => t.commissionAmountInr > 0 || t.category === "Commission")
            : transactions;
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (t) =>
        t.partyName.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.referenceNo.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }, [transactions, filter, ledgerSearch]);

  const chartData = useMemo(() => {
    const byCategory = new Map<string, { name: string; payIn: number; payOut: number }>();
    for (const tx of transactions) {
      const entry = byCategory.get(tx.category) ?? { name: tx.category, payIn: 0, payOut: 0 };
      if (tx.txType === "pay_in") entry.payIn += tx.amountInr;
      else entry.payOut += tx.amountInr;
      byCategory.set(tx.category, entry);
    }
    return Array.from(byCategory.values());
  }, [transactions]);

  const previewCommission = useMemo(() => {
    if (txType !== "pay_in") return 0;
    const amt = Number(amountInr || 0);
    const rate = Number(commissionRatePct || 0);
    if (amt <= 0 || rate <= 0) return 0;
    return Math.round((amt * rate) / 100);
  }, [txType, amountInr, commissionRatePct]);

  const handleRecordTx = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/ops/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompany.id,
          txType,
          category,
          partyName,
          description,
          amountInr: Number(amountInr),
          commissionRatePct: txType === "pay_in" ? Number(commissionRatePct || 0) : 0,
          commissionAgent: txType === "pay_in" ? commissionAgent : null,
          txDate,
        }),
      });
      const data = (await res.json()) as {
        transactions?: FinanceTxRecord[];
        summary?: FinanceSummary;
        error?: string;
      };
      if (!res.ok || !data.transactions || !data.summary) {
        throw new Error(data.error || "Could not save transaction.");
      }
      setTransactions(data.transactions);
      setSummary(data.summary);
      setModalOpen(false);
      setPartyName("");
      setDescription("");
      setAmountInr("");
      setCommissionAgent("");
      toast.success(
        txType === "pay_in"
          ? "Pay-In recorded & profit metrics updated."
          : "Pay-Out recorded & profit metrics updated.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to record transaction.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettleCommission = async (txId: string) => {
    setSettlingId(txId);
    try {
      const res = await fetch("/api/ops/finance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txId }),
      });
      const data = (await res.json()) as {
        transactions?: FinanceTxRecord[];
        summary?: FinanceSummary;
        error?: string;
      };
      if (!res.ok || !data.transactions || !data.summary) {
        throw new Error(data.error || "Could not settle commission.");
      }
      setTransactions(data.transactions);
      setSummary(data.summary);
      toast.success("Commission marked paid & payout automatically posted to ledger.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to settle commission.");
    } finally {
      setSettlingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-5 space-y-5">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      {/* Compact Command Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-semibold tracking-tight text-[#0f1b16] dark:text-[#fafafa]"
          >
            Treasury, Commissions &amp; Profit Ledger
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-3.5 py-2 text-xs font-semibold shadow-2xs transition shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Record Pay-In / Pay-Out</span>
        </button>
      </div>

      {/* Executive KPI Strip */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#e4e4e7] dark:divide-white/[0.08]">
        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Total Pay-In</p>
            <ArrowDownLeft className="h-4 w-4 text-[#047857]" />
          </div>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-2">
            {fmtMoney(summary.totalPayIn, cur)}
          </p>
          <p className="text-[11px] text-[#047857] dark:text-[#10b981] mt-1">Collected client &amp; capital inflows</p>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Total Pay-Out</p>
            <ArrowUpRight className="h-4 w-4 text-rose-600" />
          </div>
          <p className="text-2xl font-semibold font-num text-[#0f1b16] dark:text-[#fafafa] mt-2">
            {fmtMoney(summary.totalPayOut, cur)}
          </p>
          <p className="text-[11px] text-[#6f7a74] mt-1">Payroll, commissions &amp; ops spend</p>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Pending Commissions</p>
            <Percent className="h-4 w-4 text-amber-600" />
          </div>
          <p className="text-2xl font-semibold font-num text-amber-700 dark:text-amber-400 mt-2">
            {fmtMoney(summary.pendingCommissions, cur)}
          </p>
          <p className="text-[11px] text-[#6f7a74] mt-1 font-num">
            Paid to date: {fmtMoney(summary.paidCommissions, cur)}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6f7a74]">Net Profit &amp; Margin</p>
            <TrendingUp className="h-4 w-4 text-[#047857]" />
          </div>
          <p
            className={`text-2xl font-semibold font-num mt-2 ${
              summary.netProfit >= 0 ? "text-[#047857] dark:text-[#10b981]" : "text-rose-600"
            }`}
          >
            {fmtMoney(summary.netProfit, cur)}
          </p>
          <p className="text-[11px] text-[#6f7a74] mt-1 font-num">
            Operating Margin: {summary.profitMarginPct}%
          </p>
        </div>
      </div>

      {/* Chart + Pending Commissions Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 surface-card rounded-lg p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                Cashflow by Category ({cur})
              </h2>
              <p className="text-xs text-[#6f7a74]">Pay-In inflows vs. Pay-Out disbursements across categories</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#047857]" />
                Pay-In
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#0f1b16] dark:bg-[#e4e4e7]" />
                Pay-Out
              </span>
            </div>
          </div>

          {(() => {
            const maxVal = Math.max(
              1,
              ...chartData.map((d) => Math.max(d.payIn, d.payOut)),
            );
            return (
              <div className="space-y-4">
                {chartData.map((row) => {
                  const inPct = Math.round((row.payIn / maxVal) * 100);
                  const outPct = Math.round((row.payOut / maxVal) * 100);
                  return (
                    <div key={row.name} className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-medium text-[#0f1b16] dark:text-[#fafafa]">{row.name}</span>
                        <span className="font-num text-[11px] text-[#47524d] dark:text-[#a1a1aa]">
                          {row.payIn > 0 && (
                            <span className="text-[#047857] dark:text-[#10b981] font-semibold">
                              +{fmtMoney(row.payIn, cur)}
                            </span>
                          )}
                          {row.payIn > 0 && row.payOut > 0 && "  ·  "}
                          {row.payOut > 0 && (
                            <span className="text-[#0f1b16] dark:text-[#e4e4e7] font-semibold">
                              −{fmtMoney(row.payOut, cur)}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {row.payIn > 0 && (
                          <div className="h-2.5 w-full rounded-full bg-black/[0.05] dark:bg-white/[0.06] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#047857] transition-all duration-300"
                              style={{ width: `${Math.max(4, inPct)}%` }}
                            />
                          </div>
                        )}
                        {row.payOut > 0 && (
                          <div className="h-2.5 w-full rounded-full bg-black/[0.05] dark:bg-white/[0.06] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#0f1b16] dark:bg-[#a1a1aa] transition-all duration-300"
                              style={{ width: `${Math.max(4, outPct)}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </section>

        <section className="lg:col-span-5 surface-card rounded-lg p-5 sm:p-6 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                Pending Partner Commissions ({pendingCommissionTxs.length})
              </h2>
              <span className="text-[11px] font-mono text-amber-700 dark:text-amber-400">
                Auto-posts payout
              </span>
            </div>
            <p className="text-xs text-[#6f7a74]">
              Settling a commission automatically posts the corresponding Pay-Out entry into your ledger so Net Profit stays accurate.
            </p>

            {pendingCommissionTxs.length === 0 ? (
              <div className="rounded-md border border-dashed border-black/[0.12] dark:border-white/[0.12] p-6 text-center mt-4">
                <CheckCircle2 className="h-6 w-6 text-[#047857] mx-auto mb-2" />
                <p className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                  All partner commissions settled
                </p>
                <p className="text-[11px] text-[#6f7a74] mt-0.5">
                  Record a Pay-In with a commission % to queue a new payout.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 pt-2">
                {pendingCommissionTxs.map((tx) => (
                  <div
                    key={tx.id}
                    className="rounded-md border border-amber-500/25 bg-amber-500/[0.05] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa] truncate">
                        {tx.commissionAgent || "Channel Partner"}
                      </p>
                      <p className="text-[11px] text-[#6f7a74] truncate">
                        {tx.commissionRatePct}% of {tx.partyName} ({tx.referenceNo})
                      </p>
                      <p className="text-sm font-semibold font-num text-amber-800 dark:text-amber-300 mt-1">
                        {fmtMoney(tx.commissionAmountInr, cur)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link
                        href={`/studio?company=${encodeURIComponent(activeCompany.id)}&template=legal-mou&partner=${encodeURIComponent(tx.commissionAgent || "Partner")}&commissionPct=${encodeURIComponent(String(tx.commissionRatePct))}`}
                        className="rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] hover:border-[#047857] px-2.5 py-2 text-[11px] font-medium text-[#0f1b16] dark:text-[#fafafa] transition"
                      >
                        Draft MoU
                      </Link>
                      <button
                        type="button"
                        disabled={settlingId === tx.id}
                        onClick={() => handleSettleCommission(tx.id)}
                        className="rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 disabled:opacity-60 text-white px-3 py-2 text-[11px] font-semibold cursor-pointer"
                      >
                        {settlingId === tx.id ? "Settling…" : "Mark Paid"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Filterable Ledger Table */}
      <section className="surface-card rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
            Cashflow &amp; Commission Ledger ({filteredTransactions.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#8c8a84] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search party, ref, category…"
                className="rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] pl-8 pr-3 py-1.5 text-xs w-48"
              />
            </div>
            <div className="inline-flex rounded-md bg-black/[0.045] dark:bg-white/[0.06] p-0.5 text-xs">
            {(
              [
                ["all", "All"],
                ["pay_in", "Pay-In"],
                ["pay_out", "Pay-Out"],
                ["commissions", "Commissions"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-lg px-3 py-1 font-medium transition cursor-pointer ${
                  filter === key
                    ? "bg-white dark:bg-[#18181b] text-[#0f1b16] dark:text-white shadow-2xs"
                    : "text-[#6f7a74] hover:text-[#0f1b16]"
                }`}
              >
                {label}
              </button>
            ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-black/[0.08] dark:border-white/[0.08] text-[10.5px] uppercase tracking-[0.08em] text-[#6f7a74]">
                <th className="py-2.5 pr-4 font-semibold">Date &amp; Ref</th>
                <th className="py-2.5 px-3 font-semibold">Party &amp; Description</th>
                <th className="py-2.5 px-3 font-semibold">Category</th>
                <th className="py-2.5 px-3 font-semibold">Commission</th>
                <th className="py-2.5 pl-3 text-right font-semibold">Amount ({cur})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {filteredTransactions.map((tx) => (
                <tr key={tx.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 whitespace-nowrap font-num">
                    <p className="font-medium text-[#0f1b16] dark:text-[#fafafa]">{tx.txDate}</p>
                    <p className="text-[10.5px] text-[#6f7a74]">{tx.referenceNo}</p>
                  </td>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-[#0f1b16] dark:text-[#fafafa]">{tx.partyName}</p>
                    {tx.description && <p className="text-[11px] text-[#6f7a74]">{tx.description}</p>}
                  </td>
                  <td className="py-3 px-3">
                    <span className="inline-flex rounded-lg border border-black/[0.08] dark:border-white/[0.1] px-2 py-0.5 text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa]">
                      {tx.category}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    {tx.commissionAmountInr > 0 ? (
                      <div>
                        <span className="font-num font-medium text-[#0f1b16] dark:text-[#fafafa]">
                          {fmtMoney(tx.commissionAmountInr, cur)} ({tx.commissionRatePct}%)
                        </span>
                        <span
                          className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            tx.commissionStatus === "paid"
                              ? "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
                              : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          }`}
                        >
                          {tx.commissionStatus}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[#a1a1aa]">—</span>
                    )}
                  </td>
                  <td
                    className={`py-3 pl-3 text-right font-num font-semibold whitespace-nowrap ${
                      tx.txType === "pay_in" ? "text-[#047857] dark:text-[#10b981]" : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {tx.txType === "pay_in" ? "+" : "−"}{fmtMoney(tx.amountInr, cur)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Record Transaction Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="surface-card w-full max-w-lg rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                  Record Pay-In or Pay-Out
                </h3>
                <p className="text-xs text-[#6f7a74]">
                  Automatically computes sales/partner commission and updates Net Profit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#6f7a74] hover:bg-black/5 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleRecordTx} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTxType("pay_in");
                    setCategory("Client Revenue");
                  }}
                  className={`rounded-md py-2.5 text-xs font-semibold border transition cursor-pointer ${
                    txType === "pay_in"
                      ? "border-[#047857] bg-[#047857]/10 text-[#047857]"
                      : "border-black/[0.08] text-[#6f7a74]"
                  }`}
                >
                  + Pay-In (Revenue / Inflow)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTxType("pay_out");
                    setCategory("Operations");
                  }}
                  className={`rounded-md py-2.5 text-xs font-semibold border transition cursor-pointer ${
                    txType === "pay_out"
                      ? "border-rose-600 bg-rose-500/10 text-rose-700"
                      : "border-black/[0.08] text-[#6f7a74]"
                  }`}
                >
                  − Pay-Out (Expense / Payroll)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    Counterparty / Client / Vendor
                  </label>
                  <input
                    required
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder={txType === "pay_in" ? "e.g. Acme India Pvt Ltd" : "e.g. AWS / Payroll"}
                    className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                  >
                    {txType === "pay_in" ? (
                      <>
                        <option value="Client Revenue">Client Revenue</option>
                        <option value="Retainer">Retainer</option>
                        <option value="Funding / Capital">Funding / Capital</option>
                      </>
                    ) : (
                      <>
                        <option value="Payroll">Payroll</option>
                        <option value="Operations">Operations</option>
                        <option value="Vendor">Vendor</option>
                        <option value="Commission">Commission</option>
                        <option value="Legal & Compliance">Legal &amp; Compliance</option>
                      </>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    Amount (INR)
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={amountInr}
                    onChange={(e) => setAmountInr(e.target.value)}
                    placeholder="500000"
                    className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    Transaction Date
                  </label>
                  <input
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    Description / Invoice Note
                  </label>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Annual governance license / Q4 retainer"
                    className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                  />
                </div>

                {txType === "pay_in" && (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                        Sales / Partner Commission (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step="0.5"
                        value={commissionRatePct}
                        onChange={(e) => setCommissionRatePct(e.target.value)}
                        className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                        Commission Agent / Partner
                      </label>
                      <input
                        value={commissionAgent}
                        onChange={(e) => setCommissionAgent(e.target.value)}
                        placeholder="e.g. Vikram Menon"
                        className="w-full rounded-md border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs"
                      />
                    </div>
                    {previewCommission > 0 && (
                      <div className="sm:col-span-2 rounded-md bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-[11.5px] text-amber-900 dark:text-amber-300 font-num">
                        Auto-queued partner commission: <strong>₹{previewCommission.toLocaleString("en-IN")}</strong> ({commissionRatePct}%)
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-black/[0.1] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-[#09090b] hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  {submitting ? "Recording…" : "Save Entry"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
