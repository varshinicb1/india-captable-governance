"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { toast } from "sonner";
import {
  Building2,
  FileCheck2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Scale,
  Search,
  ShieldCheck,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { useTheme } from "./theme-provider";
import { cn } from "./ui/primitives";
import { LiveStatusPill } from "./live-status-pill";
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

  const isShareView = pathname.startsWith("/share");
  if (isShareView) {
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
    router.refresh();
  };

  const breadcrumb = (() => {
    if (pathname === "/") return { section: "Practice", page: "Overview" };
    if (pathname === "/portal") return { section: "Account", page: "Management Portal" };
    if (pathname === "/compliance") return { section: "Governance", page: "Compliance Center" };
    if (pathname === "/audit") return { section: "Governance", page: "SHA-256 Audit Ledger" };
    if (pathname === "/auth") return { section: "Account", page: "Sign In" };
    if (pathname.startsWith("/founder/") && activeStartup) {
      return { section: "Founder View", page: activeStartup.name };
    }
    if (pathname.startsWith("/startups/") && activeStartup) {
      return { section: "Client Entity", page: activeStartup.name };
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
          ? "text-[#0f766e] dark:text-[#2dd4bf]"
          : "text-[#4b4a45] dark:text-[#98a1ab] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#141413] dark:hover:text-[#f5f4f0]",
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active-pill"
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
          className="absolute inset-0 rounded-xl bg-[#0f766e]/10 dark:bg-[#14b8a6]/15"
        />
      )}
      <Icon className="relative z-10 h-4 w-4 shrink-0" />
      <span className="relative z-10">{label}</span>
    </Link>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-14 px-5 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
        <Link href="/" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 group focus:outline-none">
          <div className="h-7 w-7 rounded-lg bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] flex items-center justify-center shadow-xs transition-transform group-hover:scale-[1.04]">
            <Scale className="h-3.5 w-3.5" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-editorial text-[21px] leading-none text-[#141413] dark:text-[#f5f4f0]">
              SutraLedger
            </span>
            <span className="text-[10px] font-medium uppercase tracking-widest text-[#787670] dark:text-[#76808c]">
              Demo
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-lg p-1 text-[#787670] hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c8a84] dark:text-[#646e7a] mb-2">
            Workspace
          </p>
          {renderSidebarNavLink("/", "Practice Overview", Building2, pathname === "/")}
          {renderSidebarNavLink(`/founder/${activeSlug}`, "Founder View", UserRound, pathname.startsWith("/founder/"))}
        </div>

        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c8a84] dark:text-[#646e7a] mb-2">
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
                    ? "text-[#141413] dark:text-[#f5f4f0] font-semibold"
                    : "text-[#52514c] dark:text-[#98a1ab] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] hover:text-[#141413] dark:hover:text-[#f5f4f0]",
                )}
              >
                {isCurrent && (
                  <motion.span
                    layoutId="sidebar-entity-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-white dark:bg-[#171c24] shadow-2xs border border-black/[0.06] dark:border-white/[0.08]"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full shrink-0",
                      isCurrent ? "bg-[#0f766e] dark:bg-[#14b8a6]" : "bg-black/20 dark:bg-white/20",
                    )}
                  />
                  <span className="truncate">{st.name.replace(" Pvt Ltd", "")}</span>
                </span>
                <span className="relative z-10 text-[10px] text-[#8c8a84] dark:text-[#646e7a] shrink-0 font-num">
                  {st.stage.replace("Seed → ", "")}
                </span>
              </Link>
            );
          })}
        </div>

        <div className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c8a84] dark:text-[#646e7a] mb-2">
            Account &amp; Governance
          </p>
          {renderSidebarNavLink("/portal", "My Portal", LayoutDashboard, pathname === "/portal")}
          {renderSidebarNavLink("/compliance", "Compliance", FileCheck2, pathname === "/compliance")}
          {renderSidebarNavLink("/audit", "Audit Ledger", ShieldCheck, pathname === "/audit")}
        </div>
      </div>

      <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.07] space-y-2.5 shrink-0">
        {navUser ? (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#141820] border border-black/[0.06] dark:border-white/[0.08] p-2.5">
            <Link href="/portal" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 min-w-0 flex-1">
              {navUser.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={navUser.avatarUrl} alt={navUser.name} className="h-7 w-7 rounded-lg object-cover shrink-0" />
              ) : (
                <span className="h-7 w-7 rounded-lg bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] flex items-center justify-center text-[11px] font-semibold shrink-0">
                  {navUser.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 leading-tight">
                <p className="text-xs font-semibold text-[#141413] dark:text-[#f5f4f0] truncate">{navUser.name}</p>
                <p className="text-[10px] text-[#787670] dark:text-[#8c96a2] uppercase tracking-wide">{navUser.role}</p>
              </div>
            </Link>
            <button
              type="button"
              onClick={quickSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-lg p-1.5 text-[#787670] hover:text-rose-600 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <Link
            href="/auth"
            onClick={() => setMobileOpen(false)}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#0f766e] dark:bg-[#14b8a6] text-white dark:text-[#071312] hover:bg-[#115e59] dark:hover:bg-[#2dd4bf] px-3 py-2 text-xs font-semibold shadow-xs transition"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign In · Google / Demo</span>
          </Link>
        )}

        <div className="flex items-center justify-between px-1">
          <LiveStatusPill />
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-[#52514c] dark:text-[#98a1ab] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition cursor-pointer"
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
              className="lg:hidden rounded-lg p-1.5 text-[#52514c] dark:text-[#98a1ab] hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="text-[#8c8a84] dark:text-[#6e7784] hidden sm:inline">{breadcrumb.section}</span>
              <span className="text-[#8c8a84] dark:text-[#4e5763] hidden sm:inline">/</span>
              <span className="font-semibold text-[#141413] dark:text-[#f5f4f0] truncate">{breadcrumb.page}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open Spotlight command palette"
              className="inline-flex items-center gap-2.5 rounded-xl border border-black/[0.09] dark:border-white/[0.1] bg-white/85 dark:bg-[#141820] px-3 py-1.5 text-xs text-[#787670] dark:text-[#8c96a2] hover:border-black/20 dark:hover:border-white/20 hover:text-[#141413] dark:hover:text-[#f5f4f0] transition cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search clients, tools…</span>
              <kbd className="rounded-md bg-[#f2f0eb] dark:bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-mono text-[#52514c] dark:text-[#c7cdd6]">
                ⌘K
              </kbd>
            </button>

            {/* Spring-Animated CA/CS | Founder Switcher */}
            <nav
              aria-label="Workspace mode"
              className="inline-flex items-center rounded-xl bg-black/[0.045] dark:bg-white/[0.06] p-0.5 border border-black/[0.06] dark:border-white/[0.07]"
            >
              <Link
                href={pathname.startsWith("/founder/") ? `/startups/${activeSlug}` : "/"}
                className={cn(
                  "relative rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                  !isFounderView ? "text-[#141413] dark:text-[#f5f4f0]" : "text-[#6b6963] dark:text-[#8c96a2]",
                )}
              >
                {!isFounderView && (
                  <motion.span
                    layoutId="mode-switch-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#1a2029] shadow-2xs"
                  />
                )}
                <span className="relative z-10">CA/CS</span>
              </Link>
              <Link
                href={`/founder/${activeSlug}`}
                className={cn(
                  "relative rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                  isFounderView ? "text-[#141413] dark:text-[#f5f4f0]" : "text-[#6b6963] dark:text-[#8c96a2]",
                )}
              >
                {isFounderView && (
                  <motion.span
                    layoutId="mode-switch-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#1a2029] shadow-2xs"
                  />
                )}
                <span className="relative z-10">Founder</span>
              </Link>
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="no-print border-t border-black/[0.06] dark:border-white/[0.07] mt-16 py-6 px-4 sm:px-8 text-[11px] text-[#787670] dark:text-[#6e7784]">
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-2">
            <p>
              <span className="font-medium text-[#52514c] dark:text-[#98a1ab]">SutraLedger Synthetic Demo</span> · All entities, CIN placeholders, valuations, and stakeholders are fictional.
            </p>
            <p>Not legal, tax, or secretarial advice · Mandatory qualified CA/CS/legal review required prior to execution.</p>
          </div>
        </footer>
      </div>

      <CommandPalette startups={startups} activeSlug={activeSlug} open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
