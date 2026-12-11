import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { pct, PARTNER_TERMS } from "@/lib/partners/terms";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Why Stakethread: the equity and secretarial ledger your books tool doesn't keep",
  alternates: { canonical: "/why-stakethread" },
  description: `What ${SITE.name} does, what it doesn't, and how it compares with books-first AI back offices such as AriaOS. Sourced and dated.`,
};

/*
 * Facts about AriaOS on this page come from its public pages, opened 10-11 Dec 2026:
 * https://artifinance.io/ , /pricing , /partners (updated 13 Nov 2026), /connect , /design-partners , /tax-coverage.html
 * Keep every AriaOS line to what those pages say. Never add claims we haven't checked, and re-check each quarter.
 */
const CHECKED = "11 December 2026";

const KEEPS = [
  { title: "Cap table, ESOPs and vesting", body: "Equity, CCPS, CCDs, SAFEs and option pools on one securities ledger, with round modelling and exit waterfalls in rupees.", forms: "SH-6 register of ESOPs" },
  { title: "Statutory registers and share certificates", body: "Registers kept in step with every allotment and transfer, and certificates with distinctive numbers.", forms: "MGT-1, SH-1, SH-4" },
  { title: "MCA and ROC filing packs", body: "Drafted from the ledger for your CS or CA to check and file: never filed by software on its own.", forms: "PAS-3, SH-7, MGT-14, FC-GPR" },
  { title: "Board and general meetings", body: "Notices, agendas, minutes and resolutions, with e-signatures and an audit trail.", forms: "SS-1, SS-2" },
  { title: "A workspace for CA and CS firms", body: "Every client in one place: requests, fees, deadlines, client portals and team workload, priced per client.", forms: "" },
];

type Cell = string;
const ROWS: Array<{ topic: string; us: Cell; them: Cell }> = [
  {
    topic: "Main job",
    us: "The equity and company-secretarial record: cap table, registers, board papers and MCA filing packs.",
    them: "An AI back office whose pilot is month-end finance: bank reconciliation, payables and receivables ageing, GST and TDS reconciliation, and an MIS pack.",
  },
  { topic: "Cap table, ESOPs, vesting, waterfalls", us: "Yes, core.", them: "Not shown on its public pages." },
  { topic: "Statutory registers and share certificates", us: "Yes, kept from the ledger.", them: "Not shown on its public pages." },
  {
    topic: "MCA/ROC forms",
    us: "Filing packs for named forms (PAS-3, SH-7, MGT-14, FC-GPR and more), for a CA/CS to review and file.",
    them: "A Secretarial app on the Pro plan; no MCA or ROC form is named on its pages.",
  },
  { topic: "Books, bank and GST/TDS reconciliation", us: "No. Keep your books tool; Stakethread sits beside it.", them: "Yes, the core of its pilot." },
  {
    topic: "CA/CS firm workspace",
    us: "Yes, with plans priced per client.",
    them: "No firm plan is listed; CA and accounting firms can join as referral partners.",
  },
  {
    topic: "Claude and ChatGPT connector",
    us: "Yes (MCP with OAuth). Two-step verification, 1-hour sign-in, 90-day connections, read-only unless you allow drafts, and cap table reads on the audit trail.",
    them: "Yes (MCP with OAuth). Two-step verification, 1-hour sign-in, 90-day connections, and only unposted draft journal entries.",
  },
  { topic: "Public API", us: "Read-only REST API with an OpenAPI description, plus signed webhooks.", them: "Not listed on its public pages." },
  {
    topic: "Price",
    us: "₹399 to ₹2,499 a month for one company; firms from ₹2,499 a month for 10 clients. No setup fee; sign up and start on your own.",
    them: "₹3,999 to ₹79,999 a month, plus a ₹40,000 to ₹3,00,000 setup fee on Basic and above. Plans are assigned after terms are agreed in writing.",
  },
  {
    topic: "Partner payouts",
    us: `${pct(PARTNER_TERMS.introRate)} of fees for ${PARTNER_TERMS.introMonths} months, then ${pct(PARTNER_TERMS.ongoingRate)}. Live partner dashboard. Company secretaries named as partners.`,
    them: "10% of first-year fees at the first payment, 10% more at six months, then 10% a year, and 15% of setup fees. No partner dashboard yet.",
  },
];

export default function WhyStakethreadPage() {
  return (
    <div>
      <section className="ledger-paper relative overflow-hidden">
        <div className="mx-auto max-w-4xl px-5 py-14 sm:px-8 sm:py-20">
          <h1 className="font-editorial text-[36px] leading-[1.05] text-fg sm:text-[52px]">Keep your books tool. Add the ledger it doesn&apos;t keep.</h1>
          <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-fg-secondary">
            {SITE.name} is the equity and company-secretarial record for Indian private companies and the CA and CS firms that look after them. It doesn&apos;t do
            your books, and it doesn&apos;t pretend to. It keeps the cap table, the registers and the board papers that books software can&apos;t build from a bank
            statement.
          </p>
          <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
            <Link href="/auth?mode=register" className="btn btn-primary h-12 px-6 text-[15px]">
              Start free trial
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/pricing" className="self-start text-[15px] font-medium text-fg underline underline-offset-4 sm:self-auto">
              See pricing
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <h2 className="font-editorial text-[30px] leading-[1.1] text-fg sm:text-[38px]">What {SITE.name} keeps</h2>
        <ol className="mt-10 grid gap-x-12 border-t border-line-strong md:grid-cols-2">
          {KEEPS.map((e, i) => (
            <li key={e.title} className="grid grid-cols-[2.25rem_1fr] gap-x-3 border-b border-line py-6">
              <span className="font-num pt-0.5 text-[13px] text-fg-muted" aria-hidden>
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <h3 className="text-[16.5px] font-semibold tracking-[-0.01em] text-fg">{e.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-fg-secondary">{e.body}</p>
                {e.forms && <p className="mt-2 text-[13px] text-fg-muted">{e.forms}</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y border-line bg-surface-subtle/60">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
          <h2 className="font-editorial text-[30px] leading-[1.1] text-fg sm:text-[38px]">{SITE.name} and AriaOS, side by side</h2>
          <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-fg-secondary">
            Founders and CAs ask how we compare with AriaOS, an AI back office from Anthrotech Private Limited. Mostly we do different jobs, and many companies could
            use both. Everything about AriaOS below is from its public pages as of {CHECKED}; we haven&apos;t used its product.
          </p>
          <div className="mt-10 divide-y divide-line border-y border-line-strong">
            <div className="hidden grid-cols-[1fr_1.5fr_1.5fr] gap-6 py-3 text-[13px] text-fg-muted sm:grid">
              <span>Topic</span>
              <span>{SITE.name}</span>
              <span>AriaOS (from its website)</span>
            </div>
            {ROWS.map((r) => (
              <div key={r.topic} className="grid gap-2 py-5 sm:grid-cols-[1fr_1.5fr_1.5fr] sm:gap-6">
                <h3 className="text-[15px] font-semibold text-fg">{r.topic}</h3>
                <p className="text-[14px] leading-relaxed text-fg">
                  <span className="text-fg-muted sm:hidden">{SITE.name}: </span>
                  {r.us}
                </p>
                <p className="text-[14px] leading-relaxed text-fg-secondary">
                  <span className="text-fg-muted sm:hidden">AriaOS: </span>
                  {r.them}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-[13px] leading-relaxed text-fg-muted">
            Sources, opened {CHECKED}:{" "}
            {[
              ["https://artifinance.io/", "home"],
              ["https://artifinance.io/pricing", "pricing"],
              ["https://artifinance.io/partners", "partners"],
              ["https://artifinance.io/connect", "connector"],
              ["https://artifinance.io/design-partners", "design partners"],
              ["https://artifinance.io/tax-coverage.html", "tax coverage"],
            ].map(([href, label], i, a) => (
              <span key={href}>
                <a href={href} rel="nofollow noopener" target="_blank" className="underline underline-offset-2">
                  {label}
                </a>
                {i < a.length - 1 ? ", " : "."}
              </span>
            ))}{" "}
            {SITE.name} is not affiliated with AriaOS or Anthrotech. Prices are per month before GST. If something here is out of date,{" "}
            <Link href="/contact?topic=comparison" className="underline underline-offset-2">
              tell us
            </Link>{" "}
            and we&apos;ll fix it.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="surface-card rounded-3xl p-7">
            <h2 className="text-[20px] font-semibold text-fg">For founders</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-fg-secondary">
              Your books tool tells you what you spent. {SITE.name} tells you who owns the company, what the board approved and what is due at the ROC, with the
              papers ready for your CS. Ask Claude or ChatGPT about any of it once you connect.
            </p>
          </div>
          <div className="relative overflow-hidden rounded-3xl bg-night p-7 text-night-fg dark:border dark:border-line dark:bg-surface dark:text-fg">
            <h2 className="text-[20px] font-semibold">For CA and CS firms</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-night-secondary dark:text-fg-secondary">
              Run every client&apos;s secretarial work from one workspace, and earn {pct(PARTNER_TERMS.introRate)} of what the clients you refer pay for{" "}
              {PARTNER_TERMS.introMonths} months.
            </p>
            <Link href="/partners" className="mt-5 inline-block text-[15px] font-medium underline underline-offset-4">
              See the partner programme
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
