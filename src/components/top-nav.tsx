"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Drawer } from "vaul";
import { toast } from "sonner";
import {
  ArrowRight,
  BookOpenCheck,
  Bot,
  CalendarClock,
  ChevronDown,
  CreditCard,
  FileSignature,
  FileText,
  HelpCircle,
  House,
  LogIn,
  LogOut,
  MoreHorizontal,
  Moon,
  PieChart,
  Plus,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserPlus,
  Users,
  Wallet,
  X,
  type LucideIcon,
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
  const [createOpen, setCreateOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [navUser, setNavUser] = useState<NavUser | null>(null);
  const [isAuthed, setIsAuthed] = useState<boolean>(initialAuthenticated);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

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
      <div className="min-h-screen bg-canvas text-fg flex flex-col">
        <header className="sticky top-0 z-40 bg-surface/90 backdrop-blur-md border-b border-line">
          <div className="mx-auto max-w-6xl px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="h-7 w-7 rounded-lg overflow-hidden border border-black/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/logo.svg" alt="SutraLedger" className="h-7 w-7 object-cover" />
              </div>
              <span className="text-[15px] font-semibold tracking-[-0.025em] text-fg">SutraLedger</span>
            </Link>
            <div className="flex items-center gap-2">
              <Link
                href="/"
                className="rounded-lg px-3 py-2 text-[13px] font-medium text-fg-secondary hover:text-fg hover:bg-surface-subtle transition"
              >
                Overview
              </Link>
              <Link
                href="/pricing"
                className="rounded-lg px-3 py-2 text-[13px] font-medium text-fg-secondary hover:text-fg hover:bg-surface-subtle transition"
              >
                Pricing
              </Link>
              <Link
                href="/auth"
                className="rounded-lg px-3.5 py-2 text-[13px] font-medium text-fg-secondary hover:text-fg hover:bg-surface-subtle transition"
              >
                Sign in
              </Link>
              <Link
                href="/auth?mode=register"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent hover:bg-accent-hover text-canvas px-4 py-2 text-[13px] font-medium transition"
              >
                <span>Create workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="bg-surface border-t border-line py-8 px-4 sm:px-8 text-xs text-fg-muted mt-12">
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-3">
            <p>
              <strong className="text-fg font-semibold">SutraLedger OS</strong> · ML Dynamic Solutions Private Limited · © {new Date().getFullYear()}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/" className="hover:text-fg">Home</Link>
              <Link href="/pricing" className="hover:text-fg">Pricing</Link>
              <Link href="/terms" className="hover:text-fg">Terms</Link>
              <Link href="/privacy-policy" className="hover:text-fg">Privacy</Link>
              <Link href="/refund-policy" className="hover:text-fg">Refunds</Link>
              <Link href="/contact" className="hover:text-fg">Contact</Link>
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

  const sections = buildSections(activeSlug);
  const [today, equity, , money] = sections as [NavSection, NavSection, NavSection, NavSection];
  const activeSection = sections.find((sec) => sec.pages.some((pg) => pg.match(pathname))) ?? null;
  const activePage = activeSection?.pages.find((pg) => pg.match(pathname)) ?? null;
  const pageTitle =
    activeSection?.label ?? (pathname === "/portal" ? "Settings" : pathname === "/pricing" ? "Plan & billing" : "SutraLedger");

  const createActions: { label: string; hint: string; href: string; icon: LucideIcon; tone: string }[] = [
    { label: "Issue invoice", hint: "GST filled for you", href: "/invoices", icon: ReceiptText, tone: "bg-pos-soft text-pos" },
    { label: "Add a hire", hint: "Offer letter and ESOP together", href: "/hr", icon: UserPlus, tone: "bg-chart-2/10 text-chart-2" },
    { label: "Model a round", hint: "See dilution live", href: `/startups/${activeSlug}?tab=round`, icon: PieChart, tone: "bg-chart-3/12 text-chart-3" },
    { label: "Draft a document", hint: "68 ready-to-sign templates", href: "/templates", icon: FileText, tone: "bg-chart-4/15 text-due" },
  ];

  const go = (href: string) => {
    setCreateOpen(false);
    setMoreOpen(false);
    router.push(href);
  };

  const initials = (navUser?.name ?? "You").replace(/^(CS|CA|Dr\.?)\s+/i, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen">
      {/* Desktop: a floating glass sidebar with seven plain-language sections */}
      <aside
        aria-label="Primary"
        className="no-print glass hidden lg:flex fixed top-3 bottom-3 left-3 z-30 w-[232px] flex-col rounded-[26px] p-3"
      >
        <Link href="/dashboard" aria-label="SutraLedger home" className="flex items-center gap-2.5 px-2 pt-1 pb-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo.svg" alt="" className="h-9 w-9" />
          <span className="text-[16px] font-semibold tracking-[-0.03em] text-fg">
            Sutra<span className="font-normal text-fg-secondary">Ledger</span>
          </span>
        </Link>
        <nav className="flex flex-col gap-0.5">
          {sections.map((sec) => {
            const active = sec === activeSection;
            return (
              <Link
                key={sec.id}
                href={sec.href}
                aria-current={active ? "page" : undefined}
                data-tour={sec.tour}
                className={cn(
                  "flex h-10 items-center gap-3 rounded-[14px] px-3 text-[14px] font-medium transition-colors duration-100",
                  active
                    ? "bg-rail-raised text-rail-strong font-semibold shadow-[inset_0_1px_0_var(--glass-edge),0_4px_12px_-6px_rgba(13,21,29,0.25)]"
                    : "text-rail-fg hover:text-rail-strong hover:bg-rail-raised",
                )}
              >
                <sec.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                <span>{sec.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex-1" />
        <div className="flex items-center gap-1 px-1 pb-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("orbit:open-tour"))}
            aria-label="Take the app tour"
            title="App tour"
            className="h-9 w-9 grid place-items-center rounded-xl text-rail-muted hover:text-rail-strong hover:bg-rail-raised cursor-pointer"
          >
            <HelpCircle className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
            className="h-9 w-9 grid place-items-center rounded-xl text-rail-muted hover:text-rail-strong hover:bg-rail-raised cursor-pointer"
          >
            {theme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </button>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setAccountOpen((v) => !v)}
            aria-label="Account menu"
            aria-expanded={accountOpen}
            className="w-full flex items-center gap-2.5 rounded-[16px] p-2 text-left hover:bg-rail-raised cursor-pointer"
          >
            <span className="h-9 w-9 shrink-0 rounded-full bg-fg text-canvas text-xs font-semibold grid place-items-center overflow-hidden">
              {navUser?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={navUser.avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                initials
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-fg">{navUser?.name ?? "Your account"}</span>
              <span className="block truncate text-[12px] text-fg-muted">{activeStartup?.name ?? "Workspace"}</span>
            </span>
          </button>
          {accountOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setAccountOpen(false)} aria-hidden />
              <div className="popover-enter glass-solid origin-bottom-left absolute left-0 bottom-14 z-50 w-64 rounded-3xl p-2">
                <AccountMenu
                  user={navUser}
                  onNavigate={(href) => {
                    setAccountOpen(false);
                    router.push(href);
                  }}
                  onSignOut={() => {
                    setAccountOpen(false);
                    void quickSignOut();
                  }}
                />
              </div>
            </>
          )}
        </div>
      </aside>

      <div className="flex min-h-screen flex-col lg:pl-[256px]">
        <header className="no-print glass-topbar sticky top-0 z-20">
          <div className="h-16 px-4 sm:px-8 flex items-center gap-3">
            <Link href="/dashboard" aria-label="SutraLedger home" className="lg:hidden shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo.svg" alt="" className="h-9 w-9 rounded-xl" />
            </Link>
            <div className="min-w-0 flex items-center gap-5">
              <p className="text-[17px] font-semibold tracking-[-0.025em] text-fg truncate">{pageTitle}</p>
              {activeSection && activeSection.pages.length > 1 && (
                <nav aria-label={`${activeSection.label} pages`} className="glass hidden md:flex items-center gap-0.5 rounded-full p-1">
                  {activeSection.pages.map((pg) => (
                    <Link
                      key={pg.href}
                      href={pg.href}
                      aria-current={pg === activePage ? "page" : undefined}
                      className={cn(
                        "rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-100 whitespace-nowrap",
                        pg === activePage ? "bg-surface-solid text-fg shadow-sm" : "text-fg-muted hover:text-fg",
                      )}
                    >
                      {pg.label}
                    </Link>
                  ))}
                </nav>
              )}
            </div>

            <div className="ml-auto flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Search or run an action"
                data-tour="search"
                className="glass inline-flex items-center gap-2.5 rounded-full h-10 px-3.5 text-[13px] text-fg-muted hover:text-fg transition cursor-pointer md:w-72"
              >
                <Search className="h-4 w-4" />
                <span className="hidden md:inline flex-1 text-left">Ask or do anything…</span>
                <kbd className="hidden md:inline rounded-md border border-line px-1.5 py-px text-[11px] font-mono text-fg-muted">⌘K</kbd>
              </button>
              <div className="relative hidden lg:block">
                <button
                  type="button"
                  onClick={() => setCreateOpen((v) => !v)}
                  aria-expanded={createOpen}
                  className="btn btn-go h-10"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.6} />
                  <span>Create</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                </button>
                {createOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setCreateOpen(false)} aria-hidden />
                    <div className="popover-enter glass-solid origin-top-right absolute right-0 top-12 z-50 w-72 rounded-3xl p-2">
                      <CreateList actions={createActions} onPick={go} />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          {activeSection && activeSection.pages.length > 1 && (
            <nav aria-label={`${activeSection.label} pages`} className="md:hidden flex gap-2 overflow-x-auto px-4 pb-3 -mt-1 [scrollbar-width:none]">
              {activeSection.pages.map((pg) => (
                <Link
                  key={pg.href}
                  href={pg.href}
                  aria-current={pg === activePage ? "page" : undefined}
                  className={cn(
                    "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium border",
                    pg === activePage ? "bg-fg text-canvas border-fg" : "glass text-fg-secondary",
                  )}
                >
                  {pg.label}
                </Link>
              ))}
            </nav>
          )}
        </header>

        <main className="flex-1">{children}</main>

        <footer className="no-print border-t border-line mt-10 mb-24 lg:mb-0 py-5 px-4 sm:px-8 text-xs text-fg-muted">
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
            <p>
              © {new Date().getFullYear()} SutraLedger ·{" "}
              <Link href="/terms" className="hover:underline">Terms</Link> ·{" "}
              <Link href="/privacy-policy" className="hover:underline">Privacy</Link> ·{" "}
              <Link href="/refund-policy" className="hover:underline">Refunds</Link> ·{" "}
              <Link href="/contact" className="hover:underline">Contact</Link>
            </p>
            <p>Drafts need a CA, CS or lawyer to review before filing.</p>
          </div>
        </footer>
      </div>

      {/* Phone: floating bottom tab bar with a Create button in thumb reach */}
      <nav
        aria-label="Primary"
        className="no-print glass lg:hidden fixed inset-x-3 bottom-3 z-40 flex items-end rounded-[28px] px-1.5 pt-2 pb-2"
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}
      >
        {[today, equity].map((sec) => (
          <MobileTab key={sec.id} href={sec.href} label={sec.label} icon={sec.icon} active={sec === activeSection} tour={undefined} />
        ))}
        <div className="flex-1 flex justify-center">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            aria-label="Create"
            className="btn-go h-12 w-12 -mt-1 rounded-full grid place-items-center cursor-pointer"
          >
            <Plus className="h-6 w-6" strokeWidth={2.6} />
          </button>
        </div>
        <MobileTab href={money.href} label={money.label} icon={money.icon} active={money === activeSection} />
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={cn(
            "flex-1 flex flex-col items-center gap-1 text-[10.5px] font-bold cursor-pointer",
            activeSection && ![today, equity, money].includes(activeSection) ? "text-fg" : "text-rail-muted",
          )}
        >
          <MoreHorizontal className="h-[22px] w-[22px]" />
          More
        </button>
      </nav>

      {/* Phone: Create sheet */}
      <Drawer.Root open={createOpen && isMobile} onOpenChange={(o) => !o && setCreateOpen(false)}>
        <Drawer.Portal>
          <Drawer.Overlay className="no-print fixed inset-0 z-50 bg-black/40" />
          <Drawer.Content aria-describedby={undefined} className="no-print glass-solid fixed inset-x-0 bottom-0 z-50 rounded-t-[32px] p-4 pb-8 outline-none">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line-strong" />
            <Drawer.Title className="px-2 pb-2 text-[17px] font-semibold tracking-[-0.025em]">Create</Drawer.Title>
            <CreateList actions={createActions} onPick={go} />
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      {/* Phone: More sheet with every section */}
      <Drawer.Root open={moreOpen} onOpenChange={setMoreOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="no-print fixed inset-0 z-50 bg-black/40" />
          <Drawer.Content aria-describedby={undefined} className="no-print glass-solid fixed inset-x-0 bottom-0 z-50 max-h-[88vh] overflow-y-auto rounded-t-[32px] p-4 pb-8 outline-none">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line-strong" />
            <Drawer.Title className="px-2 pb-3 text-[17px] font-semibold tracking-[-0.025em]">Everything</Drawer.Title>
            <div className="space-y-4">
              {sections.map((sec) => (
                <div key={sec.id}>
                  <p className="px-2 pb-1.5 flex items-center gap-2 text-xs font-bold text-fg-muted">
                    <sec.icon className="h-4 w-4" />
                    {sec.label}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {sec.pages.map((pg) => (
                      <button
                        key={pg.href}
                        type="button"
                        onClick={() => go(pg.href)}
                        className={cn(
                          "rounded-2xl border px-3 py-3 text-left text-[14px] font-medium cursor-pointer",
                          pg === activePage ? "border-brand bg-accent-soft text-fg" : "border-line text-fg",
                        )}
                      >
                        {pg.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="border-t border-line pt-3">
                <AccountMenu
                  user={navUser}
                  onNavigate={go}
                  onSignOut={() => {
                    setMoreOpen(false);
                    void quickSignOut();
                  }}
                  extra={
                    <>
                      <MenuRow icon={theme === "dark" ? Sun : Moon} label={theme === "dark" ? "Light mode" : "Dark mode"} onClick={toggle} />
                      <MenuRow
                        icon={HelpCircle}
                        label="App tour"
                        onClick={() => {
                          setMoreOpen(false);
                          window.dispatchEvent(new Event("orbit:open-tour"));
                        }}
                      />
                    </>
                  }
                />
              </div>
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      <CommandPalette startups={startups} activeSlug={activeSlug} open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}

interface NavPage {
  label: string;
  href: string;
  match: (pathname: string) => boolean;
}

interface NavSection {
  id: string;
  label: string;
  icon: LucideIcon;
  href: string;
  tour?: string;
  pages: NavPage[];
}

const exact = (path: string) => (p: string) => p === path;

function buildSections(slug: string): NavSection[] {
  return [
    {
      id: "today",
      label: "Today",
      icon: House,
      href: "/dashboard",
      tour: "nav:/dashboard",
      pages: [{ label: "Today", href: "/dashboard", match: exact("/dashboard") }],
    },
    {
      id: "equity",
      label: "Equity",
      icon: PieChart,
      href: `/startups/${slug}`,
      tour: "nav:equity",
      pages: [
        { label: "Cap table", href: `/startups/${slug}`, match: (p) => p.startsWith("/startups/") },
        { label: "Founder view", href: `/founder/${slug}`, match: (p) => p.startsWith("/founder/") },
        { label: "Import", href: "/import", match: exact("/import") },
      ],
    },
    {
      id: "people",
      label: "People",
      icon: Users,
      href: "/hr",
      tour: "nav:/hr",
      pages: [
        { label: "Team & payroll", href: "/hr", match: exact("/hr") },
        { label: "Contractors", href: "/contractors", match: exact("/contractors") },
      ],
    },
    {
      id: "money",
      label: "Money",
      icon: Wallet,
      href: "/finance",
      tour: "nav:/finance",
      pages: [
        { label: "Cash & profit", href: "/finance", match: exact("/finance") },
        { label: "Invoices", href: "/invoices", match: exact("/invoices") },
      ],
    },
    {
      id: "docs",
      label: "Docs",
      icon: FileSignature,
      href: "/studio",
      tour: "nav:/studio",
      pages: [
        { label: "Templates", href: "/templates", match: exact("/templates") },
        { label: "Documents", href: "/studio", match: exact("/studio") },
        { label: "Org chart", href: "/org", match: exact("/org") },
        { label: "Board meetings", href: "/boardroom", match: exact("/boardroom") },
        { label: "Letterhead", href: "/letterhead", match: exact("/letterhead") },
      ],
    },
    {
      id: "comply",
      label: "Comply",
      icon: ShieldCheck,
      href: "/calendar",
      tour: "nav:/compliance",
      pages: [
        { label: "Deadlines", href: "/calendar", match: exact("/calendar") },
        { label: "Filings", href: "/filings", match: exact("/filings") },
        { label: "Checks", href: "/compliance", match: exact("/compliance") },
        { label: "Audit log", href: "/audit", match: exact("/audit") },
      ],
    },
    {
      id: "autopilot",
      label: "Autopilot",
      icon: Bot,
      href: "/automations",
      pages: [{ label: "Autopilot", href: "/automations", match: exact("/automations") }],
    },
  ];
}

function MobileTab({ href, label, icon: Icon, active }: { href: string; label: string; icon: LucideIcon; active: boolean; tour?: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn("flex-1 flex flex-col items-center gap-1 text-[10.5px] font-bold", active ? "text-fg" : "text-rail-muted")}
    >
      <Icon className={cn("h-[22px] w-[22px]", active ? "text-brand" : "")} strokeWidth={1.75} />
      {label}
    </Link>
  );
}

function CreateList({
  actions,
  onPick,
}: {
  actions: { label: string; hint: string; href: string; icon: LucideIcon; tone: string }[];
  onPick: (href: string) => void;
}) {
  return (
    <div className="grid gap-1">
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          onClick={() => onPick(a.href)}
          className="w-full flex items-center gap-3 rounded-2xl p-2.5 text-left hover:bg-surface-subtle cursor-pointer"
        >
          <span className={cn("h-10 w-10 shrink-0 rounded-full grid place-items-center", a.tone)}>
            <a.icon className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-[14px] font-semibold text-fg">{a.label}</span>
            <span className="block text-xs text-fg-muted">{a.hint}</span>
          </span>
          <ArrowRight className="ml-auto h-4 w-4 text-fg-faint" />
        </button>
      ))}
    </div>
  );
}

function MenuRow({ icon: Icon, label, onClick, danger }: { icon: LucideIcon; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-left text-[14px] font-semibold hover:bg-surface-subtle cursor-pointer",
        danger ? "text-late" : "text-fg",
      )}
    >
      <Icon className="h-[18px] w-[18px] text-fg-muted" />
      {label}
    </button>
  );
}

function AccountMenu({
  user,
  onNavigate,
  onSignOut,
  extra,
}: {
  user: NavUser | null;
  onNavigate: (href: string) => void;
  onSignOut: () => void;
  extra?: ReactNode;
}) {
  return (
    <div>
      {user && (
        <div className="px-2.5 pt-1.5 pb-2.5 mb-1 border-b border-line">
          <p className="text-[14px] font-bold text-fg truncate">{user.name}</p>
          <p className="text-xs text-fg-muted truncate">{user.email}</p>
        </div>
      )}
      <MenuRow icon={Settings} label="Settings & security" onClick={() => onNavigate("/portal")} />
      <MenuRow icon={CreditCard} label="Plan & billing" onClick={() => onNavigate("/pricing")} />
      <MenuRow icon={CalendarClock} label="All deadlines" onClick={() => onNavigate("/calendar")} />
      <MenuRow icon={BookOpenCheck} label="Audit log" onClick={() => onNavigate("/audit")} />
      {extra}
      {user ? (
        <MenuRow icon={LogOut} label="Sign out" onClick={onSignOut} danger />
      ) : (
        <MenuRow icon={LogIn} label="Sign in" onClick={() => onNavigate("/auth")} />
      )}
    </div>
  );
}
