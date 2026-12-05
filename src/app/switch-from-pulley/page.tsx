import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Download, FileSpreadsheet, ShieldCheck } from "lucide-react";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Moving from Pulley? Bring your cap table over",
  alternates: { canonical: "/switch-from-pulley" },
  description: `Export your cap table from Pulley and import it into ${SITE.name} in minutes, with Indian statutory registers, filing packs and ESOP vesting built from it.`,
};

/*
 * Facts used on this page (checked 2026-12-03):
 * Pulley announced it is winding down; operations end 8 Dec 2026 and data access ends 31 Jan 2027.
 * Sources: https://www.bpm.com/insights/pulley-is-shutting-down/ , https://eqvista.com/pulley-shutdown-key-date-data/
 * Keep the wording to what Pulley announced; never add claims about Pulley we haven't verified.
 */

const STEPS = [
  {
    icon: Download,
    title: "Export from Pulley",
    body: "Download your cap table, option grants and convertibles as CSV or Excel. Keep a copy of your signed documents too.",
  },
  {
    icon: FileSpreadsheet,
    title: "Upload it here",
    body: "We match the columns for you and show a preview of every holder, class and grant before anything is saved.",
  },
  {
    icon: CheckCircle2,
    title: "Check the result",
    body: "Your registers, ESOP vesting and the filings each issue needs are built from the imported ledger, ready for your CS to review.",
  },
];

const GAINS = [
  "Register of members (MGT-1), allotments, transfers (SH-4) and ESOPs (SH-6), kept in sync",
  "PAS-3, SH-7, MGT-14 and FC-GPR filing packs drafted from each allotment",
  "Share certificates in Form SH-1 with distinctive numbers",
  "CCPS, CCDs and iSAFEs, round modelling and exit waterfalls in rupees",
  "Your CA or CS can work in the same workspace",
];

export default function SwitchFromPulleyPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] text-fg-secondary">
        <span className="h-1.5 w-1.5 rounded-full bg-due" />
        Pulley has announced it stops operating on 8 December 2026
      </p>
      <h1 className="mt-6 text-[36px] font-semibold leading-[1.05] tracking-tight text-fg sm:text-[48px]">
        Moving from Pulley? Bring your cap table over in minutes.
      </h1>
      <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-fg-secondary">
        Pulley has said customer data stays available to download until 31 January 2027. Export it now, then import it into{" "}
        {SITE.name}: built for Indian private limited companies and the CA and CS firms that look after them.
      </p>
      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
        <Link href="/auth?mode=register&next=%2Fimport" className="btn btn-primary h-12 px-6 text-[15px]">
          Start free and import
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
        <Link href="/contact?topic=pulley" className="self-start text-[15px] font-medium text-fg underline underline-offset-4 sm:self-auto">
          Ask us to help move it
        </Link>
      </div>

      <ol className="mt-14 grid gap-4 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="surface-card rounded-2xl p-5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-surface-subtle text-fg-secondary">
              <s.icon className="h-5 w-5" />
            </span>
            <p className="mt-4 text-[13px] text-fg-muted">Step {i + 1}</p>
            <h2 className="mt-0.5 text-[16px] font-semibold text-fg">{s.title}</h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-fg-secondary">{s.body}</p>
          </li>
        ))}
      </ol>

      <section className="surface-card mt-10 rounded-2xl p-6 sm:p-8">
        <h2 className="text-[20px] font-semibold text-fg">What you get on top of a cap table</h2>
        <ul className="mt-4 space-y-2.5">
          {GAINS.map((g) => (
            <li key={g} className="flex items-start gap-2.5 text-[15px] text-fg-secondary">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-pos" />
              {g}
            </li>
          ))}
        </ul>
        <p className="mt-6 flex items-start gap-2 text-[13px] text-fg-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          {SITE.name} is not affiliated with Pulley. Check the import preview against your own records before you rely on it.
        </p>
      </section>
    </div>
  );
}
