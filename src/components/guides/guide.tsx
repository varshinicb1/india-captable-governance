import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { fmtDay } from "@/lib/format";
import { GUIDE_PATHS, type GuideId } from "@/lib/guides/paths";
import { GUIDES, SOURCES_READ_ON } from "@/lib/guides/registry";
import { OFFICIAL, type Source } from "@/lib/guides/sources";
import { CopyButton } from "./copy-button";

/**
 * Building blocks for the public guides (src/app/guides). Every guide runs in the same order: the answer, the
 * thing to use, the detail, the rule with its source, then where to go next. Server-rendered, so all of the text
 * is in the first HTML.
 */

export const textLink = "font-medium text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg";
const WRAP = "mx-auto max-w-6xl px-5 sm:px-8";
const H2 = "font-editorial text-[28px] leading-[1.12] text-fg sm:text-[36px]";

/** Sign-up link that opens the right place in the app afterwards. */
export const startLink = (next: string) => `/auth?mode=register&next=${encodeURIComponent(next)}`;

/** Stops a form name such as MGT-7 from breaking at its hyphen. */
function keepFormNames(text: string): ReactNode[] {
  return text.split(/([A-Z]{2,}-[\dA-Z]+)/g).map((part, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

export interface Answer {
  label: string;
  value: string;
  note?: string;
}

export function GuideHero({
  title,
  intro,
  answers,
  cta,
  jump,
  parent,
}: {
  title: string;
  intro: ReactNode;
  answers: Answer[];
  cta: { href: string; label: string };
  jump: { href: string; label: string };
  parent?: GuideId;
}) {
  return (
    <section className="ledger-paper relative overflow-hidden">
      <div className={`${WRAP} grid gap-10 py-12 sm:py-16 lg:grid-cols-[1.1fr_1fr] lg:gap-16`}>
        <div>
          {parent && (
            <p className="mb-4 text-[14px] text-fg-secondary">
              <Link href={GUIDE_PATHS[parent]} className={`${textLink} inline-block py-1`}>
                {GUIDES[parent].name}
              </Link>
            </p>
          )}
          <h1 className="font-editorial text-[34px] leading-[1.06] text-fg sm:text-[48px]">{keepFormNames(title)}</h1>
          <div className="mt-5 max-w-xl text-[17px] leading-relaxed text-fg-secondary">{intro}</div>
          <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
            <Link href={cta.href} className="btn btn-primary h-12 px-6 text-[15px]">
              {cta.label}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <a href={jump.href} className={`${textLink} self-start py-2 text-[15px] sm:self-auto`}>
              {jump.label}
            </a>
          </div>
        </div>
        <dl className="self-start border-y border-line-strong bg-canvas">
          {answers.map((a, i) => (
            <div key={a.label} className={`py-5 ${i ? "border-t border-line" : ""}`}>
              <dt className="flex items-center gap-3 text-[14px] text-fg-secondary">
                {i === 0 && <span className="thread-knot shrink-0" aria-hidden />}
                {a.label}
              </dt>
              <dd className="mt-1.5">
                <span className="font-num text-[24px] font-semibold tracking-[-0.02em] text-fg sm:text-[28px]">{a.value}</span>
                {a.note && <span className="mt-1 block text-[14px] leading-relaxed text-fg-secondary">{a.note}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function GuideSection({ id, title, intro, tint, children }: { id?: string; title: string; intro?: ReactNode; tint?: boolean; children: ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-20 ${tint ? "border-y border-line bg-surface-subtle/60" : ""}`}>
      <div className={`${WRAP} py-14 sm:py-18`}>
        <h2 className={H2}>{title}</h2>
        {intro && <div className="mt-3 max-w-3xl text-[15.5px] leading-relaxed text-fg-secondary">{intro}</div>}
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

/** Shows **bold** and [blanks] in a plain-text format. Form SH-1 prints its own legal reference in brackets, which is not a blank. */
function rich(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\])/g).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{rich(part.slice(2, -2))}</strong>;
    if (part.startsWith("[") && !part.startsWith("[Pursuant to")) {
      return (
        <span key={i} className="border-b border-dashed border-line-strong text-fg-secondary">
          {part}
        </span>
      );
    }
    return part;
  });
}

/** A document to copy, laid out as a page of ruled paper. `text` is plain text with **bold** and [blanks]. */
export function FormatSheet({ id, title, text, children }: { id: string; title: string; text: string; children?: ReactNode }) {
  return (
    <article className="surface-card overflow-hidden rounded-3xl">
      <div className="flex flex-col gap-4 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-fg">{title}</h3>
        <CopyButton targetId={id} />
      </div>
      <div id={id} className="space-y-4 px-5 py-7 text-[15px] leading-relaxed text-fg [overflow-wrap:anywhere] sm:px-8 sm:py-9">
        {text.split(/\n{2,}/).map((p, i) => (
          <p key={i} className="whitespace-pre-line">
            {rich(p)}
          </p>
        ))}
      </div>
      {children && <div className="border-t border-line px-5 py-5 text-[14.5px] leading-relaxed text-fg-secondary sm:px-8">{children}</div>}
    </article>
  );
}

/** Numbered ledger entries, for steps and checks. */
export function Entries({ items }: { items: Array<{ title: string; body: ReactNode }> }) {
  return (
    <ol className="grid gap-x-12 border-t border-line-strong md:grid-cols-2">
      {items.map((e, i) => (
        <li key={e.title} className="grid grid-cols-[2.25rem_1fr] gap-x-3 border-b border-line py-6">
          <span className="font-num pt-0.5 text-[13px] text-fg-muted" aria-hidden>
            {String(i + 1).padStart(2, "0")}
          </span>
          <div>
            <h3 className="text-[16.5px] font-semibold tracking-[-0.01em] text-fg">{e.title}</h3>
            <div className="mt-1.5 text-[14.5px] leading-relaxed text-fg-secondary">{e.body}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A small table that becomes stacked rows on a phone, each cell keeping its column name. */
export function RuledTable({ head, rows, caption }: { head: string[]; rows: ReactNode[][]; caption: string }) {
  return (
    <table className="block w-full border-y border-line-strong text-left text-[15px] sm:table">
      <caption className="sr-only">{caption}</caption>
      <thead className="hidden sm:table-header-group">
        <tr className="border-b border-line text-[13px] text-fg-muted">
          {head.map((h) => (
            <th key={h} scope="col" className="py-3 pr-6 font-medium">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="block divide-y divide-line sm:table-row-group">
        {rows.map((r, i) => (
          <tr key={i} className="block py-4 sm:table-row sm:py-0">
            {r.map((c, j) =>
              j === 0 ? (
                <th key={j} scope="row" className="block font-semibold text-fg sm:table-cell sm:py-4 sm:pr-6 sm:align-top">
                  {c}
                </th>
              ) : (
                <td key={j} className="mt-1 flex justify-between gap-4 text-fg-secondary sm:mt-0 sm:table-cell sm:py-4 sm:pr-6 sm:align-top">
                  <span className="shrink-0 text-fg-muted sm:hidden">{head[j]}</span>
                  <span className="text-right sm:text-left">{c}</span>
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Questions({ items }: { items: Array<{ q: string; a: ReactNode }> }) {
  return (
    <GuideSection title="Questions people ask">
      <div className="max-w-3xl divide-y divide-line border-y border-line">
        {items.map((f) => (
          <details key={f.q} className="faq group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-[16px] font-medium text-fg [&::-webkit-details-marker]:hidden">
              {f.q}
              <span className="relative h-4 w-4 shrink-0 text-fg-muted" aria-hidden>
                <span className="absolute top-1/2 left-0 h-px w-4 bg-current" />
                <span className="absolute top-0 left-1/2 h-4 w-px bg-current transition-transform duration-200 group-open:scale-y-0" />
              </span>
            </summary>
            <div className="pb-5 text-[14.5px] leading-relaxed text-fg-secondary">{f.a}</div>
          </details>
        ))}
      </div>
    </GuideSection>
  );
}

/** The rule, where to read it, and the line a CA or CS signs. */
export function RuleAndSource({ id, sources }: { id: GuideId; sources: Source[] }) {
  const by = GUIDES[id].checkedBy;
  return (
    <GuideSection title="The rule, and where to read it" tint>
      <ul className="divide-y divide-line border-y border-line-strong">
        {sources.map((s) => (
          <li key={s.rule} className="grid gap-1.5 py-5 md:grid-cols-[1fr_1.6fr_1fr] md:gap-8">
            <h3 className="text-[15px] font-semibold text-fg">{s.rule}</h3>
            <p className="text-[14.5px] leading-relaxed text-fg-secondary">{s.says}</p>
            <p className="text-[14.5px]">
              <a href={s.href} target="_blank" rel="noopener" className={`${textLink} inline-block py-1 md:py-0`}>
                {s.site}
              </a>
            </p>
          </li>
        ))}
      </ul>
      <dl className="mt-10 grid max-w-3xl gap-6 text-[14.5px] sm:grid-cols-[2fr_1fr]">
        {[
          { label: "Checked by (CA or company secretary)", value: by && `${by.name}, ${by.membership}` },
          { label: "Date", value: by && fmtDay(by.date) },
        ].map((f) => (
          <div key={f.label}>
            <dt className="text-fg-secondary">{f.label}</dt>
            <dd className="mt-1 min-h-8 border-b border-line-strong pt-1 font-medium text-fg">{f.value || <span className="sr-only">Not filled in yet</span>}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 max-w-3xl text-[14px] leading-relaxed text-fg-secondary">
        We last read these sources on {fmtDay(SOURCES_READ_ON)}. Rules, forms and dates change, and your articles or shareholder agreement can ask for more. This page
        is general information, not legal advice. Ask your CA or company secretary before you file. The government publishes the Act on{" "}
        <a href={OFFICIAL.indiaCode.href} target="_blank" rel="noopener" className={textLink}>
          India Code
        </a>{" "}
        and the rules, forms and circulars on the{" "}
        <a href={OFFICIAL.mca.href} target="_blank" rel="noopener" className={textLink}>
          MCA website
        </a>
        .
      </p>
    </GuideSection>
  );
}

export function RelatedGuides({ id }: { id: GuideId }) {
  return (
    <GuideSection title="Read next">
      <ul className="grid border-t border-line-strong sm:grid-cols-2 lg:grid-cols-4">
        {[
          ...GUIDES[id].related.map((r) => ({ href: GUIDE_PATHS[r] as string, name: GUIDES[r].name, blurb: GUIDES[r].blurb })),
          { href: "/pricing", name: "Pricing", blurb: "Plans for one company, a group, or a CA or CS firm." },
        ].map((g) => (
          <li key={g.href} className="border-b border-line py-5 sm:pr-6">
            <Link href={g.href} className={`${textLink} inline-block py-1 text-[15.5px]`}>
              {g.name}
            </Link>
            <p className="mt-1 text-[14px] leading-relaxed text-fg-secondary">{g.blurb}</p>
          </li>
        ))}
      </ul>
    </GuideSection>
  );
}
