"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  FileSignature,
  Plus,
  ReceiptText,
  Sparkles,
  UserPlus,
} from "lucide-react";
import type {
  CompanyLetterhead,
  FinanceTxRecord,
  OpsDocumentRecord,
} from "@/lib/ops/store";
import type { OpsComplianceItem, OpsInvoiceRecord } from "@/lib/ops/extended-store";
import { fmtMoney } from "@/lib/ops/templates";
import { CompanySwitcher } from "./company-switcher";

interface ExecutiveDashboardProps {
  userName: string;
  activeCompany: CompanyLetterhead;
  companies: CompanyLetterhead[];
  netProfit: number;
  totalPayIn: number;
  openAr: number;
  monthlyPayroll: number;
  headcount: number;
  contractorCount: number;
  readinessScore: number;
  upcomingDeadlines: OpsComplianceItem[];
  recentDocs: OpsDocumentRecord[];
  recentInvoices: OpsInvoiceRecord[];
  pendingCommissions: FinanceTxRecord[];
}

export function ExecutiveDashboard({
  userName,
  activeCompany,
  companies,
  netProfit,
  totalPayIn,
  openAr,
  monthlyPayroll,
  headcount,
  contractorCount,
  readinessScore,
  upcomingDeadlines,
  recentDocs,
  recentInvoices,
  pendingCommissions,
}: ExecutiveDashboardProps) {
  const cur = activeCompany.currency;
  const firstName = userName.split(" ")[0] || "Director";

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-6 space-y-6">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      {/* Executive Welcome + Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-zinc-950 dark:text-white">
            Good to see you, {firstName}
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Operating summary for <span className="font-medium text-zinc-800 dark:text-zinc-200">{activeCompany.companyName}</span> ({activeCompany.cin})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/invoices?company=${encodeURIComponent(activeCompany.id)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Issue invoice</span>
          </Link>
          <Link
            href={`/studio?company=${encodeURIComponent(activeCompany.id)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition"
          >
            <FileSignature className="h-3.5 w-3.5" />
            <span>Draft document</span>
          </Link>
          <Link
            href={`/hr?company=${encodeURIComponent(activeCompany.id)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add person</span>
          </Link>
          <Link
            href={`/automations?company=${encodeURIComponent(activeCompany.id)}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 text-white px-3.5 py-1.5 text-xs font-semibold transition"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Run autopilot</span>
          </Link>
        </div>
      </div>

      {/* Unified 4-Cell KPI Strip (Mercury / Stripe style) */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-white/10">
        <Link href={`/finance?company=${encodeURIComponent(activeCompany.id)}`} className="p-5 hover:bg-zinc-50/70 dark:hover:bg-white/[0.02] transition block">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Net Operating Profit</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </div>
          <p className="text-2xl font-semibold font-num text-zinc-950 dark:text-white mt-2">
            {fmtMoney(netProfit, cur)}
          </p>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-num">
            {fmtMoney(totalPayIn, cur)} total collected inflows
          </p>
        </Link>

        <Link href={`/invoices?company=${encodeURIComponent(activeCompany.id)}`} className="p-5 hover:bg-zinc-50/70 dark:hover:bg-white/[0.02] transition block">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Open Receivables (AR)</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </div>
          <p className="text-2xl font-semibold font-num text-zinc-950 dark:text-white mt-2">
            {fmtMoney(openAr, cur)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            {recentInvoices.filter((i) => i.status !== "paid").length} unpaid client invoice(s)
          </p>
        </Link>

        <Link href={`/hr?company=${encodeURIComponent(activeCompany.id)}`} className="p-5 hover:bg-zinc-50/70 dark:hover:bg-white/[0.02] transition block">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Monthly Payroll &amp; Team</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </div>
          <p className="text-2xl font-semibold font-num text-zinc-950 dark:text-white mt-2">
            {fmtMoney(monthlyPayroll, cur)}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            {headcount} employees · {contractorCount} contractors
          </p>
        </Link>

        <Link href={`/automations?company=${encodeURIComponent(activeCompany.id)}`} className="p-5 hover:bg-zinc-50/70 dark:hover:bg-white/[0.02] transition block">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Diligence Readiness</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </div>
          <p className="text-2xl font-semibold font-num text-zinc-950 dark:text-white mt-2">
            {readinessScore}%
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Board, IP, letterhead &amp; tax audit
          </p>
        </Link>
      </div>

      {/* Main 2-Column Operational Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Statutory Deadlines & Pending Commissions */}
        <div className="lg:col-span-7 space-y-5">
          <section className="surface-card rounded-lg p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Upcoming Statutory Filings
                </h2>
              </div>
              <Link
                href={`/calendar?company=${encodeURIComponent(activeCompany.id)}`}
                className="text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
              >
                All deadlines →
              </Link>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-white/5 text-xs">
              {upcomingDeadlines.slice(0, 4).map((d) => (
                <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{d.title}</p>
                    <p className="text-[11px] text-zinc-500">{d.authority} · {d.frequency}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-num font-medium text-zinc-900 dark:text-zinc-100">{d.dueDate}</p>
                    <span
                      className={`text-[10px] font-medium ${
                        d.status === "due_soon" ? "text-amber-600" : "text-zinc-400"
                      }`}
                    >
                      {d.status === "due_soon" ? "Due soon" : "Scheduled"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="surface-card rounded-lg p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-4 w-4 text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Recent Invoices &amp; Partner Commissions
                </h2>
              </div>
              <Link
                href={`/finance?company=${encodeURIComponent(activeCompany.id)}`}
                className="text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
              >
                Open ledger →
              </Link>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-white/5 text-xs">
              {recentInvoices.slice(0, 3).map((inv) => (
                <div key={inv.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{inv.clientName}</p>
                    <p className="text-[11px] font-mono text-zinc-500">{inv.invoiceNumber} · Due {inv.dueDate}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-num font-semibold text-zinc-950 dark:text-white">
                      {fmtMoney(inv.totalAmount, cur)}
                    </p>
                    <span className={`text-[10.5px] font-medium ${inv.status === "paid" ? "text-emerald-600" : "text-amber-600"}`}>
                      {inv.status === "paid" ? "Paid" : "Awaiting payment"}
                    </span>
                  </div>
                </div>
              ))}
              {pendingCommissions.slice(0, 2).map((pc) => (
                <div key={pc.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      Commission due · {pc.commissionAgent}
                    </p>
                    <p className="text-[11px] text-zinc-500">{pc.commissionRatePct}% on {pc.partyName}</p>
                  </div>
                  <Link
                    href={`/finance?company=${encodeURIComponent(activeCompany.id)}`}
                    className="rounded-md border border-zinc-200 dark:border-white/15 px-2.5 py-1 text-[11px] font-medium hover:bg-zinc-50 shrink-0"
                  >
                    Settle {fmtMoney(pc.commissionAmountInr, cur)}
                  </Link>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Recent Vault Documents & Equity Quick-Jump */}
        <div className="lg:col-span-5 space-y-5">
          <section className="surface-card rounded-lg p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSignature className="h-4 w-4 text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Document Vault
                </h2>
              </div>
              <Link
                href={`/studio?company=${encodeURIComponent(activeCompany.id)}`}
                className="text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
              >
                Open studio →
              </Link>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-white/5 text-xs">
              {recentDocs.slice(0, 4).map((doc) => (
                <div key={doc.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{doc.title}</p>
                    <p className="text-[11px] text-zinc-500 uppercase font-mono mt-0.5">
                      {doc.category} · {doc.counterparty}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 shrink-0">
                    <CheckCircle2 className="h-3 w-3" />
                    {doc.status === "signed" ? "Signed" : doc.status}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="surface-card rounded-lg p-5 space-y-2.5">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Cap Table, Dilution &amp; Exit Waterfalls
            </h2>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Model CCPS/iSAFE/SAFE dilution rounds, liquidation preferences, ESOP pools, and watermarked investor data rooms.
            </p>
            <div className="pt-1 flex flex-wrap gap-2">
              <Link
                href="/startups/dhanu-climate"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-900 dark:text-white transition"
              >
                <span>Open Cap Table &amp; Modeler</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/boardroom"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 hover:bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-900 dark:text-white transition"
              >
                <span>Minute Book</span>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
