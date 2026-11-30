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
      { id: "os-automations", group: "Company OS", label: "Autonomous Company OS & Autopilot Workflows", hint: "New-Hire Autopilot, US-IN Transfer Pricing, Month-End Close, Diligence Auto-Fix", icon: "studio", run: () => go("/automations") },
      { id: "os-letterhead", group: "Company OS", label: "Official Corporate Letterhead & Watermark Studio", hint: "Upload logo, watermark, CIN/GSTIN or DE File #/EIN", icon: "letterhead", run: () => go("/letterhead") },
      { id: "os-studio", group: "Company OS", label: "HR, CS & Legal Document Studio (22 Templates)", hint: "India & US Offer Letters, PAS-3, DGCL §141(f), IRS 83(b), NDA, MoU", icon: "studio", run: () => go("/studio") },
      { id: "os-boardroom", group: "Company OS", label: "Boardroom, Resolutions & Minute Book", hint: "Convene Board Meetings, Written Consents & sign minutes", icon: "studio", run: () => go("/boardroom") },
      { id: "os-calendar", group: "Company OS", label: "India & US Statutory Compliance Calendar", hint: "TDS, GST, EPF, ROC, POSH, IRS 83(b), Delaware Franchise Tax", icon: "compliance", run: () => go("/calendar") },
      { id: "os-hr", group: "Company OS", label: "Role-Based HR & Payroll Portal", hint: "RBAC directory, India/US payroll & 1-click Payroll → Finance", icon: "hr", run: () => go("/hr") },
      { id: "os-contractors", group: "Company OS", label: "Contractors, Vendors & IP Compliance", hint: "India 194J/194C & US W-9/1099-NEC + PIIA tracking", icon: "hr", run: () => go("/contractors") },
      { id: "os-invoices", group: "Company OS", label: "India GST & US Client Invoicing (AR)", hint: "Watermarked invoices with 1-click Mark Paid → Finance", icon: "finance", run: () => go("/invoices") },
      { id: "os-finance", group: "Company OS", label: "Pay-In, Pay-Out, Commissions & Profit Ledger", hint: "Revenue, payroll payouts, partner commissions & Net Profit", icon: "finance", run: () => go("/finance") },
      { id: "os-quick-mou", group: "Quick Actions", label: "Draft Partner Commission MoU on Letterhead", hint: "Opens Legal Agreements Agent pre-selected to MoU", icon: "studio", run: () => go("/studio?template=legal-mou") },
      { id: "os-quick-pas3", group: "Quick Actions", label: "Draft PAS-3 Share Allotment Board Resolution", hint: "Opens Company Secretary Agent on official letterhead", icon: "studio", run: () => go("/studio?template=cs-board-allotment") },
      { id: "nav-portal", group: "Account & Portal", label: "Account & Practice Management Portal", hint: "Profile, MFA, password, 5 startups, drafts & data room", icon: "auth", run: () => go("/portal") },
      { id: "nav-auth", group: "Account & Portal", label: "Sign In / Google Sign-Up", hint: "Continue with Google OAuth / Sandbox or 1-Click Demo Login", icon: "auth", run: () => go("/auth") },
      { id: "nav-firm", group: "Workspaces", label: "CA/CS Practice Overview", hint: "All 5 synthetic Indian startups", icon: "firm", run: () => go("/") },
      { id: "nav-compliance", group: "Governance", label: "India Corporate & DPDP Compliance Center", hint: "Companies Act 2013, FEMA, DPDP 2023, SOC 2", icon: "compliance", run: () => go("/compliance") },
      { id: "nav-audit", group: "Governance", label: "Tamper-Evident SHA-256 Audit Ledger", hint: "Verify hash chain integrity", icon: "audit", run: () => go("/audit") },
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
        return <Building2 className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />;
      case "founder":
        return <UserRound className="h-4 w-4 text-slate-600 dark:text-slate-300" />;
      case "round":
        return <Calculator className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />;
      case "waterfall":
        return <Layers className="h-4 w-4 text-slate-600 dark:text-slate-300" />;
      case "drafts":
        return <FileText className="h-4 w-4 text-amber-700 dark:text-amber-400" />;
      case "dataroom":
        return <FolderLock className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />;
      case "compliance":
        return <FileCheck2 className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />;
      case "audit":
        return <ShieldCheck className="h-4 w-4 text-[#0f766e] dark:text-[#14b8a6]" />;
      case "auth":
        return <LockKeyhole className="h-4 w-4 text-slate-600 dark:text-slate-300" />;
      case "letterhead":
        return <Stamp className="h-4 w-4 text-[#047857] dark:text-[#10b981]" />;
      case "studio":
        return <FileSignature className="h-4 w-4 text-[#047857] dark:text-[#10b981]" />;
      case "hr":
        return <Users className="h-4 w-4 text-[#047857] dark:text-[#10b981]" />;
      case "finance":
        return <TrendingUp className="h-4 w-4 text-[#047857] dark:text-[#10b981]" />;
      case "theme":
        return theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-500" />;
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
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#12161c] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-black/[0.07] dark:border-white/[0.08]">
          <Search className="h-4 w-4 text-[#8c8a84] shrink-0" />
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
            className="w-full bg-transparent text-sm text-[#141413] dark:text-[#f5f4f0] placeholder:text-[#8c8a84] focus:outline-none"
          />
          <kbd className="rounded-md border border-black/10 dark:border-white/10 px-1.5 py-0.5 text-[10px] font-mono text-[#787670]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#787670]">No matching commands or client entities.</p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={item.run}
                className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition cursor-pointer ${
                  idx === clampedIndex
                    ? "bg-[#0f766e]/10 dark:bg-[#14b8a6]/15 text-[#141413] dark:text-white"
                    : "text-[#52514c] dark:text-[#a8b0ba] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {renderIcon(item.icon)}
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{item.label}</p>
                    <p className="text-[11px] text-[#787670] dark:text-[#8c96a2] truncate">{item.hint}</p>
                  </div>
                </div>
                <span className="text-[10px] font-medium text-[#8c8a84] shrink-0">{item.group}</span>
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between text-[11px] text-[#8c8a84]">
          <span>↑↓ Navigate · ↵ Open</span>
          <span>SutraLedger · ⌘K</span>
        </div>
      </div>
    </div>
  );
}
