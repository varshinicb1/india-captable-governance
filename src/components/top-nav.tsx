"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { toast } from "sonner";
import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  Compass,
  CreditCard,
  FileCheck2,
  FileSignature,
  Landmark,
  Layers,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Stamp,
  Sun,
  TrendingUp,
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

const PUBLIC_INFO_ROUTES = new Set([
  "/pricing",
  "/terms",
  "/privacy-policy",
  "/refund-policy",
  "/contact",
]);

export function TopNav({
  startups,
  initialAuthenticated = false,
  children,
}: {
  startups: NavStartupItem[];
  initialAuthenticated?: boolean;
  children?: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navUser, setNavUser] = useState<NavUser | null>(null);
  const [isAuthed, setIsAuthed] = useState<boolean>(initialAuthenticated);

  useEffect(() => {
    let active = true;
    const loadUser = () => {
      fetch("/api/auth/me", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ authenticated: boolean; user: NavUser | null }>) : null))
        .then((j) => {
          if (!active || !j) return;
          setIsAuthed(Boolean(j.authenticated));
          setNavUser(j.authenticated ? j.user : null);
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

  // Pure standalone pages (/ has its own full header/footer, /auth is centered sign-in, /share is investor data room)
  if (pathname === "/" || pathname === "/auth" || pathname.startsWith("/share")) {
    return <main className="min-h-screen">{children}</main>;
  }

  // Public visitors viewing Pricing / Legal / Contact get clean public SaaS chrome instead of an internal sidebar
  if (!isAuthed && PUBLIC_INFO_ROUTES.has(pathname)) {
    return (
      <div className="min-h-screen bg-[#fafafa] text-[#09090b] flex flex-col">
        <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-zinc-200/80">
          <div className="mx-auto max-w-6xl px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="h-7 w-7 rounded-lg overflow-hidden border border-black/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/logo.svg" alt="SutraLedger" className="h-7 w-7 object-cover" />
              </div>
              <span className="text-[15px] font-semibold tracking-[-0.025em] text-[#09090b]">SutraLedger</span>
            </Link>
            <div className="flex items-center gap-2">
              <Link
                href="/"
                className="rounded-lg px-3 py-2 text-[13px] font-medium text-zinc-600 hover:text-[#09090b] hover:bg-zinc-100 transition"
              >
                Overview
              </Link>
              <Link
                href="/pricing"
                className="rounded-lg px-3 py-2 text-[13px] font-medium text-zinc-600 hover:text-[#09090b] hover:bg-zinc-100 transition"
              >
                Pricing
              </Link>
              <Link
                href="/auth"
                className="rounded-lg px-3.5 py-2 text-[13px] font-medium text-zinc-700 hover:text-[#09090b] hover:bg-zinc-100 transition"
              >
                Sign in
              </Link>
              <Link
                href="/auth?mode=register"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#09090b] hover:bg-zinc-800 text-white px-4 py-2 text-[13px] font-medium transition"
              >
                <span>Create workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="bg-white border-t border-zinc-200 py-8 px-4 sm:px-8 text-xs text-zinc-500 mt-12">
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-3">
            <p>
              <strong className="text-[#09090b] font-semibold">SutraLedger OS</strong> · ML Dynamic Solutions Private Limited · © {new Date().getFullYear()}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/" className="hover:text-[#09090b]">Home</Link>
              <Link href="/pricing" className="hover:text-[#09090b]">Pricing</Link>
              <Link href="/terms" className="hover:text-[#09090b]">Terms</Link>
              <Link href="/privacy-policy" className="hover:text-[#09090b]">Privacy</Link>
              <Link href="/refund-policy" className="hover:text-[#09090b]">Refunds</Link>
              <Link href="/contact" className="hover:text-[#09090b]">Contact</Link>
            </div>
          </div>
        </footer>
      </div>
    );
  }

  const activeStartup =
    startups.find((s) => pathname.includes(`/startups/${s.slug}`) || pathname.includes(`/founder/${s.slug}`)) ??
    startups[0];
  const activeSlug = activeStartup?.slug ?? "dhanu-climate";

  const quickSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setNavUser(null);
    setIsAuthed(false);
    notifyAuthChanged();
    toast.success("Signed out.");
    router.push("/");
    router.refresh();
  };

  const breadcrumb = (() => {
    if (pathname === "/dashboard") return { section: "Workspace", page: "Executive Overview" };
    if (pathname === "/automations") return { section: "Workspace", page: "Autonomous Workflows" };
    if (pathname === "/studio") return { section: "Corporate & Legal", page: "Documents & Vault" };
    if (pathname === "/letterhead") return { section: "Corporate & Legal", page: "Letterhead & Brand" };
    if (pathname === "/boardroom") return { section: "Corporate & Legal", page: "Boardroom & Minutes" };
    if (pathname === "/calendar") return { section: "Corporate & Legal", page: "Statutory Calendar" };
    if (pathname.startsWith("/startups/") || pathname.startsWith("/founder/")) {
      return { section: "Corporate & Legal", page: "Equity & Cap Table" };
    }
    if (pathname === "/hr") return { section: "People & Treasury", page: "HR & Payroll" };
    if (pathname === "/contractors") return { section: "People & Treasury", page: "Contractors & PIIA" };
    if (pathname === "/invoices") return { section: "People & Treasury", page: "Invoicing & AR" };
    if (pathname === "/finance") return { section: "People & Treasury", page: "Treasury & Profit" };
    if (pathname === "/compliance") return { section: "Governance", page: "Compliance Center" };
    if (pathname === "/audit") return { section: "Governance", page: "SHA-256 Audit Ledger" };
    if (pathname === "/pricing") return { section: "Billing", page: "Plans & Billing" };
    if (pathname === "/portal") return { section: "Account", page: "Settings & 2FA" };
    return { section: "SutraLedger", page: "Workspace" };
  })();

  const renderSidebarNavLink = (href: string, label: string, Icon: typeof Building2, active: boolean) => (
    <Link
      href={href}
      onClick={() => setMobileOpen(false)}
      className={cn(
        "relative flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
        active
          ? "text-[#09090b] dark:text-[#fafafa]"
          : "text-[#52525b] dark:text-[#a1a1aa] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] hover:text-[#09090b] dark:hover:text-[#fafafa]",
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active-pill"
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
          className="absolute inset-0 rounded-lg bg-black/[0.06] dark:bg-white/[0.09]"
        />
      )}
      <Icon
        className={cn(
          "relative z-10 h-4 w-4 shrink-0",
          active ? "text-[#09090b] dark:text-white" : "text-[#71717a]",
        )}
      />
      <span className="relative z-10 truncate">{label}</span>
    </Link>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-14 px-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
        <Link
          href="/dashboard"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 group focus:outline-none"
        >
          <div className="h-7 w-7 rounded-lg overflow-hidden border border-black/10 dark:border-white/10 transition-transform group-hover:scale-[1.02]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo.svg" alt="SutraLedger" className="h-7 w-7 object-cover" />
          </div>
          <span className="text-[15px] font-semibold tracking-[-0.025em] text-[#09090b] dark:text-[#fafafa]">
            SutraLedger
          </span>
          <span className="rounded bg-zinc-100 dark:bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-zinc-600 dark:text-zinc-300">
            OS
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

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div className="space-y-0.5">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.11em] text-[#a1a1aa] dark:text-[#52525b] mb-1.5">
            Workspace
          </p>
          {renderSidebarNavLink("/dashboard", "Overview", Building2, pathname === "/dashboard")}
          {renderSidebarNavLink("/automations", "Autopilot Workflows", Sparkles, pathname === "/automations")}
        </div>

        <div className="space-y-0.5">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.11em] text-[#a1a1aa] dark:text-[#52525b] mb-1.5">
            Corporate &amp; Legal
          </p>
          {renderSidebarNavLink("/studio", "Documents & Vault", FileSignature, pathname === "/studio")}
          {renderSidebarNavLink("/letterhead", "Letterhead & Brand", Stamp, pathname === "/letterhead")}
          {renderSidebarNavLink("/boardroom", "Boardroom & Minutes", Landmark, pathname === "/boardroom")}
          {renderSidebarNavLink("/calendar", "Statutory Calendar", CalendarClock, pathname === "/calendar")}
          {renderSidebarNavLink(
            `/startups/${activeSlug}`,
            "Equity & Cap Table",
            Layers,
            pathname.startsWith("/startups/") || pathname.startsWith("/founder/"),
          )}
        </div>

        <div className="space-y-0.5">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.11em] text-[#a1a1aa] dark:text-[#52525b] mb-1.5">
            People &amp; Treasury
          </p>
          {renderSidebarNavLink("/hr", "HR & Payroll", Users, pathname === "/hr")}
          {renderSidebarNavLink("/contractors", "Contractors", BriefcaseBusiness, pathname === "/contractors")}
          {renderSidebarNavLink("/invoices", "Invoicing & AR", ReceiptText, pathname === "/invoices")}
          {renderSidebarNavLink("/finance", "Treasury & Profit", TrendingUp, pathname === "/finance")}
        </div>

        <div className="space-y-0.5">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.11em] text-[#a1a1aa] dark:text-[#52525b] mb-1.5">
            Governance &amp; Account
          </p>
          {renderSidebarNavLink("/compliance", "Compliance Center", FileCheck2, pathname === "/compliance")}
          {renderSidebarNavLink("/audit", "Audit Ledger", ShieldCheck, pathname === "/audit")}
          {renderSidebarNavLink("/pricing", "Plans & Billing", CreditCard, pathname === "/pricing")}
          {renderSidebarNavLink("/portal", "Settings & 2FA", Settings, pathname === "/portal")}
        </div>
      </div>

      {/* Workspace User & Preferences Footer */}
      <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.07] space-y-2 shrink-0">
        {navUser ? (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#18181b] border border-black/[0.06] dark:border-white/[0.08] p-2">
            <Link href="/portal" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 min-w-0 flex-1">
              {navUser.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={navUser.avatarUrl} alt={navUser.name} className="h-7 w-7 rounded-lg object-cover shrink-0" />
              ) : (
                <span className="h-7 w-7 rounded-lg bg-[#09090b] dark:bg-white text-white dark:text-[#09090b] flex items-center justify-center text-[11px] font-semibold shrink-0">
                  {navUser.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 leading-tight">
                <p className="text-xs font-semibold text-[#09090b] dark:text-[#fafafa] truncate">{navUser.name}</p>
                <p className="text-[10px] text-[#71717a] truncate">{navUser.email}</p>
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
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#09090b] text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 px-3 py-2 text-xs font-medium transition"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign in</span>
          </Link>
        )}

        <div className="flex items-center justify-between px-1 pt-0.5">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              window.dispatchEvent(new Event("orbit:open-tour"));
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-[#52525b] dark:text-[#a1a1aa] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>App Tour</span>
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
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-[244px] lg:fixed lg:inset-y-0 lg:left-0 sidebar-surface z-30">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/45 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[260px] max-w-[82vw] h-full sidebar-surface shadow-2xl z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 lg:pl-[244px]">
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
              <span className="font-semibold text-[#09090b] dark:text-[#fafafa] truncate">{breadcrumb.page}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open Spotlight command palette"
              className="inline-flex items-center gap-2.5 rounded-lg border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#141418] px-3 py-1.5 text-xs text-[#71717a] hover:border-black/20 dark:hover:border-white/20 hover:text-[#09090b] dark:hover:text-[#fafafa] transition cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Jump or run command…</span>
              <kbd className="rounded bg-[#f4f4f5] dark:bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-mono text-[#52525b] dark:text-[#d4d4d8]">
                ⌘K
              </kbd>
            </button>

            <Link
              href="/studio"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#09090b] hover:bg-zinc-800 dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 text-white px-3 py-1.5 text-xs font-medium transition"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Document</span>
            </Link>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="no-print border-t border-black/[0.06] dark:border-white/[0.07] mt-16 py-6 px-4 sm:px-8 text-[11px] text-[#71717a]">
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-2">
            <p>
              <span className="font-medium text-[#52525b] dark:text-[#a1a1aa]">
                SutraLedger OS · ML Dynamic Solutions Private Limited
              </span>{" "}
              · © {new Date().getFullYear()} ·{" "}
              <Link href="/terms" className="hover:underline">Terms</Link> ·{" "}
              <Link href="/privacy-policy" className="hover:underline">Privacy</Link> ·{" "}
              <Link href="/refund-policy" className="hover:underline">Refunds</Link> ·{" "}
              <Link href="/contact" className="hover:underline">Contact</Link>
            </p>
            <p>
              Statutory &amp; secretarial drafts require review by qualified CA, CS, CPA, or legal counsel prior to filing.
            </p>
          </div>
        </footer>
      </div>

      <CommandPalette startups={startups} activeSlug={activeSlug} open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
