"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  FileSignature,
  Globe2,
  Landmark,
  Layers,
  Lock,
  ReceiptText,
  ShieldCheck,
  Stamp,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";

type PreviewTab = "autopilot" | "studio" | "treasury" | "calendar";

const PREVIEW_TABS: Array<{
  id: PreviewTab;
  label: string;
  route: string;
  Icon: typeof Zap;
}> = [
  { id: "autopilot", label: "Autonomous Workflows", route: "sutraledger.com/automations", Icon: Zap },
  { id: "studio", label: "Watermarked Legal Studio", route: "sutraledger.com/studio", Icon: FileSignature },
  { id: "treasury", label: "Multi-Entity Treasury", route: "sutraledger.com/finance", Icon: TrendingUp },
  { id: "calendar", label: "Statutory Calendar", route: "sutraledger.com/calendar", Icon: CalendarClock },
];

const CONSOLIDATED_STACK = [
  {
    category: "Equity & Cap Table",
    legacy: "Spreadsheets + standalone cap-table SaaS",
    sutra: "CCPS, iSAFE, SAFE & Delaware 83(b) dilution + exit waterfall modeling",
  },
  {
    category: "Corporate Secretary & Boardroom",
    legacy: "Email threads + external agency retainers",
    sutra: "PAS-3, SH-6, DIR-12 & DGCL §141(f) written consents + signed minute book",
  },
  {
    category: "Legal Drafting & Letterheads",
    legacy: "Unversioned Word docs + manual PDF stamping",
    sutra: "22 IN/US templates auto-rendered on watermarked corporate letterhead + SHA-256 seal",
  },
  {
    category: "People, Payroll & Contractors",
    legacy: "Separate HRMS + manual contractor invoices",
    sutra: "EPF/PT/TDS & US W-2 payroll + 194J / 1099-NEC contractor PIIA compliance",
  },
  {
    category: "Client Invoicing & Commissions",
    legacy: "Disconnected billing tool + manual payout tracking",
    sutra: "18% GST & US AR invoices that auto-post Pay-Ins and partner commissions",
  },
  {
    category: "US ↔ India Cross-Border Ops",
    legacy: "Year-end transfer pricing scramble",
    sutra: "1-click arm's-length cost-plus R&D billing, IP assignment & FEMA invoice trail",
  },
];

const AUTOPILOT_ENGINES = [
  {
    tag: "01 · Global Onboarding",
    title: "Zero-Touch New-Hire Autopilot",
    summary:
      "Onboard an engineer in Bengaluru or San Francisco from a single form. SutraLedger provisions the HR record, stamps the watermarked Offer Letter, drafts the ESOP Board Consent (SH-6 or DGCL §141(f)), generates the 30-day IRS §83(b) election packet, and appends the SHA-256 audit hash.",
    outputs: ["HR & Payroll Roster", "Offer Letter + PIIA", "ESOP Board Resolution", "IRS §83(b) Packet"],
    Icon: Zap,
  },
  {
    tag: "02 · Cross-Border Shield",
    title: "US ↔ India Intercompany Transfer Pricing",
    summary:
      "Computes monthly arm's-length cost-plus R&D service fees between your Delaware C-Corp parent and India Private Limited subsidiary, drafts the Intercompany IP Assignment Agreement, and posts paired Pay-In / Pay-Out ledger entries.",
    outputs: ["Cost-Plus R&D Invoice", "Intercompany IP Deed", "FEMA / Section 92 Trail", "Dual-Ledger Sync"],
    Icon: Globe2,
  },
  {
    tag: "03 · Autonomous Close",
    title: "One-Click Month-End Close & CFO Packet",
    summary:
      "Executes monthly payroll disbursements, reconciles paid client invoices, settles pending partner referral commissions, computes operating margin by entity, and seals a board-ready executive summary on corporate letterhead.",
    outputs: ["Payroll Disbursement", "Commission Settlement", "Net Margin Statement", "Board CFO Memo"],
    Icon: TrendingUp,
  },
  {
    tag: "04 · Diligence Readiness",
    title: "Live Series A Scorer & Auto-Remediation",
    summary:
      "Continuously inspects both entities for unsigned board minutes, missing contractor IP assignments, POSH Act ICC policies, and approaching ROC/Delaware filings — then drafts missing remediation documents in one click.",
    outputs: ["Readiness Score (0–100)", "Contractor IP Audit", "POSH & Governance Check", "1-Click Auto-Draft"],
    Icon: ShieldCheck,
  },
];

const PLATFORM_CAPABILITIES = [
  { name: "Cap Table & Waterfalls", desc: "CCPS, CCD, iSAFE, dilution shuffles & watermarked investor data rooms", Icon: Layers },
  { name: "Corporate Letterhead Studio", desc: "Bespoke SVG crests, watermarks, CIN/GSTIN & Delaware EIN headers", Icon: Stamp },
  { name: "22 IN & US Legal Templates", desc: "Offers, PAS-3, SH-1, DGCL §141(f), IRS §83(b), POSH, NDA, MoU, MSA", Icon: FileSignature },
  { name: "Boardroom & Minute Book", desc: "Notice, quorum tracking, written consents & tamper-evident minutes", Icon: Landmark },
  { name: "Statutory Filing Calendar", desc: "TDS, GSTR-1/3B, EPF, AOC-4, DE Franchise Tax & Form 1120 alerts", Icon: CalendarClock },
  { name: "Role-Based HR & Payroll", desc: "India EPF/PT/TDS & US W-2/FICA payroll synced directly to treasury", Icon: Users },
  { name: "GST & US Invoicing (AR)", desc: "Compliant tax invoices with instant Pay-In & commission posting", Icon: ReceiptText },
  { name: "SHA-256 Audit Ledger", desc: "Cryptographic hash-chained record across every corporate mutation", Icon: Lock },
];

export function MarketingWebsite() {
  const [activeTab, setActiveTab] = useState<PreviewTab>("autopilot");
  const activeMeta = PREVIEW_TABS.find((t) => t.id === activeTab) ?? PREVIEW_TABS[0]!;

  return (
    <div className="min-h-screen bg-[#fafafa] text-[#09090b] flex flex-col selection:bg-[#09090b] selection:text-white">
      {/* Precision Top Navigation */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-zinc-200/80">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-lg overflow-hidden border border-black/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo.svg" alt="SutraLedger" className="h-7 w-7 object-cover" />
            </div>
            <span className="text-[15px] font-semibold tracking-[-0.025em] text-[#09090b]">
              SutraLedger
            </span>
            <span className="hidden sm:inline-flex items-center rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-600 border border-zinc-200/80">
              IN · US OS
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-zinc-600">
            <a href="#autopilot" className="hover:text-[#09090b] transition">Autopilot</a>
            <a href="#consolidation" className="hover:text-[#09090b] transition">Why SutraLedger</a>
            <a href="#jurisdictions" className="hover:text-[#09090b] transition">India &amp; USA</a>
            <Link href="/pricing" className="hover:text-[#09090b] transition">Pricing</Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/auth"
              className="rounded-lg px-3.5 py-2 text-[13px] font-medium text-zinc-700 hover:text-[#09090b] hover:bg-zinc-100 transition"
            >
              Sign in
            </Link>
            <Link
              href="/auth?mode=register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#09090b] hover:bg-zinc-800 text-white px-4 py-2 text-[13px] font-medium transition"
            >
              <span>Create workspace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Architectural Hero + Interactive Live Product Workbench */}
      <section className="bg-white border-b border-zinc-200/80">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 pt-14 pb-20 sm:pt-20 sm:pb-24">
          <div className="max-w-3xl space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              <span>Multi-entity governance, legal, HR &amp; treasury for India + US companies</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-semibold tracking-[-0.038em] leading-[1.05] text-[#09090b]">
              Run your India Pvt Ltd and US C-Corp from one autonomous ledger.
            </h1>

            <p className="text-base sm:text-[17px] text-zinc-600 leading-relaxed max-w-2xl">
              Consolidate cap tables, watermarked corporate letterheads, 22 India &amp; Delaware legal templates, payroll, GST/US invoicing, and cross-border transfer pricing into a single cryptographically audited workspace.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/auth?mode=register"
                className="inline-flex items-center gap-2 rounded-lg bg-[#09090b] hover:bg-zinc-800 text-white px-5 py-2.5 text-sm font-medium transition"
              >
                <span>Start your workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/auth"
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-[#09090b] px-5 py-2.5 text-sm font-medium transition"
              >
                <span>Sign in</span>
              </Link>
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium text-zinc-600 hover:text-[#09090b] transition"
              >
                <span>Plans in INR &amp; USD</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Companies Act 2013 &amp; Delaware DGCL
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Google OAuth 2.0 &amp; RFC 6238 TOTP MFA
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                SHA-256 Hash-Chained Audit Trail
              </span>
            </div>
          </div>

          {/* Interactive 4-Tab Live Product Workbench */}
          <div className="mt-12 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Product workspace preview">
              {PREVIEW_TABS.map(({ id, label, Icon }) => {
                const selected = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(id)}
                    className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition cursor-pointer border ${
                      selected
                        ? "bg-[#09090b] text-white border-[#09090b]"
                        : "bg-zinc-50 text-zinc-600 border-zinc-200/90 hover:bg-zinc-100 hover:text-[#09090b]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white shadow-[0_20px_50px_-24px_rgba(9,9,11,0.18)] overflow-hidden">
              {/* App Window Chrome */}
              <div className="h-10 bg-[#fafafa] border-b border-zinc-200 px-4 flex items-center justify-between gap-4 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
                  <span className="ml-2 font-mono text-zinc-500">{activeMeta.route}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="hidden sm:inline-flex items-center gap-1.5 rounded-md bg-white border border-zinc-200 px-2 py-0.5 font-mono text-[10px] text-zinc-700">
                    IN · mldynamic.com
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1.5 rounded-md bg-white border border-zinc-200 px-2 py-0.5 font-mono text-[10px] text-zinc-700">
                    US · vidyuthlabs.com
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-700">
                    SHA-256 VERIFIED
                  </span>
                </div>
              </div>

              {/* Workbench Body */}
              <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[370px]">
                {/* Left Mini Workspace Rail */}
                <div className="hidden lg:flex lg:col-span-3 flex-col justify-between border-r border-zinc-200/80 bg-[#fafafa] p-4">
                  <div className="space-y-4">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-400 mb-2">
                        Entities Under Management
                      </p>
                      <div className="space-y-1.5">
                        <div className="rounded-lg bg-white border border-zinc-200 px-3 py-2">
                          <div className="flex items-center justify-between text-xs font-semibold text-[#09090b]">
                            <span>ML Dynamic Solutions</span>
                            <span className="font-mono text-[10px] text-zinc-500">INR</span>
                          </div>
                          <p className="font-mono text-[10px] text-zinc-500 mt-0.5">Pvt Ltd · Bengaluru, KA</p>
                        </div>
                        <div className="rounded-lg bg-white border border-zinc-200 px-3 py-2">
                          <div className="flex items-center justify-between text-xs font-semibold text-[#09090b]">
                            <span>Vidyuth Labs, Inc.</span>
                            <span className="font-mono text-[10px] text-zinc-500">USD</span>
                          </div>
                          <p className="font-mono text-[10px] text-zinc-500 mt-0.5">Delaware C-Corp · Dover, DE</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-400 mb-1.5">
                        Modules
                      </p>
                      {[
                        { id: "autopilot" as const, label: "Autopilot Engine" },
                        { id: "studio" as const, label: "Documents & Vault" },
                        { id: "treasury" as const, label: "Treasury & AR" },
                        { id: "calendar" as const, label: "Statutory Filings" },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setActiveTab(m.id)}
                          className={`w-full text-left rounded-md px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                            activeTab === m.id
                              ? "bg-zinc-900 text-white"
                              : "text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg border border-zinc-200 bg-white p-2.5 text-[11px]">
                    <p className="font-medium text-[#09090b]">Audit Chain Head</p>
                    <p className="font-mono text-[10px] text-zinc-500 mt-0.5 truncate">
                      sha256:9f4c8e1b…d702a31c
                    </p>
                  </div>
                </div>

                {/* Right Dynamic Pane */}
                <div className="lg:col-span-9 p-5 sm:p-7 bg-white">
                  {activeTab === "autopilot" && (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
                        <div>
                          <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                            AUTOPILOT EXECUTION · MULTI-MODULE WRITE
                          </p>
                          <h3 className="text-base font-semibold text-[#09090b] mt-0.5">
                            Zero-Touch Global New-Hire &amp; US ↔ India Intercompany Shield
                          </h3>
                        </div>
                        <Link
                          href="/auth?mode=register"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#09090b] text-white px-3 py-1.5 text-xs font-medium hover:bg-zinc-800 transition"
                        >
                          <span>Run in workspace</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {[
                          {
                            step: "STEP 01 · HR & PAYROLL",
                            title: "Provision Employee + Statutory Withholdings",
                            detail: "Creates employee profile with EPF/PT/TDS (India) or W-2/FICA (US) schedule.",
                            status: "Committed",
                          },
                          {
                            step: "STEP 02 · LETTERHEAD STUDIO",
                            title: "Stamp Watermarked Offer Letter & PIIA",
                            detail: "Renders employment contract + IP assignment on official entity letterhead.",
                            status: "Sealed PDF",
                          },
                          {
                            step: "STEP 03 · BOARDROOM",
                            title: "Draft ESOP Consent (SH-6 / DGCL §141(f))",
                            detail: "Logs written board consent + generates 30-day IRS §83(b) election packet.",
                            status: "Logged",
                          },
                          {
                            step: "STEP 04 · TRANSFER PRICING",
                            title: "Post Cost-Plus Intercompany R&D Invoice",
                            detail: "Syncs Vidyuth Labs USD Pay-Out ↔ ML Dynamic INR Pay-In + SHA-256 hash.",
                            status: "Verified",
                          },
                        ].map((item) => (
                          <div key={item.step} className="rounded-lg border border-zinc-200 p-4 space-y-1.5 bg-[#fafafa]/60">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] font-semibold text-zinc-500">{item.step}</span>
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                                <Check className="h-2.5 w-2.5" />
                                {item.status}
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-[#09090b]">{item.title}</p>
                            <p className="text-[11.5px] text-zinc-600 leading-relaxed">{item.detail}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeTab === "studio" && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                      <div className="md:col-span-5 space-y-2.5">
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                          22 STATUTORY &amp; COMMERCIAL TEMPLATES
                        </p>
                        {[
                          { code: "IN · CS", name: "Form PAS-3 Share Allotment Resolution" },
                          { code: "US · DE", name: "DGCL §141(f) Unanimous Board Consent" },
                          { code: "US · IRS", name: "Section 83(b) 30-Day Election Packet" },
                          { code: "IN · HR", name: "Executive Offer Letter + POSH Schedule" },
                          { code: "CROSS", name: "US ↔ India Intercompany R&D & IP Deed" },
                        ].map((tpl, idx) => (
                          <div
                            key={tpl.name}
                            className={`rounded-lg border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                              idx === 0
                                ? "border-[#09090b] bg-zinc-950 text-white"
                                : "border-zinc-200 bg-[#fafafa] text-zinc-700"
                            }`}
                          >
                            <span className="truncate font-medium">{tpl.name}</span>
                            <span className={`font-mono text-[10px] shrink-0 ${idx === 0 ? "text-zinc-300" : "text-zinc-500"}`}>
                              {tpl.code}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Realistic Watermarked Letterhead Sheet */}
                      <div className="md:col-span-7 rounded-lg border border-zinc-300 bg-white p-5 shadow-xs relative overflow-hidden">
                        <div className="border-b-2 border-[#09090b] pb-3 flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-bold tracking-wide text-[#09090b]">
                              ML DYNAMIC SOLUTIONS PRIVATE LIMITED
                            </p>
                            <p className="font-mono text-[10px] text-zinc-500 mt-0.5">
                              CIN: U72900KA2024PTC189402 · GSTIN: 29AABCM8491K1Z5
                            </p>
                          </div>
                          <span className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[9.5px] text-zinc-600">
                            A4 · WATERMARKED
                          </span>
                        </div>
                        <div className="py-4 space-y-2.5 text-[11.5px] text-zinc-700 leading-relaxed">
                          <p className="font-semibold text-[#09090b] uppercase tracking-wide text-[11px]">
                            CERTIFIED TRUE COPY OF BOARD RESOLUTION — SECTION 62(1)(c) &amp; FORM PAS-3
                          </p>
                          <p>
                            “RESOLVED THAT pursuant to Section 62 and Section 42 of the Companies Act, 2013 read with Rule 14 of the Companies (Prospectus and Allotment of Securities) Rules, 2014, consent of the Board of Directors be and is hereby accorded…”
                          </p>
                          <div className="pt-2 flex items-center justify-between border-t border-zinc-200 text-[10px] font-mono text-zinc-500">
                            <span>Signed &amp; Sealed · SHA-256: 4e81a09c…91b2</span>
                            <span className="text-emerald-700 font-semibold">CA/CS REVIEW READY</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === "treasury" && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="rounded-lg border border-zinc-200 p-3.5 bg-[#fafafa]">
                          <p className="font-mono text-[10px] uppercase text-zinc-500">India Entity (INR)</p>
                          <p className="font-num text-xl font-semibold text-[#09090b] mt-1">₹48,60,000</p>
                          <p className="text-[11px] text-emerald-700 mt-0.5">Net Operating Profit · +34.2% margin</p>
                        </div>
                        <div className="rounded-lg border border-zinc-200 p-3.5 bg-[#fafafa]">
                          <p className="font-mono text-[10px] uppercase text-zinc-500">US C-Corp (USD)</p>
                          <p className="font-num text-xl font-semibold text-[#09090b] mt-1">$184,500</p>
                          <p className="text-[11px] text-zinc-600 mt-0.5"> Mercury / Stripe Operating Ledger</p>
                        </div>
                        <div className="rounded-lg border border-zinc-200 p-3.5 bg-[#fafafa]">
                          <p className="font-mono text-[10px] uppercase text-zinc-500">Partner Commissions</p>
                          <p className="font-num text-xl font-semibold text-[#09090b] mt-1">Auto-Accrued</p>
                          <p className="text-[11px] text-zinc-600 mt-0.5">Linked to paid GST &amp; US AR invoices</p>
                        </div>
                      </div>

                      <div className="rounded-lg border border-zinc-200 overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] font-mono uppercase text-zinc-500">
                            <tr>
                              <th className="py-2 px-3">Entity</th>
                              <th className="py-2 px-3">Counterparty &amp; Category</th>
                              <th className="py-2 px-3">Type</th>
                              <th className="py-2 px-3 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-100 font-num">
                            <tr>
                              <td className="py-2.5 px-3 font-mono text-[11px]">US · VIDYUTH</td>
                              <td className="py-2.5 px-3 font-sans">Enterprise AI Platform Subscription (INV-US-104)</td>
                              <td className="py-2.5 px-3 text-emerald-700 font-medium">Pay-In</td>
                              <td className="py-2.5 px-3 text-right font-semibold">+$68,000</td>
                            </tr>
                            <tr>
                              <td className="py-2.5 px-3 font-mono text-[11px]">IN · MLDYNAMIC</td>
                              <td className="py-2.5 px-3 font-sans">Intercompany Cost-Plus R&amp;D Settlement (FEMA)</td>
                              <td className="py-2.5 px-3 text-emerald-700 font-medium">Pay-In</td>
                              <td className="py-2.5 px-3 text-right font-semibold">+₹24,50,000</td>
                            </tr>
                            <tr>
                              <td className="py-2.5 px-3 font-mono text-[11px]">IN · MLDYNAMIC</td>
                              <td className="py-2.5 px-3 font-sans">Monthly Engineering Payroll + EPF / TDS</td>
                              <td className="py-2.5 px-3 text-zinc-600">Pay-Out</td>
                              <td className="py-2.5 px-3 text-right">−₹14,20,000</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {activeTab === "calendar" && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between pb-1">
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                          UNIFIED STATUTORY DEADLINES · INDIA &amp; DELAWARE
                        </p>
                        <span className="text-xs text-zinc-500">Zero missed ROC, GST, TDS or IRS windows</span>
                      </div>
                      {[
                        {
                          jurisdiction: "IN · INCOME TAX",
                          filing: "Monthly TDS Deposit (Sec 192 Payroll & Sec 194J Contractors)",
                          due: "7th of month",
                          status: "Auto-computed from HR & Contractors",
                        },
                        {
                          jurisdiction: "IN · GSTN",
                          filing: "GSTR-1 Outward Supplies & GSTR-3B Input Tax Credit Return",
                          due: "11th / 20th",
                          status: "Reconciled with GST AR Invoices",
                        },
                        {
                          jurisdiction: "US · DELAWARE",
                          filing: "Delaware Annual Franchise Tax & Registered Agent Report",
                          due: "March 1",
                          status: "Assumed Par Value Method Ready",
                        },
                        {
                          jurisdiction: "US · IRS",
                          filing: "Founder & Early-Hire Section 83(b) Protective Election",
                          due: "Strict 30-day window",
                          status: "Auto-generated on Stock Grant",
                        },
                      ].map((row) => (
                        <div
                          key={row.filing}
                          className="rounded-lg border border-zinc-200 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#fafafa]/70"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[10px] font-semibold text-zinc-600">{row.jurisdiction}</span>
                              <span className="text-xs font-semibold text-[#09090b]">{row.filing}</span>
                            </div>
                            <p className="text-[11px] text-zinc-500 mt-0.5">{row.status}</p>
                          </div>
                          <span className="font-mono text-[11px] font-medium text-[#09090b] bg-white border border-zinc-200 rounded px-2.5 py-1 shrink-0">
                            {row.due}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Autonomous Company OS Section */}
      <section id="autopilot" className="py-20 bg-[#fafafa] border-b border-zinc-200/80">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 space-y-12">
          <div className="max-w-2xl space-y-2.5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
              AUTONOMOUS WORKFLOWS
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#09090b]">
              Back-office workflows that normally coordinate three firms — executed in one click.
            </h2>
            <p className="text-sm text-zinc-600 leading-relaxed">
              Every autopilot run writes atomically across your HR directory, watermarked Document Vault, Boardroom Minute Book, Treasury Ledger, and SHA-256 Audit Chain.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {AUTOPILOT_ENGINES.map(({ tag, title, summary, outputs, Icon }) => (
              <div
                key={title}
                className="rounded-xl bg-white border border-zinc-200/90 p-6 flex flex-col justify-between gap-5 hover:border-zinc-400 transition"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-[11px] font-medium text-zinc-500">{tag}</span>
                    <div className="h-8 w-8 rounded-lg border border-zinc-200 bg-[#fafafa] flex items-center justify-center text-[#09090b]">
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <h3 className="text-base font-semibold tracking-tight text-[#09090b]">{title}</h3>
                  <p className="text-[13px] text-zinc-600 leading-relaxed">{summary}</p>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-3 border-t border-zinc-100">
                  {outputs.map((out) => (
                    <span
                      key={out}
                      className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[10.5px] text-zinc-700"
                    >
                      {out}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Consolidate 6 Disconnected Tools Comparison Table */}
      <section id="consolidation" className="py-20 bg-white border-b border-zinc-200/80">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                STACK CONSOLIDATION
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#09090b]">
                Replace six disconnected subscriptions with one system of record.
              </h2>
            </div>
            <Link
              href="/auth?mode=register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#09090b] text-white px-4 py-2.5 text-xs font-medium hover:bg-zinc-800 transition self-start md:self-auto"
            >
              <span>Create your workspace</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="rounded-xl border border-zinc-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#fafafa] border-b border-zinc-200 text-[11px] font-mono uppercase tracking-wider text-zinc-500">
                    <th className="py-3.5 px-5">Operational Layer</th>
                    <th className="py-3.5 px-5">Fragmented Legacy Setup</th>
                    <th className="py-3.5 px-5 text-[#09090b]">SutraLedger OS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/80 text-[13px]">
                  {CONSOLIDATED_STACK.map((row) => (
                    <tr key={row.category} className="hover:bg-zinc-50/70 transition">
                      <td className="py-3.5 px-5 font-semibold text-[#09090b] whitespace-nowrap">{row.category}</td>
                      <td className="py-3.5 px-5 text-zinc-500">{row.legacy}</td>
                      <td className="py-3.5 px-5 text-[#09090b] font-medium">
                        <span className="inline-flex items-start gap-2">
                          <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{row.sutra}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 8 Core Modules Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4">
            {PLATFORM_CAPABILITIES.map(({ name, desc, Icon }) => (
              <div key={name} className="rounded-xl border border-zinc-200/90 bg-[#fafafa] p-5 space-y-2">
                <div className="h-8 w-8 rounded-lg bg-white border border-zinc-200 flex items-center justify-center text-[#09090b]">
                  <Icon className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold text-[#09090b] pt-1">{name}</h3>
                <p className="text-xs text-zinc-600 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Dual-Jurisdiction Architecture (India + USA) */}
      <section id="jurisdictions" className="py-20 bg-[#09090b] text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
              DUAL-JURISDICTION ENGINE
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] leading-tight">
              Purpose-built for US parent + India subsidiary corridors.
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Switch entities from the top bar. SutraLedger adapts corporate identifiers (CIN/GSTIN vs. Delaware File #/EIN), currency formatting (INR vs. USD), paper sizing (A4 vs. US Letter), tax withholdings, and governing law clauses automatically.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/auth?mode=register"
                className="inline-flex items-center gap-2 rounded-lg bg-white text-[#09090b] hover:bg-zinc-200 px-5 py-2.5 text-sm font-medium transition"
              >
                <span>Create workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 hover:bg-white/5 text-white px-4 py-2.5 text-sm font-medium transition"
              >
                <span>Compare plans</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-emerald-400">IN · COMPANIES ACT 2013</span>
                <Building2 className="h-4 w-4 text-zinc-400" />
              </div>
              <h3 className="text-base font-semibold">India Private Limited</h3>
              <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                <li>• Form PAS-3, SH-1 Share Certificates, SH-6 ESOP &amp; DIR-12 drafts</li>
                <li>• 18% GST Tax Invoicing (SAC codes) &amp; Section 194J / 194C TDS</li>
                <li>• EPF, Professional Tax, TDS payroll &amp; POSH Act ICC policy</li>
                <li>• Monthly ROC, GSTN &amp; Income Tax statutory calendar</li>
              </ul>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-zinc-300">US · DELAWARE DGCL &amp; IRS</span>
                <Globe2 className="h-4 w-4 text-zinc-400" />
              </div>
              <h3 className="text-base font-semibold">US Delaware C-Corp</h3>
              <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                <li>• DGCL §141(f) Unanimous Written Consents &amp; Board Minute Book</li>
                <li>• Protective 30-day IRS §83(b) Election packet &amp; FAST Advisor grants</li>
                <li>• Bi-weekly/monthly W-2 payroll, FICA &amp; 1099-NEC + PIIA tracking</li>
                <li>• Delaware Franchise Tax, Form 1120 &amp; 409A refresh alerts</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Corporate Footer */}
      <footer className="bg-white border-t border-zinc-200 py-8 px-4 sm:px-8 text-xs text-zinc-500 mt-auto">
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <p>
              <strong className="text-[#09090b] font-semibold">SutraLedger OS</strong> · Operated by ML Dynamic Solutions Private Limited · © {new Date().getFullYear()}
            </p>
            <p className="text-[11px] text-zinc-400">
              Statutory &amp; secretarial drafts are prepared for review by qualified CA, CS, CPA, or legal counsel prior to filing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 font-medium text-zinc-600">
            <Link href="/auth" className="hover:text-[#09090b]">Sign in</Link>
            <Link href="/pricing" className="hover:text-[#09090b]">Pricing</Link>
            <Link href="/terms" className="hover:text-[#09090b]">Terms</Link>
            <Link href="/privacy-policy" className="hover:text-[#09090b]">Privacy</Link>
            <Link href="/refund-policy" className="hover:text-[#09090b]">Refunds</Link>
            <Link href="/contact" className="hover:text-[#09090b]">Contact</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
