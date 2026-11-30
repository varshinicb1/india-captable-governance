"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { toast } from "sonner";
import {
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  Compass,
  CreditCard,
  FileCheck2,
  FileSignature,
  Landmark,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  ReceiptText,
  Search,
  ShieldCheck,
  Sparkles,
  Stamp,
  Sun,
  TrendingUp,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useTheme } from "./theme-provider";
import { cn } from "./ui/primitives";
import { CommandPalette } from "./command-palette";
import { notifyAuthChanged } from "./auth-security-console";

export interface NavStartupItem {
  slug: string;
  name: string;
  stage: string;
}

interface NavUser {
  name: string;
  email: string;
  role: string;
  avatarUrl?: string | null;
}

/** Crisp, never-truncating sidebar entity name (e.g. "Dhanu Climate Solutions Pvt Ltd" -> "Dhanu Climate"). */
function shortEntityName(name: string): string {
  return name
    .replace(/\s+Pvt\s+Ltd$/i, "")
    .replace(/\s+(Solutions|Technologies|Analytics|Systems)$/i, "")
    .trim();
}

export function TopNav({ startups, children }: { startups: NavStartupItem[]; children?: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navUser, setNavUser] = useState<NavUser | null>(null);

  useEffect(() => {
    let active = true;
    const loadUser = () => {
      fetch("/api/auth/me", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ authenticated: boolean; user: NavUser | null }>) : null))
        .then((j) => {
          if (active) setNavUser(j?.authenticated ? j.user : null);
        })
        .catch(() => {});
    };
    loadUser();
    window.addEventListener("sutraledger-auth-changed", loadUser);
    return () => {
      active = false;
      window.removeEventListener("sutraledger-auth-changed", loadUser);
    };
  }, [pathname]);

  const isPublicShell =
    pathname === "/" ||
    pathname === "/auth" ||
    pathname.startsWith("/share");
  if (isPublicShell) {
    return <main className="min-h-screen">{children}</main>;
  }

  const isFounderView = pathname.startsWith("/founder");
  const activeStartup =
    startups.find((s) => pathname.includes(`/startups/${s.slug}`) || pathname.includes(`/founder/${s.slug}`)) ??
    startups[0];
  const activeSlug = activeStartup?.slug ?? "kaveri-agritech";

  const quickSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setNavUser(null);
    notifyAuthChanged();
    toast.success("Signed out cleanly.");
    router.push("/");
    router.refresh();
  };

  const breadcrumb = (() => {
    if (pathname === "/dashboard" || pathname === "/") return { section: "Workspace", page: "Overview" };
    if (pathname === "/automations") return { section: "Company OS", page: "Autonomous Engine" };
    if (pathname === "/portal") return { section: "Account", page: "Management Portal" };
    if (pathname === "/pricing") return { section: "Billing", page: "Plans & Pricing" };
    if (pathname === "/compliance") return { section: "Governance", page: "Compliance Center" };
    if (pathname === "/audit") return { section: "Governance", page: "SHA-256 Audit Ledger" };
    if (pathname === "/letterhead") return { section: "Company OS", page: "Letterhead Studio" };
    if (pathname === "/studio") return { section: "Company OS", page: "HR · CS · Legal Studio" };
    if (pathname === "/boardroom") return { section: "Company OS", page: "Boardroom & Minute Book" };
    if (pathname === "/calendar") return { section: "Company OS", page: "Statutory Calendar" };
    if (pathname === "/hr") return { section: "Company OS", page: "HR & Payroll Portal" };
    if (pathname === "/contractors") return { section: "Company OS", page: "Contractors & Vendors" };
    if (pathname === "/invoices") return { section: "Company OS", page: "Invoicing & AR" };
    if (pathname === "/finance") return { section: "Company OS", page: "Finance & Commissions" };
    if (pathname === "/auth") return { section: "Account", page: "Sign In" };
    if (pathname.startsWith("/founder/") && activeStartup) {
      return { section: "Founder View", page: shortEntityName(activeStartup.name) };
    }
    if (pathname.startsWith("/startups/") && activeStartup) {
      return { section: "Client Entity", page: shortEntityName(activeStartup.name) };
    }
    return { section: "SutraLedger", page: "Workspace" };
  })();

  const renderSidebarNavLink = (href: string, label: string, Icon: typeof Building2, active: boolean) => (
    <Link
      href={href}
      onClick={() => setMobileOpen(false)}
      className={cn(
        "relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors",
        active
          ? "text-[#111113] dark:text-[#fafafa]"
          : "text-[#52525b] dark:text-[#a1a1aa] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] hover:text-[#111113] dark:hover:text-[#fafafa]",
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active-pill"
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
          className="absolute inset-0 rounded-xl bg-black/[0.055] dark:bg-white/[0.08]"
        />
      )}
      <Icon
        className={cn(
          "relative z-10 h-4 w-4 shrink-0",
          active ? "text-[#111113] dark:text-white" : "text-[#71717a]",
        )}
      />
      <span className="relative z-10">{label}</span>
    </Link>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-14 px-5 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
        <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 group focus:outline-none">
          <div className="h-7 w-7 rounded-lg overflow-hidden shadow-2xs transition-transform group-hover:scale-[1.03]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo.svg" alt="SutraLedger" className="h-7 w-7 object-cover" />
          </div>
          <span className="text-[15px] font-semibold tracking-[-0.025em] text-[#111113] dark:text-[#fafafa]">
            SutraLedger
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-lg p-1 text-[#71717a] hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.11em] text-[#a1a1aa] dark:text-[#52525b] mb-2">
            Workspace
          </p>
          {renderSidebarNavLink("/dashboard", "Overview", Building2, pathname === "/dashboard")}
          {renderSidebarNavLink("/automations", "Automations", Sparkles, pathname === "/automations")}
          {renderSidebarNavLink(`/founder/${activeSlug}`, "Founder View", UserRound, pathname.startsWith("/founder/"))}
        </div>

        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.11em] text-[#a1a1aa] dark:text-[#52525b] mb-2">
            Client Entities ({startups.length})
          </p>
          {startups.map((st) => {
            const href = isFounderView ? `/founder/${st.slug}` : `/startups/${st.slug}`;
            const isCurrent = pathname.includes(`/${st.slug}`);
            return (
              <Link
                key={st.slug}
                href={href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "relative flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[12.5px] transition-colors",
                  isCurrent
                    ? "text-[#111113] dark:text-[#fafafa] font-semibold"
                    : "text-[#52525b] dark:text-[#a1a1aa] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] hover:text-[#111113] dark:hover:text-[#fafafa]",
                )}
              >
                {isCurrent && (
                  <motion.span
                    layoutId="sidebar-entity-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-white dark:bg-[#18181b] shadow-2xs border border-black/[0.06] dark:border-white/[0.08]"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full shrink-0",
                      isCurrent ? "bg-[#059669] dark:bg-[#10b981]" : "bg-black/20 dark:bg-white/20",
                    )}
                  />
                  <span className="leading-snug">{shortEntityName(st.name)}</span>
                </span>
                <span className="relative z-10 text-[10px] text-[#71717a] shrink-0 font-num">
                  {st.stage.replace("Seed → ", "")}
                </span>
              </Link>
            );
          })}
        </div>

        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.11em] text-[#a1a1aa] dark:text-[#52525b] mb-2">
            Company OS (IN · US)
          </p>
          {renderSidebarNavLink("/letterhead", "Letterhead Studio", Stamp, pathname === "/letterhead")}
          {renderSidebarNavLink("/studio", "HR · CS · Legal", FileSignature, pathname === "/studio")}
          {renderSidebarNavLink("/boardroom", "Boardroom", Landmark, pathname === "/boardroom")}
          {renderSidebarNavLink("/calendar", "Statutory Calendar", CalendarClock, pathname === "/calendar")}
          {renderSidebarNavLink("/hr", "HR & Payroll", Users, pathname === "/hr")}
          {renderSidebarNavLink("/contractors", "Contractors", BriefcaseBusiness, pathname === "/contractors")}
          {renderSidebarNavLink("/invoices", "Invoicing & AR", ReceiptText, pathname === "/invoices")}
          {renderSidebarNavLink("/finance", "Finance & Profit", TrendingUp, pathname === "/finance")}
        </div>

        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.11em] text-[#a1a1aa] dark:text-[#52525b] mb-2">
            Account &amp; Governance
          </p>
          {renderSidebarNavLink("/portal", "My Portal", LayoutDashboard, pathname === "/portal")}
          {renderSidebarNavLink("/pricing", "Plans & Billing", CreditCard, pathname === "/pricing")}
          {renderSidebarNavLink("/compliance", "Compliance", FileCheck2, pathname === "/compliance")}
          {renderSidebarNavLink("/audit", "Audit Ledger", ShieldCheck, pathname === "/audit")}
        </div>
      </div>

      {/* Sleek Apple/Mercury Sidebar Footer — no broken Syncing dot */}
      <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.07] space-y-2 shrink-0">
        {navUser ? (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#18181b] border border-black/[0.06] dark:border-white/[0.08] p-2.5">
            <Link href="/portal" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 min-w-0 flex-1">
              {navUser.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={navUser.avatarUrl} alt={navUser.name} className="h-7 w-7 rounded-lg object-cover shrink-0" />
              ) : (
                <span className="h-7 w-7 rounded-lg bg-[#111113] dark:bg-white text-white dark:text-[#09090b] flex items-center justify-center text-[11px] font-semibold shrink-0">
                  {navUser.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 leading-tight">
                <p className="text-xs font-semibold text-[#111113] dark:text-[#fafafa] truncate">{navUser.name}</p>
                <p className="text-[10px] text-[#71717a] uppercase tracking-wide">{navUser.role}</p>
              </div>
            </Link>
            <button
              type="button"
              onClick={quickSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-lg p-1.5 text-[#71717a] hover:text-rose-600 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <Link
            href="/auth"
            onClick={() => setMobileOpen(false)}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#111113] text-white hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 px-3 py-2 text-xs font-medium shadow-2xs transition"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </Link>
        )}

        <div className="flex items-center justify-between px-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              window.dispatchEvent(new Event("orbit:open-tour"));
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-[#52525b] dark:text-[#a1a1aa] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5 text-[#059669] dark:text-[#10b981]" />
            <span>Tour</span>
          </button>
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-[#52525b] dark:text-[#a1a1aa] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition cursor-pointer"
          >
            {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{theme === "dark" ? "Light" : "Dark"}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-[248px] lg:fixed lg:inset-y-0 lg:left-0 sidebar-surface z-30">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/45 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[264px] max-w-[82vw] h-full sidebar-surface shadow-2xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 lg:pl-[248px]">
        <header className="no-print glass-topbar sticky top-0 z-20 h-14 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-lg p-1.5 text-[#52525b] dark:text-[#a1a1aa] hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="text-[#71717a] hidden sm:inline">{breadcrumb.section}</span>
              <span className="text-[#d4d4d8] dark:text-[#3f3f46] hidden sm:inline">/</span>
              <span className="font-semibold text-[#111113] dark:text-[#fafafa] truncate">{breadcrumb.page}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open Spotlight command palette"
              className="inline-flex items-center gap-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-white/90 dark:bg-[#141418] px-3 py-1.5 text-xs text-[#71717a] hover:border-black/20 dark:hover:border-white/20 hover:text-[#111113] dark:hover:text-[#fafafa] transition cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search clients, tools…</span>
              <kbd className="rounded-md bg-[#f4f4f5] dark:bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-mono text-[#52525b] dark:text-[#d4d4d8]">
                ⌘K
              </kbd>
            </button>

            {/* Spring-Animated CA/CS | Founder Switcher */}
            <nav
              aria-label="Workspace mode"
              className="inline-flex items-center rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-0.5 border border-black/[0.05] dark:border-white/[0.07]"
            >
              <Link
                href={pathname.startsWith("/founder/") ? `/startups/${activeSlug}` : "/"}
                className={cn(
                  "relative rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                  !isFounderView ? "text-[#111113] dark:text-[#fafafa]" : "text-[#71717a]",
                )}
              >
                {!isFounderView && (
                  <motion.span
                    layoutId="mode-switch-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#222226] shadow-2xs"
                  />
                )}
                <span className="relative z-10">CA/CS</span>
              </Link>
              <Link
                href={`/founder/${activeSlug}`}
                className={cn(
                  "relative rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                  isFounderView ? "text-[#111113] dark:text-[#fafafa]" : "text-[#71717a]",
                )}
              >
                {isFounderView && (
                  <motion.span
                    layoutId="mode-switch-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#222226] shadow-2xs"
                  />
                )}
                <span className="relative z-10">Founder</span>
              </Link>
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="no-print border-t border-black/[0.06] dark:border-white/[0.07] mt-16 py-6 px-4 sm:px-8 text-[11px] text-[#71717a]">
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-2">
            <p>
              <span className="font-medium text-[#52525b] dark:text-[#a1a1aa]">SutraLedger · ML Dynamic Solutions Private Limited</span> · © {new Date().getFullYear()} ·{" "}
              <Link href="/terms" className="hover:underline">Terms</Link> ·{" "}
              <Link href="/privacy-policy" className="hover:underline">Privacy</Link> ·{" "}
              <Link href="/refund-policy" className="hover:underline">Refunds</Link> ·{" "}
              <Link href="/contact" className="hover:underline">Contact</Link>
            </p>
            <p>Secretarial drafts &amp; MCA checklists (PAS-3, MGT-14, SH-7, SH-4) require qualified CA/CS/legal human review — not legal advice or completed filings.</p>
          </div>
        </footer>
      </div>

      <CommandPalette startups={startups} activeSlug={activeSlug} open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
