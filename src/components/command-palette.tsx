"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Calculator,
  FileCheck2,
  FileSignature,
  FileText,
  FolderLock,
  Layers,
  LockKeyhole,
  Moon,
  Search,
  ShieldCheck,
  Stamp,
  Sun,
  TrendingUp,
  UserRound,
  Users,
} from "lucide-react";
import { useTheme } from "./theme-provider";
import type { NavStartupItem } from "./top-nav";
import { mayOpen } from "@/lib/nav";
import { EXTRA_COMMANDS, EXTRA_NAV_PAGES, resolveHref, visibleTo, type NavContext } from "@/lib/nav-extra";
import { loadGlossary, searchGlossary, slugifyTerm, type GlossaryTerm } from "@/lib/help/glossary";

interface SearchHit {
  type: "company" | "person" | "document";
  id: string;
  label: string;
  hint: string;
  href: string;
}

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: "firm" | "founder" | "round" | "waterfall" | "drafts" | "dataroom" | "compliance" | "audit" | "auth" | "theme" | "letterhead" | "studio" | "hr" | "finance";
  keywords?: string;
  /** Where it goes. Left out for things that are not a page. */
  href?: string;
  run: () => void;
}

/** The company in an address such as /startups/acme. */
const slugIn = (href: string) => /^\/(?:startups|founder|capital|portal|books)\/([^/?#]+)/.exec(href)?.[1];

export function CommandPalette({
  startups,
  activeSlug,
  navCtx = null,
  open,
  onOpenChange,
}: {
  startups: NavStartupItem[];
  activeSlug: string;
  navCtx?: NavContext | null;
  open: boolean;
  onOpenChange: (next: boolean) => void;
}) {
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const [glossary, setGlossary] = useState<GlossaryTerm[]>([]);
  const [found, setFound] = useState<{ q: string; results: SearchHit[] }>({ q: "", results: [] });

  // Global search (companies, people, data-room documents) for signed-in users, debounced.
  useEffect(() => {
    const q = query.trim();
    if (!open || !navCtx || q.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal, cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ results: SearchHit[] }>) : { results: [] }))
        .then((j) => setFound({ q, results: j.results }))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, open, navCtx]);

  // The glossary is a static file; fetch it the first time the palette opens.
  useEffect(() => {
    if (open && glossary.length === 0) void loadGlossary().then(setGlossary);
  }, [open, glossary.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === "Escape" && open) {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items: CommandItem[] = useMemo(() => {
    const go = (href: string) => {
      onOpenChange(false);
      setQuery("");
      // No cap table yet: company pages would 404, so open setup.
      router.push(href.includes("__no-company__") ? "/onboarding" : href);
    };

    const list: CommandItem[] = [
      { id: "do-pay-tds", group: "Do it now", label: "Pay TDS / file a deadline", hint: "TDS, GST, PF, ROC", icon: "compliance", href: "/calendar", run: () => go("/calendar") },
      { id: "do-receipt", group: "Do it now", label: "Record investor money received", hint: "Against a share issue", icon: "finance", href: `/capital/${activeSlug}`, run: () => go(`/capital/${activeSlug}`) },
      { id: "do-hire", group: "Do it now", label: "Add a hire", hint: "Offer letter and ESOP", icon: "hr", href: "/hr", run: () => go("/hr") },
      { id: "do-valuation", group: "Do it now", label: "Add a valuation report", hint: "FMV for issues and ESOPs", icon: "finance", href: `/capital/${activeSlug}`, run: () => go(`/capital/${activeSlug}`) },
      { id: "do-round", group: "Do it now", label: "Model a funding round", hint: "See dilution live", icon: "round", href: `/startups/${activeSlug}?tab=round`, run: () => go(`/startups/${activeSlug}?tab=round`) },
      { id: "do-pas3", group: "Do it now", label: "Draft a share allotment resolution (PAS-3)", hint: "On your letterhead", icon: "studio", href: "/studio?template=cs-board-allotment", run: () => go("/studio?template=cs-board-allotment") },
      { id: "do-mou", group: "Do it now", label: "Draft an MoU", hint: "On your letterhead", icon: "studio", href: "/studio?template=legal-mou", run: () => go("/studio?template=legal-mou") },
      { id: "do-meeting", group: "Do it now", label: "Call a board meeting", hint: "Notice, agenda and minutes", icon: "studio", href: "/boardroom", run: () => go("/boardroom") },
      { id: "do-import", group: "Do it now", label: "Import a cap table", hint: "Excel, CSV, Carta, Pulley or Qapita export", icon: "compliance", href: "/import", run: () => go("/import") },
      { id: "do-autopilot", group: "Do it now", label: "Close the month / fix diligence gaps", hint: "Autopilot", icon: "studio", href: "/automations", run: () => go("/automations") },
      { id: "nav-dashboard", group: "Go to", label: "Today", hint: "What needs you now", icon: "firm", href: "/dashboard", run: () => go("/dashboard") },
      { id: "nav-captable", group: "Go to", label: "Cap table", hint: "Who owns what", icon: "round", href: `/startups/${activeSlug}`, run: () => go(`/startups/${activeSlug}`) },
      { id: "nav-hr", group: "Go to", label: "Team", hint: "People", icon: "hr", href: "/hr", run: () => go("/hr") },
      { id: "nav-contractors", group: "Go to", label: "Contractors", hint: "People", icon: "hr", href: "/contractors", run: () => go("/contractors") },
      { id: "nav-capital", group: "Go to", label: "Rounds & capital", hint: "Money raised, share capital, valuations, dividends", icon: "finance", href: `/capital/${activeSlug}`, run: () => go(`/capital/${activeSlug}`) },
      { id: "nav-templates", group: "Go to", label: "Templates", hint: "NDAs, agreements, resolutions, letters", icon: "studio", href: "/templates", run: () => go("/templates") },
      { id: "nav-studio", group: "Go to", label: "Documents", hint: "Your saved documents", icon: "studio", href: "/studio", run: () => go("/studio") },
      { id: "nav-org", group: "Go to", label: "Org chart", hint: "Directors, reporting lines, signatories", icon: "studio", href: "/org", run: () => go("/org") },
      { id: "nav-boardroom", group: "Go to", label: "Board meetings", hint: "Docs", icon: "studio", href: "/boardroom", run: () => go("/boardroom") },
      { id: "nav-letterhead", group: "Go to", label: "Letterhead", hint: "Docs", icon: "letterhead", href: "/letterhead", run: () => go("/letterhead") },
      { id: "nav-calendar", group: "Go to", label: "Deadlines", hint: "Comply", icon: "compliance", href: "/calendar", run: () => go("/calendar") },
      { id: "nav-filings", group: "Go to", label: "Filings", hint: "MCA and RBI packs", icon: "compliance", href: "/filings", run: () => go("/filings") },
      { id: "nav-compliance", group: "Go to", label: "Compliance checks", hint: "Companies Act, FEMA, DPDP", icon: "compliance", href: "/compliance", run: () => go("/compliance") },
      { id: "nav-audit", group: "Go to", label: "Audit log", hint: "Tamper-proof history", icon: "audit", href: "/audit", run: () => go("/audit") },
      { id: "nav-portal", group: "Go to", label: "Account & security", hint: "Profile, 2FA, sessions", icon: "auth", href: "/account", run: () => go("/account") },
      { id: "nav-team", group: "Go to", label: "Team & roles", hint: "Invite people, set what they can see", icon: "auth", href: "/settings/team", run: () => go("/settings/team") },
      { id: "tab-waterfall", group: "Go to", label: "Exit payouts (waterfall)", hint: "Who gets what at exit", icon: "waterfall", href: `/startups/${activeSlug}?tab=waterfall`, run: () => go(`/startups/${activeSlug}?tab=waterfall`) },
      { id: "tab-dataroom", group: "Go to", label: "Data room", hint: "Share with investors", icon: "dataroom", href: `/startups/${activeSlug}?tab=dataroom`, run: () => go(`/startups/${activeSlug}?tab=dataroom`) },
      {
        id: "toggle-theme",
        group: "Preferences",
        label: theme === "dark" ? "Light mode" : "Dark mode",
        hint: "Appearance toggle",
        icon: "theme",
        run: () => {
          toggle();
          onOpenChange(false);
        },
      },
    ];

    // Screens and actions registered by other feature groups (src/lib/nav-extra.ts).
    for (const p of EXTRA_NAV_PAGES) {
      if (!visibleTo(p.when, navCtx, activeSlug)) continue;
      list.push({ id: `extra-nav-${p.href}`, group: "Go to", label: p.section === "books" ? `Books: ${p.label}` : p.label, hint: p.hint ?? "", icon: "studio", href: resolveHref(p.href, activeSlug), run: () => go(resolveHref(p.href, activeSlug)) });
    }
    for (const c of EXTRA_COMMANDS) {
      if (!visibleTo(c.when, navCtx)) continue;
      list.push({
        id: `extra-cmd-${c.href}-${c.label}`,
        group: c.group ?? "Go to",
        label: c.label,
        hint: c.hint,
        icon: c.group === "Do it now" ? "studio" : "compliance",
        keywords: c.keywords?.join(" "),
        href: resolveHref(c.href, activeSlug), run: () => go(resolveHref(c.href, activeSlug)),
      });
    }

    for (const s of startups) {
      list.push({
        id: `firm-${s.slug}`,
        group: "Companies",
        label: s.name,
        hint: `${s.stage} · cap table`,
        icon: "firm",
        href: `/startups/${s.slug}`, run: () => go(`/startups/${s.slug}`),
      });
      list.push({
        id: `founder-${s.slug}`,
        group: "Founder views",
        label: `${s.name}: founder view`,
        hint: `${s.stage} · Founder dashboard`,
        icon: "founder",
        href: `/founder/${s.slug}`, run: () => go(`/founder/${s.slug}`),
      });
    }

    // Never offer a page this person can't open.
    return list.filter((i) => !i.href || mayOpen(i.href, navCtx, slugIn(i.href) ?? activeSlug));
  }, [startups, activeSlug, navCtx, router, onOpenChange, theme, toggle]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    const go = (href: string) => {
      onOpenChange(false);
      setQuery("");
      // No cap table yet: company pages would 404, so open setup.
      router.push(href.includes("__no-company__") ? "/onboarding" : href);
    };
    // "What is CCPS?" style questions: up to 3 glossary answers after the screens and actions.
    const terms: CommandItem[] =
      q.length >= 2
        ? searchGlossary(glossary, q.replace(/^(what('s| is| are)|meaning of|define)\s+/, "").replace(/\?$/, ""))
            .slice(0, 3)
            .map((t) => ({
              id: `term-${t.term}`,
              group: "Meaning",
              label: t.term,
              hint: t.short,
              icon: "audit" as const,
              href: `/help?q=${encodeURIComponent(t.term)}#${slugifyTerm(t.term)}`, run: () => go(`/help?q=${encodeURIComponent(t.term)}#${slugifyTerm(t.term)}`),
            }))
        : [];
    const matches = items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.hint.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q) ||
        (i.keywords?.toLowerCase().includes(q) ?? false),
    );
    const SEARCH_GROUP = { company: "Companies", person: "People", document: "Documents" } as const;
    const SEARCH_ICON = { company: "firm", person: "founder", document: "dataroom" } as const;
    const hits: CommandItem[] =
      found.q === query.trim()
        ? found.results
            .filter((h) => !matches.some((m) => m.id === `firm-${h.href.split("/").pop()}` && h.type === "company"))
            .map((h) => ({ id: `hit-${h.type}-${h.id}`, group: SEARCH_GROUP[h.type], label: h.label, hint: h.hint, icon: SEARCH_ICON[h.type], href: h.href, run: () => go(h.href) }))
        : [];
    return [...matches, ...hits, ...terms];
  }, [items, query, glossary, found, onOpenChange, router]);

  const clampedIndex = Math.min(selectedIndex, Math.max(0, filtered.length - 1));

  if (!open) return null;

  const renderIcon = (kind: CommandItem["icon"]) => {
    switch (kind) {
      case "firm":
        return <Building2 className="h-4 w-4 text-accent" />;
      case "founder":
        return <UserRound className="h-4 w-4 text-fg-secondary" />;
      case "round":
        return <Calculator className="h-4 w-4 text-accent" />;
      case "waterfall":
        return <Layers className="h-4 w-4 text-fg-secondary" />;
      case "drafts":
        return <FileText className="h-4 w-4 text-due dark:text-due" />;
      case "dataroom":
        return <FolderLock className="h-4 w-4 text-pos dark:text-pos" />;
      case "compliance":
        return <FileCheck2 className="h-4 w-4 text-accent" />;
      case "audit":
        return <ShieldCheck className="h-4 w-4 text-accent" />;
      case "auth":
        return <LockKeyhole className="h-4 w-4 text-fg-secondary" />;
      case "letterhead":
        return <Stamp className="h-4 w-4 text-accent" />;
      case "studio":
        return <FileSignature className="h-4 w-4 text-accent" />;
      case "hr":
        return <Users className="h-4 w-4 text-accent" />;
      case "finance":
        return <TrendingUp className="h-4 w-4 text-accent" />;
      case "theme":
        return theme === "dark" ? <Sun className="h-4 w-4 text-due" /> : <Moon className="h-4 w-4 text-fg-muted" />;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Spotlight command palette"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/30"
      onClick={() => onOpenChange(false)}
    >
      {/* Deliberately no open/close animation: a palette is opened hundreds of times a day. */}
      <div
        className="glass-solid w-full max-w-xl rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-line">
          <Search className="h-4 w-4 text-fg-muted shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && filtered[clampedIndex]) {
                e.preventDefault();
                filtered[clampedIndex]!.run();
              }
            }}
            placeholder="Search people, documents, or ask…"
            className="w-full bg-transparent text-sm text-fg placeholder:text-fg-muted outline-none focus:outline-none focus-visible:outline-none focus-visible:shadow-none"
          />
          <kbd className="rounded-md border border-line bg-surface-subtle px-1.5 py-px text-xs font-medium text-fg-muted">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              {/* Static image on purpose: the palette must stay instant */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/mascot/dhaagu3d/think.webp" alt="" width={72} height={72} />
              <p className="text-sm text-fg-muted">Nothing matches “{query}”. Try a company name or a screen.</p>
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={item.run}
                className={`w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-none cursor-pointer active:scale-100 ${
                  idx === clampedIndex
                    ? "bg-fg/[0.06] text-fg"
                    : "text-fg-secondary"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {renderIcon(item.icon)}
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium truncate">{item.label}</p>
                    <p className="text-xs text-fg-muted truncate">{item.hint}</p>
                  </div>
                </div>
                <span className="text-xs font-medium text-fg-muted shrink-0">{item.group}</span>
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-line flex items-center justify-between text-xs text-fg-muted">
          <span>↑↓ Navigate · ↵ Open</span>
          <span>Stakethread · ⌘K</span>
        </div>
      </div>
    </div>
  );
}
