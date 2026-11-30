import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  FileSignature,
  Globe2,
  Landmark,
  Layers,
  Lock,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";

const AUTOMATIONS = [
  {
    badge: "Zero-Touch Onboarding",
    title: "New-Hire Autopilot (India & USA)",
    description:
      "Enter a candidate once. SutraLedger adds them to payroll, generates their watermarked Offer Letter, drafts the ESOP Board Resolution (SH-6 or DGCL §141(f)), creates an IRS §83(b) 30-day packet for US hires, and seals every artifact in the SHA-256 Audit Ledger.",
    Icon: Zap,
  },
  {
    badge: "Cross-Border Shield",
    title: "US ↔ India Intercompany Transfer Pricing",
    description:
      "Automatically computes arm's-length cost-plus R&D billing between your Delaware C-Corp parent and India Pvt Ltd subsidiary, generates the Intercompany IP Assignment Agreement, and issues FEMA-ready cross-border invoices.",
    Icon: Globe2,
  },
  {
    badge: "Autonomous Finance",
    title: "One-Click Month-End Close & CFO Packet",
    description:
      "Disburses monthly payroll across entities, settles pending partner commissions, updates real-time Net Profit & Operating Margin, and archives a board-ready financial summary on your official letterhead.",
    Icon: TrendingUp,
  },
  {
    badge: "Series A Readiness",
    title: "Live Due-Diligence Scorer & Auto-Fixer",
    description:
      "Continuously audits your entities for missing contractor PIIA/IP clauses, unsigned board minutes, POSH Act policies, and upcoming ROC/IRS deadlines — and drafts missing compliance documents in one click.",
    Icon: ShieldCheck,
  },
];

const MODULES = [
  { name: "Cap Table & Waterfalls", desc: "CCPS, CCD, iSAFE, dilution modeling & investor data rooms", Icon: Layers },
  { name: "Letterhead & Watermarks", desc: "Official corporate identity auto-stamped on every PDF & .doc", Icon: Building2 },
  { name: "22 IN & US Legal Templates", desc: "Offers, PAS-3, DGCL §141(f), IRS §83(b), POSH, NDA, MoU, MSA", Icon: FileSignature },
  { name: "Boardroom & Minute Book", desc: "Board meetings, written consents, quorum & signed minutes", Icon: Landmark },
  { name: "Statutory Calendar", desc: "TDS, GST, EPF, ROC AOC-4, DE Franchise Tax & IRS Form 1120", Icon: CalendarClock },
  { name: "RBAC HR & Payroll", desc: "Founder, HR, CA/CS & Employee portals with EPF/PT/TDS & W-2", Icon: Users },
  { name: "GST & US Invoicing (AR)", desc: "Watermarked tax invoices that auto-post Pay-Ins & commissions", Icon: ReceiptText },
  { name: "SHA-256 Audit Chain", desc: "Tamper-evident cryptographic trail across every corporate action", Icon: Lock },
];

export function MarketingWebsite() {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#0f172a] flex flex-col">
      {/* Public SaaS Navigation */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg overflow-hidden shadow-2xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo.svg" alt="SutraLedger" className="h-8 w-8 object-cover" />
            </div>
            <span className="text-[16px] font-semibold tracking-[-0.025em] text-slate-900">
              SutraLedger
            </span>
            <span className="hidden sm:inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-700 border border-indigo-100">
              Company OS
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-slate-600">
            <a href="#automations" className="hover:text-slate-900 transition">Automations</a>
            <a href="#platform" className="hover:text-slate-900 transition">Platform</a>
            <a href="#cross-border" className="hover:text-slate-900 transition">India &amp; USA</a>
            <Link href="/pricing" className="hover:text-slate-900 transition">Pricing</Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/auth"
              className="rounded-lg px-3.5 py-2 text-[13px] font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition"
            >
              Sign in
            </Link>
            <Link
              href="/auth?mode=register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-[13px] font-semibold shadow-xs transition"
            >
              <span>Get started</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-white border-b border-slate-200/80">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 pt-16 pb-20 sm:pt-24 sm:pb-24">
          <div className="max-w-3xl space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/70 px-3 py-1 text-xs font-medium text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Built for multi-entity founders operating across India &amp; the United States</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-semibold tracking-[-0.035em] leading-[1.06] text-slate-950">
              The autonomous operating system for{" "}
              <span className="text-indigo-600">cap tables, HR, legal &amp; treasury.</span>
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
              Replace fragmented cap-table spreadsheets, Word letterheads, payroll portals, and compliance agencies. Run your India Private Limited and US Delaware C-Corp from one audited workspace — with zero-touch automations from offer letter to board minutes.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/auth"
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-3 text-sm font-semibold shadow-sm transition"
              >
                <span>Sign in to Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/pricing"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-5 py-3 text-sm font-semibold transition"
              >
                <span>View Plans (INR &amp; USD)</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Companies Act 2013 &amp; Delaware DGCL
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Google OAuth &amp; MFA Protected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Cryptographic SHA-256 Audit Chain
              </span>
            </div>
          </div>

          {/* Crisp Executive Product Preview Frame */}
          <div className="mt-14 rounded-xl border border-slate-200 bg-slate-950 p-1.5 shadow-[0_24px_60px_-24px_rgba(15,23,42,0.35)]">
            <div className="rounded-lg bg-white overflow-hidden border border-slate-200">
              <div className="h-9 bg-slate-50 border-b border-slate-200 px-4 flex items-center justify-between text-[11px] text-slate-500">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  <span className="ml-2 font-mono text-slate-600">app.sutraledger.com/automations</span>
                </div>
                <span className="font-mono text-indigo-600 font-medium">IN · US MULTI-ENTITY</span>
              </div>
              <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-4 gap-4 bg-[#f8fafc]">
                <div className="rounded-lg bg-white border border-slate-200 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Active Entities</p>
                  <p className="text-2xl font-semibold font-num text-slate-950 mt-1">IN + US</p>
                  <p className="text-xs text-indigo-600 mt-1 font-medium">1 Director · Multi-Currency</p>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Compliance Templates</p>
                  <p className="text-2xl font-semibold font-num text-slate-950 mt-1">22</p>
                  <p className="text-xs text-slate-500 mt-1">PAS-3, 83(b), POSH, PIIA, MoU</p>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Autopilot Workflows</p>
                  <p className="text-2xl font-semibold font-num text-emerald-600 mt-1">4 Live</p>
                  <p className="text-xs text-slate-500 mt-1">Hire, Close, Transfer Pricing, Audit</p>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Audit Integrity</p>
                  <p className="text-2xl font-semibold font-num text-slate-950 mt-1">SHA-256</p>
                  <p className="text-xs text-emerald-600 mt-1 font-medium">Hash-Chained &amp; Verifiable</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Futuristic Automations Section */}
      <section id="automations" className="py-20 bg-[#f8fafc]">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 space-y-12">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600">
              Autonomous Company OS
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950">
              Workflows that used to take 3 agencies and 2 weeks — executed in one click.
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every automation writes directly across your HR roster, watermarked Document Vault, Boardroom Minute Book, Treasury Ledger, and SHA-256 Audit Chain.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {AUTOMATIONS.map(({ badge, title, description, Icon }) => (
              <div
                key={title}
                className="rounded-xl bg-white border border-slate-200 p-6 space-y-3 hover:border-indigo-300 transition"
              >
                <div className="flex items-center justify-between">
                  <div className="h-9 w-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                    {badge}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-slate-950">{title}</h3>
                <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Complete Platform Modules */}
      <section id="platform" className="py-20 bg-white border-y border-slate-200/80">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600">
              Unified Architecture
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950">
              Eight integrated back-office modules. Zero scattered tools.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {MODULES.map(({ name, desc, Icon }) => (
              <div key={name} className="rounded-lg border border-slate-200 bg-[#f8fafc] p-5 space-y-2">
                <Icon className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-950">{name}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Cross-Border India & USA Band */}
      <section id="cross-border" className="py-20 bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-400">
              Built for Global Founders
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              Manage your India Pvt Ltd and US Delaware C-Corp under one login.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Switch entities in a single click. SutraLedger automatically adapts statutory labels (CIN/GSTIN vs. Delaware File #/EIN), currencies (INR vs. USD), paper formats (A4 vs. US Letter), payroll withholdings, and governing law clauses.
            </p>
            <div className="pt-2">
              <Link
                href="/auth"
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white px-5 py-2.5 text-sm font-semibold transition"
              >
                <span>Launch your workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-2">
              <span className="font-mono text-[11px] text-indigo-300">IN · COMPANIES ACT 2013</span>
              <h3 className="text-sm font-semibold">India Entity Governance</h3>
              <ul className="space-y-1.5 text-xs text-slate-300">
                <li>• PAS-3, SH-1, SH-6 &amp; DIR-12 drafts</li>
                <li>• 18% GST Tax Invoicing &amp; Sec 194J TDS</li>
                <li>• EPF, Karnataka PT &amp; POSH Act policy</li>
                <li>• Monthly ROC / GST / EPF calendar</li>
              </ul>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-2">
              <span className="font-mono text-[11px] text-sky-300">US · DELAWARE DGCL &amp; IRS</span>
              <h3 className="text-sm font-semibold">US C-Corp Governance</h3>
              <ul className="space-y-1.5 text-xs text-slate-300">
                <li>• DGCL §141(f) Written Consents</li>
                <li>• IRS §83(b) 30-day filing packet</li>
                <li>• W-2 / FICA / 401(k) &amp; 1099-NEC</li>
                <li>• Delaware Franchise Tax &amp; 409A alerts</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Public Footer */}
      <footer className="bg-white border-t border-slate-200 py-8 px-4 sm:px-8 text-xs text-slate-500 mt-auto">
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>
            <strong className="text-slate-800">SutraLedger OS</strong> · ML Dynamic Solutions Private Limited · © {new Date().getFullYear()}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/pricing" className="hover:text-slate-900">Pricing</Link>
            <Link href="/terms" className="hover:text-slate-900">Terms</Link>
            <Link href="/privacy-policy" className="hover:text-slate-900">Privacy</Link>
            <Link href="/refund-policy" className="hover:text-slate-900">Refunds</Link>
            <Link href="/contact" className="hover:text-slate-900">Contact</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
