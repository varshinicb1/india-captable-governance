import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MascotSlot } from "@/components/marketing/mascot-slot";
import { fmtInr } from "@/lib/format";
import { pct, PARTNER_TERMS } from "@/lib/partners/terms";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Partner programme for CA and CS firms",
  alternates: { canonical: "/partners" },
  description: `Refer clients to ${SITE.name} and earn ${pct(PARTNER_TERMS.introRate)} of what they pay for ${PARTNER_TERMS.introMonths} months, then ${pct(PARTNER_TERMS.ongoingRate)} for as long as they stay. Live dashboard, monthly payouts.`,
};

const T = PARTNER_TERMS;

const STEPS = [
  { title: "Join from your firm workspace", body: "One click for owners and admins of a CA or CS firm workspace. You get a link and a short code straight away." },
  { title: "Share it with clients", body: `Founders who sign up from your link within ${T.cookieDays} days, or type your code, are linked to your firm.` },
  { title: "Keep serving them", body: "Run their registers, filings and board papers from your Practice workspace, or get invited into theirs. The client stays yours." },
  { title: "Watch it live", body: "Every referred workspace, its plan and the commission it earns is on your dashboard the day the payment lands." },
  {
    title: "Get paid every month",
    body: `Once you are owed ${fmtInr(T.minPayoutPaise / 100)}, after a ${T.holdDays}-day refund window. TDS is deducted where the law needs it, with a certificate.`,
  },
];

const growth = 999;
const EXAMPLES = [
  { label: "One client on Growth", monthly: growth, clients: 1 },
  { label: "Ten clients on Growth", monthly: growth, clients: 10 },
  { label: "Ten clients on Scale", monthly: 2499, clients: 10 },
];

export default function PartnersPage() {
  return (
    <div>
      <section className="ledger-paper relative overflow-hidden">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.2fr_0.8fr]">
          <div>
            <h1 className="font-editorial text-[36px] leading-[1.05] text-fg sm:text-[52px]">
              Your clients need a clean cap table. Refer them and earn {pct(T.introRate)} for two years.
            </h1>
            <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-fg-secondary">
              For chartered accountants, company secretaries and cost accountants. Earn {pct(T.introRate)} of every payment a referred workspace makes,
              before GST, for its first {T.introMonths} months, then {pct(T.ongoingRate)} for as long as it pays. Company secretaries are partners in their own
              right, not an afterthought.
            </p>
            <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
              <Link href="/partners/dashboard" className="btn btn-primary h-12 px-6 text-[15px]">
                Join as a partner
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <a href="#terms" className="self-start text-[15px] font-medium text-fg underline underline-offset-4 sm:self-auto">
                Read the terms
              </a>
            </div>
          </div>
          <div className="hidden justify-center lg:flex">
            <MascotSlot pose="wave" size={168} label="Dhaagu waving" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <h2 className="font-editorial text-[30px] leading-[1.1] text-fg sm:text-[38px]">How it works</h2>
        <ol className="mt-10 grid gap-x-12 border-t border-line-strong md:grid-cols-2">
          {STEPS.map((s, i) => (
            <li key={s.title} className="grid grid-cols-[2.25rem_1fr] gap-x-3 border-b border-line py-6">
              <span className="font-num pt-0.5 text-[13px] text-fg-muted" aria-hidden>
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <h3 className="text-[16.5px] font-semibold tracking-[-0.01em] text-fg">{s.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-fg-secondary">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-night text-night-fg dark:border-y dark:border-line dark:bg-surface dark:text-fg">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
          <h2 className="font-editorial text-[30px] leading-[1.1] sm:text-[38px]">What that looks like</h2>
          <p className="mt-3 max-w-2xl text-[15px] text-night-secondary dark:text-fg-secondary">Monthly plan prices before GST, from the pricing page.</p>
          <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-night-line sm:grid-cols-3 dark:border-line">
            {EXAMPLES.map((e) => {
              const first = e.monthly * e.clients * T.introRate;
              const later = e.monthly * e.clients * T.ongoingRate;
              return (
                <div key={e.label} className="p-6">
                  <p className="text-[14px] text-night-secondary dark:text-fg-secondary">{e.label}</p>
                  <p className="font-num mt-2 text-[28px] font-semibold">{fmtInr(first)} a month</p>
                  <p className="mt-1 text-[13px] text-night-muted dark:text-fg-muted">
                    for {T.introMonths} months ({fmtInr(first * T.introMonths)} in all), then {fmtInr(later)} a month
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="terms" className="mx-auto max-w-3xl scroll-mt-24 px-5 py-16 sm:px-8 sm:py-20">
        <h2 className="font-editorial text-[28px] leading-[1.12] text-fg sm:text-[34px]">Partner terms</h2>
        <p className="mt-2 text-[14px] text-fg-muted">Version {T.version}. Partners accept these when they join; we tell partners before any change.</p>
        <ol className="mt-6 list-decimal space-y-3 pl-5 text-[15px] leading-relaxed text-fg-secondary">
          <li>Open to CA, CS and CMA firms and practitioners with a {SITE.name} firm workspace. Owners or admins of that workspace join for the firm.</li>
          <li>
            A referral is a new workspace created from your link or with your code. The first partner wins. Your own firm, and people already in your firm, can&apos;t
            be referred. Links are remembered for {T.cookieDays} days in the visitor&apos;s browser.
          </li>
          <li>
            Commission is {pct(T.introRate)} of fees we receive from the referred workspace, excluding GST and net of refunds, for {T.introMonths} months from the
            date it was created, then {pct(T.ongoingRate)} while it keeps paying. Trials and free access earn nothing until the workspace pays.
          </li>
          <li>
            Commission becomes payable {T.holdDays} days after the client&apos;s payment. We pay monthly by bank transfer or UPI once at least {fmtInr(T.minPayoutPaise / 100)}{" "}
            is payable, deducting TDS where the Income-tax Act requires it. If you are GST-registered, send us a tax invoice for the amount.
          </li>
          <li>The referred client can see on their Billing page that your firm referred them. We never share their data with you; you see only the workspace name, plan and commission.</li>
          <li>
            Your professional body&apos;s rules decide whether you may accept a referral share. ICAI and ICSI rules restrict some fee sharing by members in practice and
            treat disclosure to the client as a safeguard. Check them before you join; if they don&apos;t allow it, tell us and we won&apos;t pay commission to you.
          </li>
          <li>No spam, no paid ads on our brand name, and no claims about {SITE.name} that aren&apos;t on our website. We may pause a partner account that breaks these.</li>
          <li>
            Operated by M L Dynamic Solutions Private Limited, Hyderabad. Questions:{" "}
            <Link href="/contact?topic=partners" className="text-accent underline underline-offset-2">
              contact us
            </Link>
            .
          </li>
        </ol>
        <p className="mt-8 text-[14px] text-fg-secondary">
          Comparing tools for a client?{" "}
          <Link href="/why-stakethread" className="text-accent underline underline-offset-2">
            See what {SITE.name} does and doesn&apos;t do
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
