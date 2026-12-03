import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarClock,
  FileSignature,
  FileStack,
  Fingerprint,
  Globe2,
  IndianRupee,
  LifeBuoy,
  KeyRound,
  Layers,
  Link2,
  LockKeyhole,
  PieChart,
  RotateCcw,
  ScrollText,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import { MascotSlot } from "./mascot-slot";
import { MeetDhaagu } from "./meet-dhaagu";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";
import { HeroFilm } from "./hero-film";
import { BeforeAfter } from "./before-after";
import { SITE } from "@/lib/site";
import { ProductPreview } from "./product-preview";
import { FAQ } from "./faq-data";

const FORMS = [
  "PAS-3", "SH-7", "MGT-14", "SH-6", "MGT-1", "DIR-12", "FC-GPR", "FC-TRS", "PAS-4", "MGT-7",
  "AOC-4", "BEN-2", "DPT-3", "MBP-1", "INC-22", "§83(b)", "DGCL §141(f)",
];

const STEPS = [
  {
    n: "01",
    title: "Upload the Excel you already have",
    body: "We map the columns, flag what doesn't add up, and show every change before saving it.",
  },
  {
    n: "02",
    title: "Registers keep themselves",
    body: "Each allotment, transfer and ESOP grant updates every register at once.",
  },
  {
    n: "03",
    title: "File from a ready pack",
    body: "Resolutions, allottee lists and form data appear for your CS to review and file.",
  },
];

const FEATURES = [
  {
    Icon: PieChart,
    title: "Cap table that reconciles",
    body: "Equity, CCPS, CCDs, iSAFEs and options on one fully diluted view, with every number traceable to the allotment or transfer behind it.",
    span: "md:col-span-2",
  },
  {
    Icon: Users,
    title: "ESOP pool and vesting",
    body: "Grants, vesting schedules, exercises and the unallocated pool, kept in step with the SH-6 register.",
    span: "",
  },
  {
    Icon: ScrollText,
    title: "Statutory registers",
    body: "MGT-1, SH-6, MBP-2, MBP-4 and directors and KMP, generated from the ledger and exportable for inspection.",
    span: "",
  },
  {
    Icon: FileStack,
    title: "Filing packs",
    body: "PAS-3, SH-7, MGT-14 and FC-GPR packs that assemble themselves from the event that triggered them.",
    span: "",
  },
  {
    Icon: CalendarClock,
    title: "Compliance calendar",
    body: "Every ROC, FEMA and tax deadline for every company you look after, with the days left in plain sight.",
    span: "",
  },
  {
    Icon: FileSignature,
    title: "Documents on your letterhead",
    body: "Board resolutions, offer letters, NDAs and 20-odd India and US templates, rendered on the company's own letterhead and signed in the vault.",
    span: "md:col-span-2",
  },
  {
    Icon: Link2,
    title: "Investor data room",
    body: "Share a watermarked, revocable link for diligence. See who opened what, and switch it off when the round closes.",
    span: "md:col-span-2",
  },
  {
    Icon: TrendingUp,
    title: "Rounds and exits, modelled",
    body: "Try a pre-money, a pool top-up and a note conversion, and see who dilutes by how much. Then run the exit waterfall with stacked preferences.",
    span: "md:col-span-2",
  },
];

const TRUST = [
  { Icon: Fingerprint, title: "Tamper-evident history", body: "Every change is hash-chained, so an edit to the past shows." },
  { Icon: KeyRound, title: "Two-factor sign-in", body: "TOTP authenticator apps and Google sign-in, enforceable per firm." },
  { Icon: LockKeyhole, title: "Encrypted at rest", body: "Sensitive notes and documents are encrypted with AES-256-GCM." },
  { Icon: BadgeCheck, title: "Roles, not shared passwords", body: "Founder, CA/CS, HR and employee roles, each seeing only their part." },
];

const PLAIN_TERMS = [
  {
    Icon: IndianRupee,
    title: "Prices in rupees",
    body: "Every plan is priced in INR, plus 18% GST, with a GST invoice. 3 days free, no card needed.",
    href: "/pricing",
    cta: "See pricing",
  },
  {
    Icon: RotateCcw,
    title: "Cancel any time",
    body: "Stop renewal from Billing. How refunds work, and how long they take, is written down.",
    href: "/refund-policy",
    cta: "Refunds and cancellation",
  },
  {
    Icon: Zap,
    title: "Delivered online, instantly",
    body: "This is software you use in the browser. Access starts when you sign up. Nothing is shipped.",
    href: "/shipping-policy",
    cta: "Delivery policy",
  },
  {
    Icon: LifeBuoy,
    title: "A real person to write to",
    body: "Support by email, and a grievance process for complaints under Indian law.",
    href: "/contact#grievance",
    cta: "Contact and grievances",
  },
];

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 font-mono text-[11.5px] tracking-wide text-fg-muted uppercase">
      <span className="h-px w-6 bg-[var(--marigold)]" />
      {children}
    </p>
  );
}

export function Landing({ firmPriceInr }: { firmPriceInr: string }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-fg">
      <a
        href="#main"
        className="sr-only z-[60] rounded-md bg-accent px-3 py-2 text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <SiteHeader />

      <main id="main">
        {/* Hero */}
        <section className="ledger-paper relative -mt-16 overflow-hidden pt-16">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-12 pb-16 sm:px-8 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-8 lg:pb-24">
            <div className="reveal">
              <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] text-fg-secondary">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--marigold)]" />
                For Indian startups and their CA &amp; CS firms
              </p>
              <Link
                href="/switch-from-pulley"
                className="mt-3 ml-0 inline-flex items-center gap-1.5 text-[13px] text-fg-secondary underline-offset-2 hover:text-fg hover:underline sm:ml-2"
              >
                Moving from Pulley? Import your cap table here →
              </Link>
              <h1 className="mt-6 font-editorial text-[42px] leading-[1.02] text-fg sm:text-[58px] lg:text-[66px]">
                Who owns your company, <em className="text-accent">and the paperwork</em> that proves it.
              </h1>
              <p className="mt-6 max-w-xl text-[16.5px] leading-relaxed text-fg-secondary sm:text-[18px]">
                Stakethread keeps your cap table, ESOP pool and statutory registers in one audited ledger, and turns every
                allotment or transfer into a filing pack your CS can review in minutes.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link href="/auth?mode=register" className="btn btn-primary h-12 px-6 text-[15px]">
                  Start free trial
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="#product" className="btn btn-secondary h-12 px-6 text-[15px]">
                  See it work
                </Link>
              </div>
              <p className="mt-4 text-[13px] text-fg-muted">
                3 days free with every feature. No card needed. Bring your Excel cap table.
              </p>
            </div>
            <div className="reveal relative [animation-delay:120ms]">
              <div className="absolute -top-24 -left-12 z-10 hidden lg:block">
                <MascotSlot pose="point" size={128} label="Dhaagu pointing at the product film" />
              </div>
              <HeroFilm />
            </div>
          </div>
        </section>

        {/* Forms ribbon */}
        <section aria-label="Forms Stakethread prepares" className="border-y border-line bg-surface py-5">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 sm:flex-row sm:items-center sm:gap-8 sm:px-8">
            <p className="shrink-0 text-[12.5px] text-fg-muted">Speaks fluent MCA, FEMA and Delaware</p>
            <div className="marquee relative min-w-0 flex-1 overflow-hidden">
              <ul className="marquee-track flex w-max gap-2">
                {[...FORMS, ...FORMS].map((f, i) => (
                  <li
                    key={`${f}-${i}`}
                    aria-hidden={i >= FORMS.length || undefined}
                    className="rounded-md border border-line px-2.5 py-1 font-mono text-[12px] whitespace-nowrap text-fg-secondary"
                  >
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* How it works: show it, don't tell it */}
        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
          <div className="grid items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
            <div>
              <SectionLabel>How it works</SectionLabel>
              <h2 className="mt-4 font-editorial text-[32px] leading-[1.1] sm:text-[44px]">
                Drag the line. That&apos;s the whole pitch.
              </h2>
              <ol className="mt-10 space-y-6">
                {STEPS.map((s) => (
                  <li key={s.n} className="reveal flex gap-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fg font-num text-[13px] font-semibold text-canvas">
                      {Number(s.n)}
                    </span>
                    <div>
                      <h3 className="text-[16.5px] font-semibold tracking-[-0.01em]">{s.title}</h3>
                      <p className="mt-1 text-[14px] leading-relaxed text-fg-secondary">{s.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="reveal">
              <BeforeAfter />
            </div>
          </div>
        </section>

        {/* Product preview */}
        <section id="product" className="scroll-mt-20 border-t border-line bg-surface-subtle/60">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <SectionLabel>The product</SectionLabel>
                <h2 className="mt-4 font-editorial text-[32px] leading-[1.1] sm:text-[44px]">
                  One ledger. Every register and form reads from it.
                </h2>
              </div>
              <p className="max-w-sm text-[14.5px] text-fg-secondary">
                Click through a sample company. This is the same data your team and your CS will see.
              </p>
            </div>
            <div className="reveal mt-12">
              <ProductPreview />
            </div>

            <div className="mt-16 grid gap-4 md:grid-cols-4">
              {FEATURES.map(({ Icon, title, body, span }) => (
                <article
                  key={title}
                  className={`group reveal rounded-2xl border border-line bg-surface p-6 transition-colors hover:border-line-strong ${span}`}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent transition-transform duration-300 group-hover:-rotate-6">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 text-[16px] font-semibold tracking-[-0.01em]">{title}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-fg-secondary">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Audiences */}
        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
          <div className="max-w-2xl">
            <SectionLabel>Who it&apos;s for</SectionLabel>
            <h2 className="mt-4 font-editorial text-[32px] leading-[1.1] sm:text-[44px]">
              Built for the founder, and for the firm the founder calls.
            </h2>
          </div>
          <div className="mt-12 grid gap-5 lg:grid-cols-2">
            <article id="founders" className="reveal scroll-mt-24 rounded-3xl border border-line bg-surface p-7 sm:p-9">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[12px] text-fg-muted uppercase">For founders</p>
                <Building2 className="h-5 w-5 text-fg-muted" />
              </div>
              <h3 className="mt-5 font-editorial text-[28px] leading-tight">Walk into diligence with nothing to chase.</h3>
              <ul className="mt-6 space-y-3 text-[14.5px] text-fg-secondary">
                {[
                  "Know your fully diluted ownership to the share, before and after the round",
                  "Grant ESOPs and send offer letters without a lawyer for each one",
                  "Hand investors a data room link instead of a Google Drive folder",
                  "Never miss a PAS-3 or FC-GPR window again",
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                    {t}
                  </li>
                ))}
              </ul>
              <Link href="/auth?mode=register" className="btn btn-secondary mt-8">
                Start your 3-day free trial
                <ArrowRight className="h-4 w-4" />
              </Link>
            </article>

            <article
              id="firms"
              className="reveal scroll-mt-24 relative overflow-hidden rounded-3xl bg-[#1d1b17] p-7 text-[#f3efe7] sm:p-9 dark:border dark:border-line dark:bg-surface"
            >
              <div className="flex items-center justify-between">
                <p className="font-mono text-[12px] text-[#bdb6a9] uppercase">For CA &amp; CS firms</p>
                <ScrollText className="h-5 w-5 text-[#bdb6a9]" />
              </div>
              <h3 className="mt-5 font-editorial text-[28px] leading-tight">
                Every client&apos;s registers, current. Every deadline, on one screen.
              </h3>
              <ul className="mt-6 space-y-3 text-[14.5px] text-[#d6d0c4]">
                {[
                  "One portfolio view across all the companies you look after",
                  "Filing packs that come to you when an allotment happens, not after",
                  "Partner and article seats with roles, and an audit trail per client",
                  "A GST invoice so your firm claims the input tax credit",
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#f0b35a]" />
                    {t}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link href="/pricing" className="btn bg-[#f3efe7] text-[#1d1b17] hover:bg-white">
                  Firm plans from {firmPriceInr} a month for 5 clients
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
                <span className="text-[12.5px] text-[#a39c90]">Plus 18% GST. Extra clients from ₹99 each</span>
              </div>
            </article>
          </div>
        </section>

        {/* Cross-border */}
        <section id="cross-border" className="scroll-mt-16 bg-[#1d1b17] text-[#f3efe7] dark:bg-[#0e0d0b]">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1fr_1.1fr] lg:items-center">
            <div>
              <p className="inline-flex items-center gap-2 font-mono text-[11.5px] tracking-wide text-[#a39c90] uppercase">
                <span className="h-px w-6 bg-[#f0b35a]" />
                India + US
              </p>
              <h2 className="mt-4 font-editorial text-[32px] leading-[1.1] sm:text-[44px]">
                A Delaware parent and an Indian subsidiary, kept in one place.
              </h2>
              <p className="mt-5 max-w-lg text-[15.5px] leading-relaxed text-[#bdb6a9]">
                Switch entity from the top bar and the identifiers, currency, paper size, withholding and governing law
                follow. CIN and GSTIN on one side, Delaware file number and EIN on the other.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                {
                  tag: "IN · Companies Act 2013",
                  title: "India Private Limited",
                  Icon: Building2,
                  items: ["PAS-3, SH-7 and MGT-14 packs", "FC-GPR and FC-TRS for foreign investment", "Statutory registers under Sec 88", "Stamp duty, FMV reports and ESOP perquisite workings"],
                },
                {
                  tag: "US · Delaware DGCL",
                  title: "Delaware C-Corp",
                  Icon: Globe2,
                  items: ["§141(f) unanimous written consents", "§83(b) election packets on grant", "Franchise tax and 409A reminders", "SAFE and convertible note conversions"],
                },
              ].map(({ tag, title, Icon, items }) => (
                <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-6">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] text-[#f0b35a]">{tag}</span>
                    <Icon className="h-4 w-4 text-[#8f887c]" />
                  </div>
                  <h3 className="mt-4 text-[17px] font-semibold">{title}</h3>
                  <ul className="mt-4 space-y-2.5 text-[13.5px] text-[#bdb6a9]">
                    {items.map((i) => (
                      <li key={i} className="flex gap-2.5">
                        <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[#8f887c]" />
                        {i}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Trust */}
        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
          <div className="grid gap-10 lg:grid-cols-[1fr_2fr]">
            <div>
              <SectionLabel>Trust</SectionLabel>
              <h2 className="mt-4 font-editorial text-[30px] leading-[1.12] sm:text-[38px]">
                Built like a ledger, not a spreadsheet.
              </h2>
              <p className="mt-4 text-[14.5px] text-fg-secondary">
                Ownership records outlive the people who keep them. So the history can&apos;t be quietly rewritten.
              </p>
            </div>
            <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2">
              {TRUST.map(({ Icon, title, body }) => (
                <div key={title} className="bg-surface p-6">
                  <Icon className="h-5 w-5 text-accent" />
                  <h3 className="mt-4 text-[15.5px] font-semibold">{title}</h3>
                  <p className="mt-1 text-[14px] text-fg-secondary">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Plain terms: who runs this, what it costs, how refunds and delivery work */}
        <section aria-labelledby="plain-terms" className="border-t border-line bg-surface-subtle/60">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div>
                <SectionLabel>Plain terms</SectionLabel>
                <h2 id="plain-terms" className="mt-4 font-editorial text-[28px] leading-[1.12] sm:text-[36px]">
                  No surprises in the small print.
                </h2>
              </div>
              <p className="max-w-md text-[14px] text-fg-secondary">
                {SITE.name} is a product of {SITE.legalName}, a company registered in India.
              </p>
            </div>
            <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PLAIN_TERMS.map(({ Icon, title, body, href, cta }) => (
                <li key={title}>
                  <Link
                    href={href}
                    className="group flex h-full flex-col rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-line-strong"
                  >
                    <Icon className="h-5 w-5 text-fg" />
                    <h3 className="mt-4 text-[15.5px] font-semibold">{title}</h3>
                    <p className="mt-1 flex-1 text-[13.5px] leading-relaxed text-fg-secondary">{body}</p>
                    <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-fg">
                      {cta}
                      <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* FAQ */}
        <MeetDhaagu />

        <section id="faq" className="scroll-mt-16 border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[1fr_2fr]">
            <div>
              <SectionLabel>Questions</SectionLabel>
              <h2 className="mt-4 font-editorial text-[30px] leading-[1.12] sm:text-[38px]">Asked by founders and CSs.</h2>
              <p className="mt-4 text-[14.5px] text-fg-secondary">
                Something else? <Link href="/contact" className="text-accent underline underline-offset-4">Write to us</Link>.
              </p>
            </div>
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map((f) => (
                <details key={f.q} className="faq group py-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-[16px] font-medium text-fg [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span className="relative h-4 w-4 shrink-0 text-fg-muted" aria-hidden>
                      <span className="absolute top-1/2 left-0 h-px w-4 bg-current" />
                      <span className="absolute top-0 left-1/2 h-4 w-px bg-current transition-transform duration-200 group-open:scale-y-0" />
                    </span>
                  </summary>
                  <p className="pb-5 text-[14.5px] leading-relaxed text-fg-secondary">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="px-5 pb-20 sm:px-8 sm:pb-28">
          <div className="ledger-paper ledger-paper-soft relative mx-auto flex max-w-6xl flex-col items-center overflow-hidden rounded-3xl border border-line bg-surface px-6 py-14 text-center sm:py-20">
            <MascotSlot pose="cheer" size={140} label="Dhaagu cheering" />
            <h2 className="mt-6 max-w-2xl font-editorial text-[34px] leading-[1.08] sm:text-[48px]">
              Your next allotment could file itself.
            </h2>
            <p className="mt-4 max-w-lg text-[15.5px] text-fg-secondary">
              Import your cap table this afternoon. Your registers will be current by the evening.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/auth?mode=register" className="btn btn-primary h-12 px-6 text-[15px]">
                Start 3-day free trial
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/pricing" className="btn btn-secondary h-12 px-6 text-[15px]">
                <Layers className="h-4 w-4" />
                Compare plans
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
