"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, LifeBuoy, Search } from "lucide-react";
import { loadGlossary, searchGlossary, slugifyTerm, type GlossaryTerm } from "@/lib/help/glossary";
import { cn } from "@/components/ui/primitives";

export function HelpCentre() {
  const [terms, setTerms] = useState<GlossaryTerm[] | null>(null);
  const [query, setQuery] = useState("");
  const [area, setArea] = useState<string>("All");

  useEffect(() => {
    let live = true;
    loadGlossary().then((t) => {
      if (!live) return;
      // Deep links (/help?q=CCPS#ccps from the command palette) open filtered to that term.
      const q = new URLSearchParams(window.location.search).get("q");
      if (q) setQuery(q);
      setTerms(t);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!terms || !window.location.hash) return;
    const el = document.getElementById(window.location.hash.slice(1));
    if (el instanceof HTMLDetailsElement) {
      el.open = true;
      el.scrollIntoView({ block: "center" });
    }
  }, [terms]);

  const areas = useMemo(() => ["All", ...new Set((terms ?? []).map((t) => t.area))], [terms]);
  const shown = useMemo(() => {
    const found = searchGlossary(terms ?? [], query);
    return area === "All" ? found : found.filter((t) => t.area === area);
  }, [terms, query, area]);

  return (
    <div className="page py-8 sm:py-10 px-4 sm:px-8">
      <header className="max-w-2xl">
        <p className="eyebrow flex items-center gap-2">
          <BookOpen className="h-4 w-4" aria-hidden /> Help centre
        </p>
        <h1 className="page-title mt-2">What does that mean?</h1>
        <p className="mt-3 text-[15px] text-fg-secondary">
          Cap table, ESOP and filing words in plain language. Dates and forms change, so check with your CA, CS or lawyer before you file.
        </p>
      </header>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="glass flex h-11 flex-1 items-center gap-2.5 rounded-full px-4">
          <Search className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden />
          <span className="sr-only">Search the glossary</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search: CCPS, FC-GPR, vesting…"
            className="w-full min-w-0 bg-transparent text-[15px] text-fg placeholder:text-fg-muted focus:outline-none"
          />
        </label>
      </div>

      <div role="group" aria-label="Filter by topic" className="mt-3 flex flex-wrap gap-2">
        {areas.map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={a === area}
            onClick={() => setArea(a)}
            className={cn("chip cursor-pointer", a === area ? "bg-fg text-canvas border-fg" : "bg-surface-subtle text-fg-secondary border-line")}
          >
            {a}
          </button>
        ))}
      </div>

      <p className="sr-only" aria-live="polite">
        {terms ? `${shown.length} terms shown` : "Loading terms"}
      </p>

      <div className="mt-6 grid gap-3">
        {terms === null ? (
          Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-16 rounded-2xl" />)
        ) : shown.length === 0 ? (
          <div className="surface-card p-6 text-center">
            <p className="section-title">No term matches “{query}”.</p>
            <p className="mt-1 text-sm text-fg-muted">Try a shorter word, or ask us below.</p>
          </div>
        ) : (
          shown.map((t) => (
            <details key={t.term} id={slugifyTerm(t.term)} className="surface-card group p-0 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-start gap-3 rounded-2xl p-4 sm:p-5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-fg">{t.term}</span>
                  <span className="mt-0.5 block text-sm text-fg-secondary">{t.short}</span>
                </span>
                <span className="chip shrink-0 bg-surface-subtle text-fg-muted border-line">{t.area}</span>
              </summary>
              <div className="px-4 pb-4 sm:px-5 sm:pb-5 -mt-1">
                <p className="text-[14px] leading-relaxed text-fg-secondary">{t.long}</p>
                {t.link && (
                  <Link href={t.link} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-fg hover:underline">
                    Open it in Stakethread <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                )}
              </div>
            </details>
          ))
        )}
      </div>

      <div className="surface-card mt-8 flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <LifeBuoy className="h-6 w-6 shrink-0 text-fg-muted" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="section-title">Still stuck?</p>
          <p className="text-sm text-fg-muted">Take the app tour, check if anything is down, or write to us.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/status" className="btn btn-secondary btn-sm">System status</Link>
          <Link href="/contact" className="btn btn-primary btn-sm">Contact support</Link>
        </div>
      </div>
    </div>
  );
}
