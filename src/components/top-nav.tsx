"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Drawer } from "vaul";
import { ThemeToggleArt } from "@/components/brand/RiveAsset";
import { OrbitMascot } from "@/components/brand/OrbitMascot";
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
  FileUp,
  FileStack,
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
  if (pathname === "/" || pathname === "/auth" || pathname.startsWith("/auth/") || pathname.startsWith("/share")) {
    return <main className="min-h-screen">{children}</main>;
  }

  // Public visitors viewing Pricing / Legal / Contact get clean public SaaS chrome instead of an internal sidebar
  if (!isAuthed && PUBLIC_INFO_ROUTES.has(pathname)) {
    return (
      <div className="min-h-screen bg-[#f6f4ef] text-[#1d1b17] flex flex-col">
        <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-stone-200/80">
          <div className="mx-auto max-w-6xl px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="h-7 w-7 rounded-lg overflow-hidden border border-black/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/logo.svg" alt="SutraLedger" className="h-7 w-7 object-cover" />
              </div>
              <span className="text-[15px] font-semibold tracking-[-0.025em] text-[#1d1b17]">SutraLedger</span>
            </Link>
            <div className="flex items-center gap-2">
              <Link
                href="/"
                className="rounded-lg px-3 py-2 text-[13px] font-medium text-stone-600 hover:text-[#1d1b17] hover:bg-stone-100 transition"
              >
                Overview
              </Link>
              <Link
                href="/pricing"
                className="rounded-lg px-3 py-2 text-[13px] font-medium text-stone-600 hover:text-[#1d1b17] hover:bg-stone-100 transition"
              >
                Pricing
              </Link>
              <Link
                href="/auth"
                className="rounded-lg px-3.5 py-2 text-[13px] font-medium text-stone-700 hover:text-[#1d1b17] hover:bg-stone-100 transition"
              >
                Sign in
              </Link>
              <Link
                href="/auth?mode=register"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1d1b17] hover:bg-stone-800 text-white px-4 py-2 text-[13px] font-medium transition"
              >
                <span>Create workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="bg-white border-t border-stone-200 py-8 px-4 sm:px-8 text-xs text-stone-500 mt-12">
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-3">
            <p>
              <strong className="text-[#1d1b17] font-semibold">SutraLedger OS</strong> · ML Dynamic Solutions Private Limited · © {new Date().getFullYear()}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/" className="hover:text-[#1d1b17]">Home</Link>
              <Link href="/pricing" className="hover:text-[#1d1b17]">Pricing</Link>
              <Link href="/terms" className="hover:text-[#1d1b17]">Terms</Link>
              <Link href="/privacy-policy" className="hover:text-[#1d1b17]">Privacy</Link>
              <Link href="/refund-policy" className="hover:text-[#1d1b17]">Refunds</Link>
              <Link href="/contact" className="hover:text-[#1d1b17]">Contact</Link>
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
    if (pathname === "/import") return { section: "Corporate & Legal", page: "Import Cap Table" };
    if (pathname === "/filings") return { section: "Corporate & Legal", page: "Filing Queue" };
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
    if (pathname === "/account") return { section: "Account", page: "Your account" };
    if (pathname === "/settings/team") return { section: "Account", page: "Team & roles" };
    return { section: "SutraLedger", page: "Workspace" };
  })();

  const renderSidebarNavLink = (href: string, label: string, Icon: typeof Building2, active: boolean) => (
    <Link
      href={href}
      onClick={() => setMobileOpen(false)}
      aria-current={active ? "page" : undefined}
      data-tour={href.startsWith("/startups/") ? "nav:equity" : `nav:${href}`}
      className={cn(
        // No shared-layout animation here: nav is used dozens of times a day and a
        // JS-driven pill drops frames while the next route is loading. Instant is better.
        "relative flex items-center gap-2.5 rounded-md px-2.5 h-8 text-[13px] font-medium transition-colors duration-100",
        active
          ? "bg-fg/[0.06] text-fg"
          : "text-fg-secondary hover:bg-fg/[0.04] hover:text-fg",
      )}
    >
      <Icon
        className={cn(
          "relative z-10 h-4 w-4 shrink-0",
          active ? "text-fg" : "text-fg-muted",
        )}
      />
      <span className="relative z-10 truncate">{label}</span>
    </Link>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-14 px-4 flex items-center justify-between border-b border-line shrink-0">
        <Link
          href="/dashboard"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 group focus:outline-none"
        >
          <div className="h-7 w-7 rounded-lg overflow-hidden border border-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo.svg" alt="SutraLedger" className="h-7 w-7 object-cover" />
          </div>
          <span className="text-[15px] font-semibold tracking-[-0.025em] text-fg">
            SutraLedger
          </span>
          <span className="rounded-md bg-fg/[0.06] px-1.5 py-px text-xs font-medium text-fg-secondary">
            OS
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-lg p-1 text-fg-muted hover:bg-fg/[0.05]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div className="space-y-0.5">
          <p className="px-2.5 text-xs font-medium text-fg-muted mb-1">
            Workspace
          </p>
          {renderSidebarNavLink("/dashboard", "Overview", Building2, pathname === "/dashboard")}
          {renderSidebarNavLink("/automations", "Autopilot Workflows", Sparkles, pathname === "/automations")}
        </div>

        <div className="space-y-0.5">
          <p className="px-2.5 text-xs font-medium text-fg-muted mb-1">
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
          {renderSidebarNavLink("/filings", "Filing Queue", FileStack, pathname === "/filings")}
          {renderSidebarNavLink("/import", "Import Cap Table", FileUp, pathname === "/import")}
        </div>

        <div className="space-y-0.5">
          <p className="px-2.5 text-xs font-medium text-fg-muted mb-1">
            People &amp; Treasury
          </p>
          {renderSidebarNavLink("/hr", "HR & Payroll", Users, pathname === "/hr")}
          {renderSidebarNavLink("/contractors", "Contractors", BriefcaseBusiness, pathname === "/contractors")}
          {renderSidebarNavLink("/invoices", "Invoicing & AR", ReceiptText, pathname === "/invoices")}
          {renderSidebarNavLink("/finance", "Treasury & Profit", TrendingUp, pathname === "/finance")}
        </div>

        <div className="space-y-0.5">
          <p className="px-2.5 text-xs font-medium text-fg-muted mb-1">
            Governance &amp; Account
          </p>
          {renderSidebarNavLink("/compliance", "Compliance Center", FileCheck2, pathname === "/compliance")}
          {renderSidebarNavLink("/audit", "Audit Ledger", ShieldCheck, pathname === "/audit")}
          {renderSidebarNavLink("/pricing", "Plans & Billing", CreditCard, pathname === "/pricing")}
          {renderSidebarNavLink("/settings/team", "Team & roles", Users, pathname === "/settings/team")}
          {renderSidebarNavLink("/account", "Account & security", Settings, pathname === "/account")}
        </div>
      </nav>

      {/* Workspace User & Preferences Footer */}
      <div className="p-3 border-t border-line space-y-2 shrink-0">
        {navUser ? (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-surface border border-line p-2">
            <Link href="/account" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 min-w-0 flex-1">
              {navUser.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={navUser.avatarUrl} alt={navUser.name} className="h-7 w-7 rounded-lg object-cover shrink-0" />
              ) : (
                <span className="h-7 w-7 rounded-lg bg-fg text-canvas flex items-center justify-center text-xs font-semibold shrink-0">
                  {navUser.name.slice(0, 2).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 leading-tight">
                <p className="text-xs font-semibold text-fg truncate">{navUser.name}</p>
                <p className="text-xs text-fg-muted truncate">{navUser.email}</p>
              </div>
            </Link>
            <button
              type="button"
              onClick={quickSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-lg p-1.5 text-fg-muted hover:text-rose-600 hover:bg-fg/[0.05] transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <Link
            href="/auth"
            onClick={() => setMobileOpen(false)}
            className="w-full flex items-center justify-center gap-2 btn btn-primary btn-sm"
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
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-fg-secondary hover:bg-fg/[0.05] hover:text-fg transition cursor-pointer"
          >
            <OrbitMascot pose="wave" size={20} float={false} ariaLabel="" />
            <span>App Tour</span>
          </button>
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-fg-secondary hover:bg-fg/[0.05] hover:text-fg transition cursor-pointer"
          >
            <ThemeToggleArt dark={theme === "dark"} />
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

      {/* Mobile nav: a real drawer (Vaul) - slides from the edge it lives on, swipe or Esc to dismiss */}
      <Drawer.Root direction="left" open={mobileOpen} onOpenChange={setMobileOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="no-print lg:hidden fixed inset-0 z-50 bg-black/40" />
          <Drawer.Content
            aria-describedby={undefined}
            className="no-print lg:hidden fixed inset-y-0 left-0 z-50 w-[272px] max-w-[84vw] sidebar-surface shadow-2xl outline-none"
          >
            <Drawer.Title className="sr-only">Navigation</Drawer.Title>
            {sidebarContent}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      <div className="flex-1 flex flex-col min-w-0 lg:pl-[244px]">
        <header className="no-print glass-topbar sticky top-0 z-20 h-14 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden -ml-1.5 rounded-lg p-1.5 text-fg-secondary hover:bg-fg/[0.05]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="text-fg-muted hidden sm:inline">{breadcrumb.section}</span>
              <span className="text-fg-faint hidden sm:inline">/</span>
              <span className="font-medium text-fg truncate">{breadcrumb.page}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open Spotlight command palette"
              data-tour="search"
              className="inline-flex items-center gap-2.5 rounded-lg border border-line bg-surface h-8 pl-2.5 pr-1.5 text-xs text-fg-muted hover:border-line-strong hover:text-fg transition cursor-pointer sm:w-60"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline flex-1 text-left">Search or jump to…</span>
              <kbd className="rounded-md border border-line bg-surface-subtle px-1.5 py-px text-xs font-sans font-medium text-fg-muted">
                ⌘K
              </kbd>
            </button>

            <Link
              href="/studio"
              className="btn btn-primary btn-sm hidden sm:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Document</span>
            </Link>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="no-print border-t border-line mt-16 py-6 px-4 sm:px-8 text-xs text-fg-muted">
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-2">
            <p>
              <span className="font-medium text-fg-secondary">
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
