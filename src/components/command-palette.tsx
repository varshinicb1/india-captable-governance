"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Calculator,
  FileCheck2,
  FileText,
  FolderLock,
  Layers,
  LockKeyhole,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  UserRound,
} from "lucide-react";
import { useTheme } from "./theme-provider";
import type { NavStartupItem } from "./top-nav";

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: "firm" | "founder" | "round" | "waterfall" | "drafts" | "dataroom" | "compliance" | "audit" | "auth" | "theme";
  run: () => void;
}

export function CommandPalette({
  startups,
  activeSlug,
  open,
  onOpenChange,
}: {
  startups: NavStartupItem[];
  activeSlug: string;
  open: boolean;
  onOpenChange: (next: boolean) => void;
}) {
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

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
      router.push(href);
    };

    const list: CommandItem[] = [
      { id: "nav-portal", group: "Account & Portal", label: "Account & Practice Management Portal (/portal)", hint: "Profile, MFA, password, 5 startups, drafts & data room", icon: "auth", run: () => go("/portal") },
      { id: "nav-auth", group: "Account & Portal", label: "Sign In / Google Sign-Up (/auth)", hint: "Continue with Google OAuth / Sandbox or 1-Click Demo Login", icon: "auth", run: () => go("/auth") },
      { id: "nav-firm", group: "Workspaces", label: "CA/CS Firm Multi-Client Dashboard", hint: "All 5 synthetic Indian startups", icon: "firm", run: () => go("/") },
      { id: "nav-compliance", group: "Governance & Security", label: "India Corporate & DPDP Compliance Center", hint: "Companies Act 2013, FEMA, DPDP 2023, SOC 2", icon: "compliance", run: () => go("/compliance") },
      { id: "nav-audit", group: "Governance & Security", label: "Tamper-Evident SHA-256 Audit Ledger", hint: "Verify hash chain integrity", icon: "audit", run: () => go("/audit") },
      { id: "tab-round", group: "Active Startup Modules", label: "Open Round Modeler (Pre vs. Post ESOP Shuffle)", hint: activeSlug, icon: "round", run: () => go(`/startups/${activeSlug}?tab=round`) },
      { id: "tab-waterfall", group: "Active Startup Modules", label: "Open Exit Waterfall Simulator", hint: activeSlug, icon: "waterfall", run: () => go(`/startups/${activeSlug}?tab=waterfall`) },
      { id: "tab-drafts", group: "Active Startup Modules", label: "Open Secretarial Drafts (PAS-3 / MGT-14 / SH-7)", hint: activeSlug, icon: "drafts", run: () => go(`/startups/${activeSlug}?tab=drafts`) },
      { id: "tab-dataroom", group: "Active Startup Modules", label: "Open Watermarked Data Room Simulator", hint: activeSlug, icon: "dataroom", run: () => go(`/startups/${activeSlug}?tab=dataroom`) },
      {
        id: "toggle-theme",
        group: "Preferences",
        label: theme === "dark" ? "Switch to Light Appearance" : "Switch to Dark Appearance",
        hint: "Appearance toggle",
        icon: "theme",
        run: () => {
          toggle();
          onOpenChange(false);
        },
      },
    ];

    for (const s of startups) {
      list.push({
        id: `firm-${s.slug}`,
        group: "Client Workspaces (CA/CS)",
        label: s.name,
        hint: `${s.stage} · Governance workspace`,
        icon: "firm",
        run: () => go(`/startups/${s.slug}`),
      });
      list.push({
        id: `founder-${s.slug}`,
        group: "Founder Views",
        label: `${s.name} — Founder View`,
        hint: `${s.stage} · Founder dashboard`,
        icon: "founder",
        run: () => go(`/founder/${s.slug}`),
      });
    }

    return list;
  }, [startups, activeSlug, router, onOpenChange, theme, toggle]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.hint.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q),
    );
  }, [items, query]);

  const clampedIndex = Math.min(selectedIndex, Math.max(0, filtered.length - 1));

  if (!open) return null;

  const renderIcon = (kind: CommandItem["icon"]) => {
    switch (kind) {
      case "firm":
        return <Building2 className="h-4 w-4 text-sky-500" />;
      case "founder":
        return <UserRound className="h-4 w-4 text-indigo-500" />;
      case "round":
        return <Calculator className="h-4 w-4 text-sky-500" />;
      case "waterfall":
        return <Layers className="h-4 w-4 text-violet-500" />;
      case "drafts":
        return <FileText className="h-4 w-4 text-amber-500" />;
      case "dataroom":
        return <FolderLock className="h-4 w-4 text-emerald-500" />;
      case "compliance":
        return <FileCheck2 className="h-4 w-4 text-emerald-500" />;
      case "audit":
        return <ShieldCheck className="h-4 w-4 text-sky-500" />;
      case "auth":
        return <LockKeyhole className="h-4 w-4 text-violet-500" />;
      case "theme":
        return theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-zinc-500" />;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Spotlight command palette"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/45 backdrop-blur-xs"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="w-full max-w-xl rounded-3xl bg-white/95 dark:bg-zinc-950/95 border border-zinc-200/90 dark:border-zinc-800 shadow-2xl overflow-hidden backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-zinc-200/80 dark:border-zinc-800/80">
          <Search className="h-4 w-4 text-zinc-400 shrink-0" />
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
            placeholder="Jump to startup, Round Modeler, Compliance, Audit Ledger, or toggle theme…"
            className="w-full bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
          />
          <kbd className="rounded-md border border-zinc-200 dark:border-zinc-700 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-zinc-500">No matching commands or startup clients.</p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={item.run}
                className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition cursor-pointer ${
                  idx === clampedIndex
                    ? "bg-[#0071e3]/10 dark:bg-[#2997ff]/15 text-zinc-950 dark:text-white"
                    : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100/70 dark:hover:bg-zinc-900"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {renderIcon(item.icon)}
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{item.label}</p>
                    <p className="text-[11px] text-zinc-500 truncate">{item.hint}</p>
                  </div>
                </div>
                <span className="text-[10px] font-medium text-zinc-400 shrink-0">{item.group}</span>
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-zinc-200/70 dark:border-zinc-800/70 flex items-center justify-between text-[11px] text-zinc-400">
          <span>↑↓ Navigate · ↵ Select</span>
          <span>SutraLedger Spotlight · ⌘K</span>
        </div>
      </div>
    </div>
  );
}
