"use client";

import Link from "next/link";
import { OrbitMascot } from "@/components/brand/OrbitMascot";
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  FileSignature,
  Plus,
  ReceiptText,
  Sparkles,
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


const DATE_FMT = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });
/** "2026-12-07" -> "7 Dec 2026": readable at a glance, still unambiguous. */
function fmtDate(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : DATE_FMT.format(d);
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
  // Skip honorifics/credentials ("CS", "CA", "Dr.") so the greeting uses the person's actual first name.
  const HONORIFICS = new Set(["cs", "ca", "cpa", "dr", "dr.", "mr", "mr.", "ms", "ms.", "mrs", "mrs.", "adv", "adv."]);
  const firstName =
    userName
      .replace(/\(.*?\)/g, "")
      .trim()
      .split(/\s+/)
      .find((part) => part && !HONORIFICS.has(part.toLowerCase())) || "there";

  return (
    <div className="page space-y-10">
      <CompanySwitcher companies={companies} activeCompany={activeCompany} />

      {/* Executive Welcome + Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <OrbitMascot pose="wave" size={64} className="hidden sm:inline-flex" onClick={() => window.dispatchEvent(new Event("orbit:open-tour"))} ariaLabel="Orbit. Click for a tour" />
          <div>
            <h1 className="page-title text-fg">Good to see you, {firstName}</h1>
            <p className="text-sm text-fg-muted mt-1">Here&apos;s where {activeCompany.companyName} stands today.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/invoices?company=${encodeURIComponent(activeCompany.id)}`}
            className="btn btn-secondary btn-sm"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Issue invoice</span>
          </Link>
          <Link
            href={`/studio?company=${encodeURIComponent(activeCompany.id)}`}
            className="btn btn-secondary btn-sm"
          >
            <FileSignature className="h-3.5 w-3.5" />
            <span>Draft document</span>
          </Link>
          <Link
            href={`/automations?company=${encodeURIComponent(activeCompany.id)}`}
            className="btn btn-primary btn-sm"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Run a workflow</span>
          </Link>
        </div>
      </div>

      {/* Unified 4-Cell KPI Strip (Mercury / Stripe style) */}
      <div className="kpi-strip grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line">
        <Link href={`/finance?company=${encodeURIComponent(activeCompany.id)}`} className="p-6 hover:bg-surface-subtle transition block">
          <div className="flex items-center justify-between text-xs text-fg-muted">
            <span>Net Operating Profit</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </div>
          <p className="text-2xl font-semibold font-num text-fg mt-2">
            {fmtMoney(netProfit, cur)}
          </p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 font-num">
            {fmtMoney(totalPayIn, cur)} total collected inflows
          </p>
        </Link>

        <Link href={`/invoices?company=${encodeURIComponent(activeCompany.id)}`} className="p-6 hover:bg-surface-subtle transition block">
          <div className="flex items-center justify-between text-xs text-fg-muted">
            <span>Open Receivables (AR)</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </div>
          <p className="text-2xl font-semibold font-num text-fg mt-2">
            {fmtMoney(openAr, cur)}
          </p>
          <p className="text-xs text-fg-muted mt-1">
            {recentInvoices.filter((i) => i.status !== "paid").length} unpaid client invoice(s)
          </p>
        </Link>

        <Link href={`/hr?company=${encodeURIComponent(activeCompany.id)}`} className="p-6 hover:bg-surface-subtle transition block">
          <div className="flex items-center justify-between text-xs text-fg-muted">
            <span>Monthly Payroll &amp; Team</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </div>
          <p className="text-2xl font-semibold font-num text-fg mt-2">
            {fmtMoney(monthlyPayroll, cur)}
          </p>
          <p className="text-xs text-fg-muted mt-1">
            {headcount} employees · {contractorCount} contractors
          </p>
        </Link>

        <Link href={`/automations?company=${encodeURIComponent(activeCompany.id)}`} className="p-6 hover:bg-surface-subtle transition block">
          <div className="flex items-center justify-between text-xs text-fg-muted">
            <span>Diligence Readiness</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </div>
          <p className="text-2xl font-semibold font-num text-fg mt-2">
            {readinessScore}%
          </p>
          <p className="text-xs text-fg-muted mt-1">
            Board, IP, letterhead &amp; tax audit
          </p>
        </Link>
      </div>

      {/* Main 2-Column Operational Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Statutory Deadlines & Pending Commissions */}
        <div className="lg:col-span-7 space-y-5">
          <section className="surface-card rounded-2xl p-6 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-fg-muted" />
                <h2 className="text-[15px] font-semibold text-fg">
                  Upcoming Statutory Filings
                </h2>
              </div>
              <Link
                href={`/calendar?company=${encodeURIComponent(activeCompany.id)}`}
                className="text-xs font-medium text-fg-muted hover:text-fg"
              >
                All deadlines →
              </Link>
            </div>

            <div className="divide-y divide-line text-sm">
              {upcomingDeadlines.slice(0, 4).map((d) => (
                <div key={d.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-medium text-fg truncate">{d.title}</p>
                    <p className="text-xs text-fg-muted">{d.authority} · {d.frequency}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-num font-medium text-fg" title={d.dueDate}>{fmtDate(d.dueDate)}</p>
                    <span
                      className={`text-xs font-medium ${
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

          <section className="surface-card rounded-2xl p-6 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-4 w-4 text-fg-muted" />
                <h2 className="text-[15px] font-semibold text-fg">
                  Recent Invoices &amp; Partner Commissions
                </h2>
              </div>
              <Link
                href={`/finance?company=${encodeURIComponent(activeCompany.id)}`}
                className="text-xs font-medium text-fg-muted hover:text-fg"
              >
                Open ledger →
              </Link>
            </div>

            <div className="divide-y divide-line text-sm">
              {recentInvoices.slice(0, 3).map((inv) => (
                <div key={inv.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-medium text-fg truncate">{inv.clientName}</p>
                    <p className="text-xs text-fg-muted"><span className="font-mono">{inv.invoiceNumber}</span> · Due {fmtDate(inv.dueDate)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-num font-semibold text-fg">
                      {fmtMoney(inv.totalAmount, cur)}
                    </p>
                    <span className={`text-xs font-medium ${inv.status === "paid" ? "text-emerald-600" : "text-amber-600"}`}>
                      {inv.status === "paid" ? "Paid" : "Awaiting payment"}
                    </span>
                  </div>
                </div>
              ))}
              {pendingCommissions.slice(0, 2).map((pc) => (
                <div key={pc.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-medium text-fg truncate">
                      Commission due · {pc.commissionAgent}
                    </p>
                    <p className="text-xs text-fg-muted">{pc.commissionRatePct}% on {pc.partyName}</p>
                  </div>
                  <Link
                    href={`/finance?company=${encodeURIComponent(activeCompany.id)}`}
                    className="rounded-md border border-line px-2.5 py-1 text-xs font-medium hover:bg-surface-subtle shrink-0"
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
          <section className="surface-card rounded-2xl p-6 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSignature className="h-4 w-4 text-fg-muted" />
                <h2 className="text-[15px] font-semibold text-fg">
                  Document Vault
                </h2>
              </div>
              <Link
                href={`/studio?company=${encodeURIComponent(activeCompany.id)}`}
                className="text-xs font-medium text-fg-muted hover:text-fg"
              >
                Open studio →
              </Link>
            </div>

            <div className="divide-y divide-line text-sm">
              {recentDocs.slice(0, 4).map((doc) => (
                <div key={doc.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-medium text-fg truncate">{doc.title}</p>
                    <p className="text-xs text-fg-muted mt-0.5">
                      {doc.category.toUpperCase()} · {doc.counterparty}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 shrink-0">
                    <CheckCircle2 className="h-3 w-3" />
                    {doc.status === "signed" ? "Signed" : doc.status}
                  </span>
                </div>
              ))}
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}
