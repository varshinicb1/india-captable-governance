"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { COMPANY } from "@/lib/legal/company";
import { isClientPortalPath } from "@/lib/client-portal/rules";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { usePathname, useRouter } from "next/navigation";
import { Drawer } from "vaul";
import { motion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  Bot,
  Briefcase,
  CalendarClock,
  ChevronDown,
  CreditCard,
  FileSignature,
  FileText,
  HelpCircle,
  Languages,
  House,
  LogIn,
  LogOut,
  MoreHorizontal,
  Moon,
  PieChart,
  Plus,
  Landmark,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "./theme-provider";
import { cn } from "./ui/primitives";
import { NotificationBell } from "./notifications/notification-bell";
import { disablePushOnThisDevice } from "@/lib/pwa/push-client";
import { CommandPalette } from "./command-palette";
import { accountChanged, isLeavingAccount, onAuthChangeElsewhere, signOut } from "@/lib/auth-client/session-switch";
import { useLang } from "@/lib/i18n/lang";
import { extraPagesFor, type NavContext, type NavSectionId } from "@/lib/nav-extra";
import { InstallAppButton } from "@/components/pwa/install-app-button";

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


export function TopNav({
  startups,
  initialAuthenticated = false,
  initialNavCtx = null,
  children,
}: {
  startups: NavStartupItem[];
  initialAuthenticated?: boolean;
  initialNavCtx?: NavContext | null;
  children?: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const { t } = useLang();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [navUser, setNavUser] = useState<NavUser | null>(null);
  const [isAuthed, setIsAuthed] = useState<boolean>(initialAuthenticated);
  const [navCtx, setNavCtx] = useState<NavContext | null>(initialNavCtx);
  const [orgName, setOrgName] = useState<string | null>(null);
  // Whether the section's pages fit beside the title in the top bar; if not they move to the row below it.
  const [subnavFits, setSubnavFits] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Which account this tab is showing (undefined until known, null when signed out).
  const shownAccount = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    let seq = 0;
    const loadUser = () => {
      // Only the newest answer counts: an older reply (say, from before a sign-out) must never land last.
      const mine = ++seq;
      fetch("/api/auth/me", { cache: "no-store" })
        .then((r) =>
          r.ok
            ? (r.json() as Promise<{
                authenticated: boolean;
                user: NavUser | null;
                activeOrganisation?: { kind?: string; name?: string } | null;
                organisations?: unknown[];
                companies?: { role?: string }[];
                books?: string[];
              }>)
            : null,
        )
        .then((j) => {
          if (!active || !j || mine !== seq) return;
          // This tab is already on its way to the sign-in page (or the new account): let that navigation win.
          if (isLeavingAccount()) return;
          // Another tab signed out or signed in as someone else, or the session ended: never keep showing the
          // old account's screens. Reload, and the server renders whoever (if anyone) the cookie now belongs to.
          const now = j.authenticated ? (j.user?.email ?? null) : null;
          if (accountChanged(shownAccount.current, now)) {
            shownAccount.current = now;
            window.location.reload();
            return;
          }
          shownAccount.current = now;
          setIsAuthed(Boolean(j.authenticated));
          setNavUser(j.authenticated ? j.user : null);
          setOrgName(j.authenticated ? (j.activeOrganisation?.name ?? null) : null);
          const roles = (j.companies ?? []).map((c) => c.role);
          setNavCtx(
            j.authenticated
              ? {
                  orgKind: j.activeOrganisation?.kind ?? null,
                  hasCompany: (j.companies?.length ?? 0) > 0,
                  companyOnly: (j.organisations?.length ?? 0) === 0 && ((j.companies?.length ?? 0) > 0 || j.user?.role === "investor"),
                  investor: j.user?.role === "investor" || roles.includes("investor"),
                  holder: roles.includes("employee"),
                  books: j.books ?? [],
                }
              : null,
          );
        })
        .catch(() => {});
    };
    loadUser();
    const onVisible = () => {
      if (document.visibilityState === "visible") loadUser();
    };
    window.addEventListener("stakethread-auth-changed", loadUser);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", loadUser);
    const stopListening = onAuthChangeElsewhere(loadUser);
    return () => {
      active = false;
      window.removeEventListener("stakethread-auth-changed", loadUser);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", loadUser);
      stopListening();
    };
  }, [pathname]);

  const [signingOut, setSigningOut] = useState(false);
  const quickSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    // Hide this account's menu straight away; the page then reloads onto sign-in, so nothing of it is kept.
    setNavUser(null);
    setNavCtx(null);
    setIsAuthed(false);
    // A shared computer shouldn't keep getting this account's alerts after sign-out (signOut caps the wait).
    await signOut({ disablePush: disablePushOnThisDevice });
  };

  // Pure standalone pages (/ has its own full header/footer, /auth is centered sign-in, /share is investor data room)
  if (pathname === "/" || pathname === "/auth" || pathname.startsWith("/auth/") || pathname.startsWith("/share") || pathname.startsWith("/disclose/") || pathname.startsWith("/sign/") || isClientPortalPath(pathname)) {
    return (
      <>
        <main id="main" tabIndex={-1} className="min-h-screen outline-none">
          {children}
        </main>
        {isAuthed && pathname !== "/" && !pathname.startsWith("/auth") && (
          // Signed-in people on a link page (data room, e-sign, disclosure) still need a way out.
          <button
            type="button"
            onClick={() => void quickSignOut()}
            disabled={signingOut}
            className="no-print glass fixed bottom-4 right-4 z-40 inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium text-fg-secondary hover:text-fg cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            {t("Sign out")}
          </button>
        )}
      </>
    );
  }

  // Public visitors viewing Pricing / Legal / Contact get clean public SaaS chrome instead of an internal sidebar.
  // Signed-out visitors on any other path here are on a 404 (app pages redirect them to sign-in), so they get
  // the public chrome too, not an app tab bar they can't use.
  if (!isAuthed) {
    return (
      <div className="flex min-h-screen flex-col bg-canvas text-fg">
        <a href="#main" className="skip-link">{t("Skip to content")}</a>
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
        <SiteFooter />
      </div>
    );
  }

  const activeStartup =
    startups.find((s) => COMPANY_PATHS.has(pathname.split("/")[1] ?? "") && pathname.split("/")[2] === s.slug) ??
    startups[0];
  // No cap table yet (a new founder who skipped the tour): company-specific pages would 404, so they open
  // setup instead, which creates the company's cap table.
  const activeSlug = activeStartup?.slug ?? NO_STARTUP;
  const sections = buildSections(activeSlug, navCtx).map((sec) => ({
    ...sec,
    label: t(sec.label),
    href: setupIfNoStartup(sec.href),
    pages: sec.pages.map((pg) => ({ ...pg, href: setupIfNoStartup(pg.href), label: t(pg.label) })),
  }));
  const companyOnly = Boolean(navCtx?.companyOnly);
  const isPractice = navCtx?.orgKind === "practice";
  // Home of each portal: firms start from their clients, investors and option holders from their own view.
  const homeHref = sections[0]?.href ?? "/dashboard";
  const byId = (id: string) => sections.find((sec) => sec.id === id);
  // Phone tab bar: two sections, Create, one more section, then More.
  const [tabA, tabB, tabC] = (isPractice ? ["clients", "comply", "equity"] : ["today", "equity", byId("books") ? "books" : "capital"]).map(byId) as [
    NavSection | undefined,
    NavSection | undefined,
    NavSection | undefined,
  ];
  const activeSection = sections.find((sec) => sec.pages.some((pg) => pg.match(pathname))) ?? null;
  const activePage = activeSection?.pages.find((pg) => pg.match(pathname)) ?? null;
  const pageTitle =
    activeSection?.label ?? (pathname === "/account" ? t("Account & security") : pathname === "/settings/team" ? t("Team & roles") : pathname === "/pricing" || pathname.startsWith("/billing") ? t("Plan & billing") : "Stakethread");

  const createActions: { label: string; hint: string; href: string; icon: LucideIcon; tone: string }[] = isPractice
    ? [
        { label: t("Add clients"), hint: t("From CINs or a CSV"), href: "/practice?tab=onboard", icon: UserPlus, tone: "bg-pos-soft text-pos" },
        { label: t("Request documents"), hint: t("Ask many clients at once"), href: "/practice?tab=clients", icon: FileText, tone: "bg-chart-2/10 text-chart-2" },
        { label: t("Draft a resolution"), hint: t("For a client or any CIN"), href: "/practice?tab=draft", icon: FileSignature, tone: "bg-chart-3/12 text-chart-3" },
        { label: t("Issue a certificate"), hint: t("On your letterhead"), href: "/practice?tab=certs", icon: BookOpenCheck, tone: "bg-chart-4/15 text-due" },
      ]
    : [
    { label: t("Record money in"), hint: t("Against a share issue"), href: setupIfNoStartup(`/capital/${activeSlug}`), icon: Landmark, tone: "bg-pos-soft text-pos" },
    { label: t("Add a hire"), hint: t("Offer letter and ESOP together"), href: "/hr", icon: UserPlus, tone: "bg-chart-2/10 text-chart-2" },
    { label: t("Model a round"), hint: t("See dilution live"), href: setupIfNoStartup(`/startups/${activeSlug}?tab=round`), icon: PieChart, tone: "bg-chart-3/12 text-chart-3" },
    { label: t("Draft a document"), hint: t("Ready-to-sign templates"), href: "/templates", icon: FileText, tone: "bg-chart-4/15 text-due" },
  ];

  const go = (href: string) => {
    setCreateOpen(false);
    setMoreOpen(false);
    router.push(href);
  };

  const initials = (navUser?.name ?? "You").replace(/^(CS|CA|Dr\.?)\s+/i, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen">
      <a href="#main" className="skip-link">{t("Skip to content")}</a>
      {/* Desktop: a floating glass sidebar with seven plain-language sections */}
      <aside
        aria-label="Primary"
        className="no-print glass hidden lg:flex fixed top-3 bottom-3 left-3 z-30 w-[232px] flex-col rounded-[26px] p-3"
      >
        <Link href={homeHref} aria-label="Stakethread home" className="flex items-center gap-2.5 px-2 pt-1 pb-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo.svg" alt="" className="h-9 w-9" />
          <span className="text-[16px] font-semibold tracking-[-0.03em] text-fg">
            Stake<span className="font-normal text-fg-secondary">thread</span>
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
                  "relative flex h-10 items-center gap-3 rounded-[14px] px-3 text-[14px] font-medium leading-none transition-colors duration-150",
                  active ? "text-rail-strong font-semibold" : "text-rail-fg hover:text-rail-strong hover:bg-rail-raised/60",
                )}
              >
                {active && (
                  // One glass lozenge that glides between sections instead of blinking
                  <motion.span
                    layoutId="rail-active"
                    aria-hidden
                    className="absolute inset-0 rounded-[14px] bg-rail-raised shadow-[inset_0_1px_0_var(--glass-edge),0_1px_2px_rgba(13,21,29,0.06),0_6px_14px_-8px_rgba(13,21,29,0.3)]"
                    transition={{ type: "spring", bounce: 0.18, duration: 0.42 }}
                  />
                )}
                <sec.icon className="relative h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.1 : 1.8} />
                <span className="relative">{sec.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex-1" />
        <InstallAppButton variant="rail" />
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
            aria-expanded={accountOpen}
            aria-haspopup="menu"
            className="w-full flex items-center gap-2.5 rounded-[16px] p-2 text-left hover:bg-rail-raised cursor-pointer"
          >
            {/* Named by its visible text plus "account menu" (WCAG 2.5.3, label in name). */}
            <span aria-hidden className="h-9 w-9 shrink-0 rounded-full bg-fg text-canvas text-xs font-semibold grid place-items-center overflow-hidden">
              {navUser?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={navUser.avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                initials
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-fg">{navUser?.name ?? t("Your account")}</span>
              <span className="block truncate text-[12px] text-fg-muted">
                {companyOnly ? (navCtx?.investor ? t("Investor") : t("My equity")) : (isPractice ? orgName : activeStartup?.name) ?? orgName ?? "Workspace"}
              </span>
            </span>
            <span className="sr-only">, account menu</span>
          </button>
          {accountOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setAccountOpen(false)} aria-hidden />
              <div className="popover-enter glass-solid origin-bottom-left absolute left-0 bottom-14 z-50 w-64 rounded-3xl p-2">
                <AccountMenu
                  authed={isAuthed}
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
            <Link href={homeHref} aria-label="Stakethread home" className="lg:hidden shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo.svg" alt="" className="h-9 w-9 rounded-xl" />
            </Link>
            <SectionTitleBar title={pageTitle} section={activeSection} activePage={activePage} onFitChange={setSubnavFits} />

            <div className="ml-auto flex items-center gap-2 shrink-0">
              <InstallAppButton variant="icon" className="lg:hidden" />
              {isAuthed && <NotificationBell />}
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                data-tour="search"
                className="glass inline-flex items-center gap-2.5 rounded-full h-10 px-3.5 text-[13px] text-fg-muted hover:text-fg transition cursor-pointer md:w-60 min-[1360px]:w-72"
              >
                <Search className="h-4 w-4" aria-hidden />
                {/* Visible from md up; on phones it stays as the button's accessible name. */}
                <span className="sr-only md:not-sr-only md:flex-1 md:text-left">{t("Ask or do anything…")}</span>
                <kbd aria-hidden className="hidden md:inline-flex h-5 items-center rounded-md border border-line bg-surface-subtle px-1.5 font-sans text-[11px] font-medium leading-none text-fg-muted">⌘K</kbd>
              </button>
              {isAuthed && (
                <button
                  type="button"
                  onClick={() => void quickSignOut()}
                  disabled={signingOut}
                  aria-label={t("Sign out")}
                  title={t("Sign out")}
                  data-testid="header-sign-out"
                  className="glass inline-flex h-10 items-center gap-2 rounded-full px-3 text-[13px] font-medium text-fg-muted hover:text-fg cursor-pointer"
                >
                  <LogOut className="h-4 w-4" aria-hidden />
                  <span className="hidden xl:inline">{t("Sign out")}</span>
                </button>
              )}
              <div className={cn("relative hidden", !companyOnly && "lg:block")}>
                <button
                  type="button"
                  onClick={() => setCreateOpen((v) => !v)}
                  aria-expanded={createOpen}
                  className="btn btn-go h-10"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.6} />
                  <span>{t("Create")}</span>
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
            <nav
              aria-label={`${activeSection.label} pages`}
              className={cn(subnavFits && "min-[1360px]:hidden", "flex gap-2 overflow-x-auto px-4 sm:px-8 pb-3 -mt-1 [scrollbar-width:none]")}
            >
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

        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>

        <footer className="no-print border-t border-line mt-10 mb-24 lg:mb-0 py-5 px-4 sm:px-8 text-xs text-fg-muted">
          <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
            <p>
              © {new Date().getFullYear()} {COMPANY.legalName} ·{" "}
              <Link href="/terms" className="hover:underline">{t("Terms")}</Link> ·{" "}
              <Link href="/privacy-policy" className="hover:underline">{t("Privacy")}</Link> ·{" "}
              <Link href="/refund-policy" className="hover:underline">{t("Refunds")}</Link> ·{" "}
              <Link href="/contact" className="hover:underline">{t("Contact")}</Link> ·{" "}
              <Link href="/help" className="hover:underline">{t("Help")}</Link> ·{" "}
              <Link href="/status" className="hover:underline">{t("Status")}</Link> ·{" "}
              <Link href="/contact#grievance" className="hover:underline">{t("Grievances")}</Link>
            </p>
            <p>{t("Drafts need a CA, CS or lawyer to review before filing.")}</p>
          </div>
        </footer>
      </div>

      {/* Phone: floating bottom tab bar with a Create button in thumb reach */}
      <nav
        aria-label="Primary"
        className="no-print glass lg:hidden fixed inset-x-3 bottom-3 z-40 flex items-end rounded-[28px] px-1.5 pt-2 pb-2"
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}
      >
        {companyOnly ? (
          // Employees and investors: only their own screens, no Create.
          sections.slice(0, 3).map((sec) => (
            <MobileTab key={sec.id} href={sec.href} label={sec.label} icon={sec.icon} active={sec === activeSection} />
          ))
        ) : (
          <>
        {[tabA, tabB].filter((sec): sec is NavSection => Boolean(sec)).map((sec) => (
          <MobileTab key={sec.id} href={sec.href} label={sec.label} icon={sec.icon} active={sec === activeSection} tour={undefined} />
        ))}
        <div className="flex-1 flex justify-center">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            aria-label={t("Create")}
            className="btn-go h-12 w-12 -mt-1 rounded-full grid place-items-center cursor-pointer"
          >
            <Plus className="h-6 w-6" strokeWidth={2.6} />
          </button>
        </div>
        {tabC && <MobileTab href={tabC.href} label={tabC.label} icon={tabC.icon} active={tabC === activeSection} />}
          </>
        )}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={cn(
            "flex-1 flex flex-col items-center gap-1 text-[11px] font-semibold leading-none tracking-[0.005em] cursor-pointer",
            !companyOnly && activeSection && ![tabA, tabB, tabC].includes(activeSection) ? "text-fg" : "text-rail-muted",
          )}
        >
          <MoreHorizontal className="h-[22px] w-[22px]" />
          {t("More")}
        </button>
      </nav>

      {/* Phone: Create sheet */}
      <Drawer.Root open={createOpen && isMobile} onOpenChange={(o) => !o && setCreateOpen(false)}>
        <Drawer.Portal>
          <Drawer.Overlay className="no-print fixed inset-0 z-50 bg-black/40" />
          <Drawer.Content aria-describedby={undefined} className="no-print glass-solid fixed inset-x-0 bottom-0 z-50 rounded-t-[32px] p-4 pb-8 outline-none">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line-strong" />
            <Drawer.Title className="px-2 pb-2 text-[17px] font-semibold tracking-[-0.025em]">{t("Create")}</Drawer.Title>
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
            <Drawer.Title className="px-2 pb-3 text-[17px] font-semibold tracking-[-0.025em]">{t("Everything")}</Drawer.Title>
            <div className="space-y-4">
              <InstallAppButton variant="card" />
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
                  authed={isAuthed}
                  user={navUser}
                  onNavigate={go}
                  onSignOut={() => {
                    setMoreOpen(false);
                    void quickSignOut();
                  }}
                  extra={
                    <>
                      <MenuRow icon={theme === "dark" ? Sun : Moon} label={theme === "dark" ? t("Light mode") : t("Dark mode")} onClick={toggle} />
                      <MenuRow
                        icon={HelpCircle}
                        label={t("App tour")}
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

      <CommandPalette startups={startups} activeSlug={activeSlug} navCtx={navCtx} open={paletteOpen} onOpenChange={setPaletteOpen} />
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

/** Screens whose address is /<area>/<company slug>. */
const COMPANY_PATHS = new Set(["startups", "founder", "books", "capital", "portal"]);

/** Placeholder slug used while the person has no cap table; links that carry it go to setup. */
const NO_STARTUP = "__no-company__";
function setupIfNoStartup(href: string): string {
  return href.includes(NO_STARTUP) ? "/onboarding" : href;
}

function buildSections(slug: string, ctx: NavContext | null): NavSection[] {
  // Other feature groups add pages through src/lib/nav-extra.ts instead of editing this file.
  if (ctx?.companyOnly) {
    // Employees and investors invited to one company see only their own screens ("member" entries).
    return baseSections(slug)
      .map((sec) => {
        const pages = extraPagesFor(sec.id as NavSectionId, slug, ctx);
        // One page (e.g. an investor's "Investments"): name the tab after it, not after the company section.
        return { ...sec, label: pages.length === 1 ? pages[0]!.label : sec.label, href: pages[0]?.href ?? sec.href, pages };
      })
      .filter((sec) => sec.pages.length > 0);
  }
  const all = baseSections(slug).map((sec) => ({ ...sec, pages: [...sec.pages, ...extraPagesFor(sec.id as NavSectionId, slug, ctx)] }))
    // Books has no pages of its own unless they are switched on for this company.
    .filter((sec) => sec.pages.length > 0);
  if (ctx?.orgKind === "practice") {
    // CA/CS firms: their own portal starts from Clients, then deadlines and filings across clients.
    // "Today" is a single company's view, so for a firm it is replaced by the client list.
    const today = all.find((sec) => sec.id === "today");
    const clients: NavSection = {
      id: "clients",
      label: "Clients",
      icon: Briefcase,
      href: "/practice",
      tour: "nav:/practice",
      pages: [
        { label: "Clients", href: "/practice", match: (p) => p === "/practice" || p.startsWith("/practice/") },
        ...(today?.pages.filter((pg) => pg.href !== "/dashboard") ?? []),
        { label: "Partner programme", href: "/partners/dashboard", match: exact("/partners/dashboard") },
      ],
    };
    const order = ["comply", "equity", "books", "docs", "capital", "people", "autopilot"];
    return [clients, ...order.map((id) => all.find((sec) => sec.id === id)).filter((sec): sec is NavSection => Boolean(sec))];
  }
  return all;
}

function baseSections(slug: string): NavSection[] {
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
      // Shown only when books are switched on: its pages come from nav-extra.
      id: "books",
      label: "Books",
      icon: BookOpen,
      href: `/books/${slug}`,
      pages: [],
    },
    {
      id: "people",
      label: "People",
      icon: Users,
      href: "/hr",
      tour: "nav:/hr",
      pages: [
        { label: "Team", href: "/hr", match: exact("/hr") },
        { label: "Contractors", href: "/contractors", match: exact("/contractors") },
      ],
    },
    {
      // Money as company secretaries see it: rounds, share capital, valuations. Bookkeeping lives in the accounting app.
      id: "capital",
      label: "Capital",
      icon: Landmark,
      href: `/capital/${slug}`,
      tour: "nav:capital",
      pages: [{ label: "Rounds & capital", href: `/capital/${slug}`, match: (p) => p.startsWith("/capital") }],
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

/**
 * The page title and, on wide screens, the section's pages as a pill bar beside it. When the pills don't fit next
 * to the title (e.g. Equity with five pages on a 1366-1440px laptop) they would be cut off and the title truncated,
 * so the bar steps aside and the header shows the pages on the row below instead (as at 1280px).
 * The hidden bar stays laid out, out of flow, so it can be measured again when the window grows.
 */
function SectionTitleBar({
  title,
  section,
  activePage,
  onFitChange,
}: {
  title: string;
  section: NavSection | null;
  activePage: NavPage | null;
  onFitChange: (fits: boolean) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLParagraphElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [fits, setFits] = useState(true);
  const hasPages = Boolean(section && section.pages.length > 1);
  const pagesKey = section?.pages.map((pg) => `${pg.href}:${pg.label}`).join("|") ?? "";

  useLayoutEffect(() => {
    const box = boxRef.current;
    const nav = navRef.current;
    const ttl = titleRef.current;
    if (!box || !nav || !ttl) {
      setFits(true);
      return;
    }
    const measure = () => {
      // Below the wide breakpoint the bar is display:none and the row below shows the pages anyway.
      if (getComputedStyle(nav).display === "none") return;
      const gap = 20; // gap-5
      setFits(ttl.scrollWidth + gap + nav.scrollWidth <= box.clientWidth + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [pagesKey, title, hasPages]);

  useEffect(() => onFitChange(fits), [fits, onFitChange]);

  return (
    <div ref={boxRef} className="relative min-w-0 flex-1 flex items-center gap-5">
      <p ref={titleRef} className="min-w-0 shrink text-[17px] font-semibold tracking-[-0.022em] leading-tight text-fg truncate">
        {title}
      </p>
      {section && hasPages && (
        // While stepped aside, the bar sits in a 0x0 clipped box: still measurable, but it can't widen the header.
        <div className={fits ? "contents" : "invisible absolute left-0 top-0 h-0 w-0 overflow-hidden"}>
          <nav
            ref={navRef}
            aria-label={`${section.label} pages`}
            aria-hidden={fits ? undefined : true}
            inert={!fits}
            className={cn(
              "glass hidden min-[1360px]:flex items-center gap-0.5 rounded-full p-1",
              fits ? "min-w-0 overflow-x-auto [scrollbar-width:none]" : "pointer-events-none w-max",
            )}
          >
            {section.pages.map((pg) => (
              <Link
                key={pg.href}
                href={pg.href}
                aria-current={pg === activePage ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium leading-none transition-colors duration-150 whitespace-nowrap",
                  pg === activePage ? "text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {pg === activePage && fits && (
                  <motion.span
                    layoutId="section-tab-active"
                    aria-hidden
                    className="absolute inset-0 rounded-full bg-surface-solid shadow-[inset_0_1px_0_var(--glass-edge),0_1px_3px_rgba(13,21,29,0.12)]"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.38 }}
                  />
                )}
                <span className="relative">{pg.label}</span>
              </Link>
            ))}
          </nav>
        </div>
      )}
    </div>
  );
}

function MobileTab({ href, label, icon: Icon, active }: { href: string; label: string; icon: LucideIcon; active: boolean; tour?: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex-1 flex flex-col items-center gap-1 py-1 text-[11px] font-semibold leading-none tracking-[0.005em] transition-colors duration-150",
        active ? "text-fg" : "text-rail-muted",
      )}
    >
      {active && (
        <motion.span
          layoutId="tab-active"
          aria-hidden
          className="absolute inset-x-1.5 -inset-y-1 rounded-[20px] bg-rail-raised shadow-[inset_0_1px_0_var(--glass-edge)]"
          transition={{ type: "spring", bounce: 0.2, duration: 0.4 }}
        />
      )}
      <Icon className={cn("relative h-[22px] w-[22px]", active ? "text-brand" : "")} strokeWidth={active ? 2.1 : 1.75} />
      <span className="relative">{label}</span>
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
  authed,
  onNavigate,
  onSignOut,
  extra,
}: {
  user: NavUser | null;
  authed: boolean;
  onNavigate: (href: string) => void;
  onSignOut: () => void;
  extra?: ReactNode;
}) {
  const { t, lang, setLang } = useLang();
  return (
    <div>
      {user && (
        <div className="px-2.5 pt-1.5 pb-2.5 mb-1 border-b border-line">
          <p className="text-[14px] font-bold text-fg truncate">{user.name}</p>
          <p className="text-xs text-fg-muted truncate">{user.email}</p>
        </div>
      )}
      <MenuRow icon={Settings} label={t("Account & security")} onClick={() => onNavigate("/account")} />
      <MenuRow icon={Users} label={t("Team & roles")} onClick={() => onNavigate("/settings/team")} />
      <MenuRow icon={CreditCard} label={t("Plan & billing")} onClick={() => onNavigate("/billing")} />
      <MenuRow icon={CalendarClock} label={t("All deadlines")} onClick={() => onNavigate("/calendar")} />
      <MenuRow icon={BookOpenCheck} label={t("Audit log")} onClick={() => onNavigate("/audit")} />
      <MenuRow icon={HelpCircle} label={t("Help & glossary")} onClick={() => onNavigate("/help")} />
      {extra}
      {/* Shown in its own script so a Hindi reader finds it even in English mode. */}
      <MenuRow icon={Languages} label={lang === "hi" ? "English" : "हिंदी (Hindi)"} onClick={() => setLang(lang === "hi" ? "en" : "hi")} />
      {user || authed ? (
        <MenuRow icon={LogOut} label={t("Sign out")} onClick={onSignOut} />
      ) : (
        <MenuRow icon={LogIn} label={t("Sign in")} onClick={() => onNavigate("/auth")} />
      )}
    </div>
  );
}
