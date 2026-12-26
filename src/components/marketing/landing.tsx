import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Fingerprint,
  Globe2,
  KeyRound,
  LockKeyhole,
  ScrollText,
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
import { GST_REGISTERED } from "@/lib/legal/company";
import { GUIDE_PATHS } from "@/lib/guides/paths";
import { GUIDES, HOME_GUIDES } from "@/lib/guides/registry";

const STEPS = [
  {
    title: "Upload the Excel you already have",
    body: "We map the columns, flag what doesn't add up, and show every change before saving it.",
  },
  {
    title: "Registers keep themselves",
    body: "Each allotment, transfer and ESOP grant updates every register at once.",
  },
  {
    title: "File from a ready pack",
    body: "Resolutions, allottee lists and form data appear for your CS to review and file.",
  },
];

/**
 * What the product does, set as entries in a register (ruled rows, a folio number, no icon tiles).
 * See DESIGN.md: "Lists of features are ledger entries, not a bento of icon cards".
 */
const ENTRIES = [
  {
    title: "Cap table that reconciles",
    body: "Equity, CCPS, CCDs, iSAFEs and options on one fully diluted view, every number traceable to the allotment or transfer behind it.",
    forms: "SH-6, MGT-1",
  },
  {
    title: "ESOP pool and vesting",
    body: "Grants, vesting schedules, exercises and the unallocated pool, kept in step with the register.",
    forms: "SH-6, ESOP perquisite",
  },
  {
    title: "Statutory registers",
    body: "Members, directors and KMP, charges and contracts, generated from the ledger and ready for inspection.",
    forms: "MGT-1, MBP-2, MBP-4",
  },
  {
    title: "Filing packs",
    body: "Packs that assemble themselves from the event that triggered them, for your CS to review and file.",
    forms: "PAS-3, SH-7, MGT-14, FC-GPR",
  },
  {
    title: "Compliance calendar",
    body: "Every ROC, FEMA and tax deadline for every company you look after, with the days left in plain sight.",
    forms: "AOC-4, MGT-7, DPT-3",
  },
  {
    title: "Documents on your letterhead",
    body: "Board resolutions, offer letters, NDAs and 20-odd India and US templates, on the company's own letterhead, signed in the vault.",
    forms: "Resolutions, consents",
  },
  {
    title: "Investor data room",
    body: "A watermarked, revocable link for diligence. See who opened what, and switch it off when the round closes.",
    forms: "Diligence",
  },
  {
    title: "Rounds and exits, modelled",
    body: "Try a pre-money, a pool top-up and a note conversion, see who dilutes by how much, then run the exit waterfall.",
    forms: "Waterfall",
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
    title: "Prices in rupees",
    body: GST_REGISTERED
      ? "Every plan is priced in INR, plus 18% GST, with a GST invoice. 3 days free, no card needed."
      : "Every plan is priced in INR, with an invoice for every payment. 3 days free, no card needed.",
    href: "/pricing",
    cta: "See pricing",
  },
  {
    title: "Cancel any time",
    body: "Stop renewal from Billing. How refunds work, and how long they take, is written down.",
    href: "/refund-policy",
    cta: "Refunds and cancellation",
  },
  {
    title: "Delivered online, instantly",
    body: "Software you use in the browser. Access starts when you sign up. Nothing is shipped.",
    href: "/shipping-policy",
    cta: "Delivery policy",
  },
  {
    title: "A real person to write to",
    body: "Support by email, and a grievance process for complaints under Indian law.",
    href: "/contact#grievance",
    cta: "Contact and grievances",
  },
];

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
        {/* Hero: one headline, one primary action. Audience and the Pulley path live in the copy, not in badges. */}
        <section className="ledger-paper relative -mt-16 overflow-hidden pt-16">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-12 pb-16 sm:px-8 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-8 lg:pb-24">
            <div className="reveal">
              <h1 className="font-editorial text-[42px] leading-[1.02] text-fg sm:text-[58px] lg:text-[66px]">
                Who owns your company, <em className="text-accent">and the paperwork</em> that proves it.
              </h1>
              <p className="mt-6 max-w-xl text-[16.5px] leading-relaxed text-fg-secondary sm:text-[18px]">
                For Indian startups and their CA and CS firms. Stakethread keeps your cap table, ESOP pool and statutory
                registers in one audited ledger, and turns every allotment or transfer into a filing pack your CS can
                review in minutes.
              </p>
              <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
                <Link href="/auth?mode=register" className="btn btn-primary h-12 px-6 text-[15px]">
                  Start free trial
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="#product"
                  className="text-[15px] font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg"
                >
                  See it work
                </Link>
              </div>
              <p className="mt-5 text-[13.5px] text-fg-muted">
                3 days free with every feature. No card needed. Moving from Pulley?{" "}
                <Link href="/switch-from-pulley" className="text-fg-secondary underline underline-offset-2 hover:text-fg">
                  Bring your cap table across
                </Link>
                .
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

        {/* How it works: show it, don't tell it */}
        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
          <div className="grid items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
            <div>
              <h2 className="font-editorial text-[32px] leading-[1.1] sm:text-[44px]">
                Drag the line. That&apos;s the whole pitch.
              </h2>
              <ol className="mt-10 space-y-6">
                {STEPS.map((s, i) => (
                  <li key={s.title} className="reveal flex gap-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fg font-num text-[13px] font-semibold text-canvas">
                      {i + 1}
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

        {/* Dhaagu: the brand's story, early, so the page is recognisable with the logo covered */}
        <MeetDhaagu />

        {/* Product preview + the register of what it does */}
        <section id="product" className="scroll-mt-20 border-t border-line bg-surface-subtle/60">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <div className="max-w-2xl">
              <h2 className="font-editorial text-[32px] leading-[1.1] sm:text-[44px]">
                One ledger. Every register and form reads from it.
              </h2>
              <p className="mt-4 text-[15.5px] text-fg-secondary">
                Click through a sample company. This is the same data your team and your CS will see.
              </p>
            </div>
            <div className="reveal mt-12">
              <ProductPreview />
            </div>

            <ol className="mt-16 grid gap-x-12 border-t border-line-strong md:grid-cols-2">
              {ENTRIES.map((e, i) => (
                <li key={e.title} className="grid grid-cols-[2.25rem_1fr] gap-x-3 border-b border-line py-6">
                  <span className="font-num pt-0.5 text-[13px] text-fg-muted" aria-hidden>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <h3 className="text-[16.5px] font-semibold tracking-[-0.01em]">{e.title}</h3>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-fg-secondary">{e.body}</p>
                    <p className="mt-2 text-[13px] text-fg-muted">{e.forms}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Audiences */}
        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
          <div className="max-w-2xl">
            <h2 className="font-editorial text-[32px] leading-[1.1] sm:text-[44px]">
              Built for the founder, and for the firm the founder calls.
            </h2>
          </div>
          <div className="mt-12 grid gap-5 lg:grid-cols-2">
            <article id="founders" className="reveal scroll-mt-24 rounded-3xl border border-line bg-surface p-7 sm:p-9">
              <div className="flex items-center justify-between">
                <p className="text-[14px] font-medium text-fg-muted">For founders</p>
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
              className="reveal scroll-mt-24 relative overflow-hidden rounded-3xl bg-night p-7 text-night-fg sm:p-9 dark:border dark:border-line dark:bg-surface"
            >
              <div className="flex items-center justify-between">
                <p className="text-[14px] font-medium text-night-muted">For CA &amp; CS firms</p>
                <ScrollText className="h-5 w-5 text-night-muted" />
              </div>
              <h3 className="mt-5 font-editorial text-[28px] leading-tight">
                Every client&apos;s registers, current. Every deadline, on one screen.
              </h3>
              <ul className="mt-6 space-y-3 text-[14.5px] text-night-secondary">
                {[
                  "One portfolio view across all the companies you look after",
                  "Filing packs that come to you when an allotment happens, not after",
                  "Partner and article seats with roles, and an audit trail per client",
                  GST_REGISTERED ? "A GST invoice so your firm claims the input tax credit" : "An invoice in your firm's name for every payment",
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-night-accent" />
                    {t}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link href="/pricing" className="btn bg-night-fg text-night hover:bg-white">
                  Firm plans from {firmPriceInr} a month for 5 clients
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
                <span className="text-[12.5px] text-night-muted">{GST_REGISTERED ? "Plus 18% GST. " : ""}Extra clients from ₹99 each</span>
              </div>
            </article>
          </div>
        </section>

        {/* Cross-border */}
        <section id="cross-border" className="scroll-mt-16 bg-night text-night-fg">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1fr_1.1fr] lg:items-center">
            <div>
              <h2 className="font-editorial text-[32px] leading-[1.1] sm:text-[44px]">
                A Delaware parent and an Indian subsidiary, kept in one place.
              </h2>
              <p className="mt-5 max-w-lg text-[15.5px] leading-relaxed text-night-muted">
                Switch entity from the top bar and the identifiers, currency, paper size, withholding and governing law
                follow. CIN and GSTIN on one side, Delaware file number and EIN on the other.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                {
                  tag: "Companies Act 2013",
                  title: "India Private Limited",
                  Icon: Building2,
                  items: ["PAS-3, SH-7 and MGT-14 packs", "FC-GPR and FC-TRS for foreign investment", "Statutory registers under Sec 88", "Stamp duty, FMV reports and ESOP perquisite workings"],
                },
                {
                  tag: "Delaware DGCL",
                  title: "Delaware C-Corp",
                  Icon: Globe2,
                  items: ["§141(f) unanimous written consents", "§83(b) election packets on grant", "Franchise tax and 409A reminders", "SAFE and convertible note conversions"],
                },
              ].map(({ tag, title, Icon, items }) => (
                <div key={title} className="rounded-2xl border border-night-line bg-white/[0.04] p-6">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-[17px] font-semibold">{title}</h3>
                    <Icon className="h-4 w-4 shrink-0 text-night-muted" aria-hidden />
                  </div>
                  <p className="mt-1 text-[13px] text-night-accent">{tag}</p>
                  <ul className="mt-4 space-y-2.5 text-[13.5px] text-night-secondary">
                    {items.map((i) => (
                      <li key={i} className="flex gap-2.5">
                        <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-night-muted" />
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
              <h2 className="font-editorial text-[30px] leading-[1.12] sm:text-[38px]">
                Built like a ledger, not a spreadsheet.
              </h2>
              <p className="mt-4 text-[14.5px] text-fg-secondary">
                Ownership records outlive the people who keep them. So the history can&apos;t be quietly rewritten.
              </p>
            </div>
            <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2">
              {TRUST.map(({ Icon, title, body }) => (
                <div key={title} className="bg-surface p-6">
                  <Icon className="h-5 w-5 text-accent" aria-hidden />
                  <h3 className="mt-4 text-[15.5px] font-semibold">{title}</h3>
                  <p className="mt-1 text-[14px] text-fg-secondary">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Plain terms: who runs this, what it costs, how refunds and delivery work. Ruled columns, no icon cards. */}
        <section aria-labelledby="plain-terms" className="border-t border-line bg-surface-subtle/60">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
            <h2 id="plain-terms" className="font-editorial text-[28px] leading-[1.12] sm:text-[36px]">
              No surprises in the small print.
            </h2>
            <p className="mt-3 max-w-xl text-[14.5px] text-fg-secondary">
              {SITE.name} is a product of {SITE.legalName}, a company registered in India.
            </p>
            <ul className="mt-10 grid border-t border-line-strong sm:grid-cols-2 lg:grid-cols-4">
              {PLAIN_TERMS.map(({ title, body, href, cta }, i) => (
                <li
                  key={title}
                  className={`flex flex-col border-b border-line py-6 sm:px-5 lg:border-b-0 ${
                    i % 2 === 1 ? "sm:border-l" : ""
                  } ${i > 0 ? "lg:border-l" : ""} ${i === 0 ? "sm:pl-0" : ""} ${i === 2 ? "sm:pl-0 lg:pl-5" : ""}`}
                >
                  <h3 className="text-[15.5px] font-semibold">{title}</h3>
                  <p className="mt-1 flex-1 text-[13.5px] leading-relaxed text-fg-secondary">{body}</p>
                  <Link
                    href={href}
                    className="mt-4 inline-flex items-center gap-1 text-[13.5px] font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg"
                  >
                    {cta}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Free guides: the public pages people reach from search */}
        <section id="guides" className="scroll-mt-16 border-t border-line">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
            <h2 className="font-editorial text-[30px] leading-[1.12] sm:text-[38px]">Formats, dates and fees, free to use.</h2>
            <p className="mt-4 max-w-2xl text-[15.5px] leading-relaxed text-fg-secondary">
              Copy a format, find a due date or estimate a late fee. No account needed.
            </p>
            <ul className="mt-10 grid gap-x-12 border-t border-line-strong md:grid-cols-2">
              {HOME_GUIDES.map((id) => (
                <li key={id} className="border-b border-line py-5">
                  <Link
                    href={GUIDE_PATHS[id]}
                    className="inline-block py-1 text-[16px] font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg"
                  >
                    {GUIDES[id].name}
                  </Link>
                  <p className="mt-1 text-[14px] leading-relaxed text-fg-secondary">{GUIDES[id].blurb}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" className="scroll-mt-16 border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[1fr_2fr]">
            <div>
              <h2 className="font-editorial text-[30px] leading-[1.12] sm:text-[38px]">Asked by founders and CSs.</h2>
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

        {/* Final CTA: one action */}
        <section className="px-5 pb-20 sm:px-8 sm:pb-28">
          <div className="ledger-paper ledger-paper-soft relative mx-auto flex max-w-6xl flex-col items-center overflow-hidden rounded-3xl border border-line bg-surface px-6 py-14 text-center sm:py-20">
            <MascotSlot pose="cheer" size={140} label="Dhaagu cheering" />
            <h2 className="mt-6 max-w-2xl font-editorial text-[34px] leading-[1.08] sm:text-[48px]">
              Your next allotment could file itself.
            </h2>
            <p className="mt-4 max-w-lg text-[15.5px] text-fg-secondary">
              Import your cap table this afternoon. Your registers will be current by the evening.
            </p>
            <Link href="/auth?mode=register" className="btn btn-primary mt-8 h-12 px-6 text-[15px]">
              Start 3-day free trial
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/pricing" className="mt-4 text-[14px] text-fg-secondary underline underline-offset-4 hover:text-fg">
              Compare plans
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
