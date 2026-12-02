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

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: "firm" | "founder" | "round" | "waterfall" | "drafts" | "dataroom" | "compliance" | "audit" | "auth" | "theme" | "letterhead" | "studio" | "hr" | "finance";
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
      { id: "os-automations", group: "Company OS", label: "Automations", hint: "New-hire onboarding, transfer pricing, month-end close, diligence fixes", icon: "studio", run: () => go("/automations") },
      { id: "os-letterhead", group: "Company OS", label: "Letterhead and watermark", hint: "Upload logo, watermark, CIN/GSTIN or DE File #/EIN", icon: "letterhead", run: () => go("/letterhead") },
      { id: "os-studio", group: "Company OS", label: "Document studio (22 templates)", hint: "India & US Offer Letters, PAS-3, DGCL §141(f), IRS 83(b), NDA, MoU", icon: "studio", run: () => go("/studio") },
      { id: "os-boardroom", group: "Company OS", label: "Boardroom and minute book", hint: "Board meetings, written consents and minutes", icon: "studio", run: () => go("/boardroom") },
      { id: "os-calendar", group: "Company OS", label: "Compliance calendar (India and US)", hint: "TDS, GST, EPF, ROC, POSH, IRS 83(b), Delaware Franchise Tax", icon: "compliance", run: () => go("/calendar") },
      { id: "os-filings", group: "Company OS", label: "Filing Queue (all clients)", hint: "PAS-3, MGT-14, FC-GPR, FC-TRS, SH-7, FLA packs", icon: "compliance", run: () => go("/filings") },
      { id: "os-import", group: "Company OS", label: "Import a cap table", hint: "Excel, CSV, Carta/Qapita export, register of members", icon: "compliance", run: () => go("/import") },
      { id: "os-hr", group: "Company OS", label: "HR and payroll", hint: "Team directory and India/US payroll", icon: "hr", run: () => go("/hr") },
      { id: "os-contractors", group: "Company OS", label: "Contractors and vendors", hint: "India 194J/194C & US W-9/1099-NEC + PIIA tracking", icon: "hr", run: () => go("/contractors") },
      { id: "os-invoices", group: "Company OS", label: "Invoices", hint: "GST and US invoices, payment tracking", icon: "finance", run: () => go("/invoices") },
      { id: "os-finance", group: "Company OS", label: "Finance ledger", hint: "Revenue, payouts, commissions and net profit", icon: "finance", run: () => go("/finance") },
      { id: "os-quick-mou", group: "Quick Actions", label: "Draft a partner commission MoU", hint: "Opens the document studio on the MoU template", icon: "studio", run: () => go("/studio?template=legal-mou") },
      { id: "os-quick-pas3", group: "Quick Actions", label: "Draft a PAS-3 allotment board resolution", hint: "Opens the document studio on your letterhead", icon: "studio", run: () => go("/studio?template=cs-board-allotment") },
      { id: "nav-dashboard", group: "Workspace", label: "Dashboard", hint: "All your companies at a glance", icon: "firm", run: () => go("/dashboard") },
      { id: "nav-portal", group: "Account", label: "Account and security", hint: "Profile, two-factor sign-in, password and sessions", icon: "auth", run: () => go("/portal") },
      { id: "nav-compliance", group: "Governance", label: "Compliance centre", hint: "Companies Act 2013, FEMA, DPDP 2023, SOC 2", icon: "compliance", run: () => go("/compliance") },
      { id: "nav-audit", group: "Governance", label: "Audit log", hint: "Tamper-evident history of every change", icon: "audit", run: () => go("/audit") },
      { id: "tab-round", group: "Active Startup Modules", label: "Open round modeller", hint: activeSlug, icon: "round", run: () => go(`/startups/${activeSlug}?tab=round`) },
      { id: "tab-waterfall", group: "Active Startup Modules", label: "Open exit waterfall", hint: activeSlug, icon: "waterfall", run: () => go(`/startups/${activeSlug}?tab=waterfall`) },
      { id: "tab-drafts", group: "Active Startup Modules", label: "Open secretarial drafts", hint: activeSlug, icon: "drafts", run: () => go(`/startups/${activeSlug}?tab=drafts`) },
      { id: "tab-dataroom", group: "Active Startup Modules", label: "Open data room", hint: activeSlug, icon: "dataroom", run: () => go(`/startups/${activeSlug}?tab=dataroom`) },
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
        group: "Client Entities",
        label: s.name,
        hint: `${s.stage} · Cap Table & Governance`,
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
        return <Building2 className="h-4 w-4 text-accent" />;
      case "founder":
        return <UserRound className="h-4 w-4 text-fg-secondary" />;
      case "round":
        return <Calculator className="h-4 w-4 text-accent" />;
      case "waterfall":
        return <Layers className="h-4 w-4 text-fg-secondary" />;
      case "drafts":
        return <FileText className="h-4 w-4 text-amber-700 dark:text-amber-400" />;
      case "dataroom":
        return <FolderLock className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />;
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
        return theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-fg-muted" />;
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
        className="w-full max-w-xl rounded-2xl bg-surface border border-line shadow-[0_24px_64px_-12px_rgba(0,0,0,0.3)] overflow-hidden"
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
            placeholder="Jump to client entity, Round Modeler, Compliance, Audit, or Portal…"
            className="w-full bg-transparent text-sm text-fg placeholder:text-fg-muted focus:outline-none"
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
              <img src="/mascot/orbit-think.webp" alt="" width={64} height={64} />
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
          <span>SutraLedger · ⌘K</span>
        </div>
      </div>
    </div>
  );
}
