"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  FileCheck2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Moon,
  Scale,
  Search,
  ShieldCheck,
  Sun,
  UserRound,
} from "lucide-react";
import { useTheme } from "./theme-provider";
import { Badge, cn } from "./ui/primitives";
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

export function TopNav({ startups }: { startups: NavStartupItem[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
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

  const isFounderView = pathname.startsWith("/founder");
  const isShareView = pathname.startsWith("/share");

  const activeSlug =
    startups.find((s) => pathname.includes(`/startups/${s.slug}`) || pathname.includes(`/founder/${s.slug}`))?.slug ??
    startups[0]?.slug ??
    "kaveri-agritech";

  if (isShareView) return null;

  const navLinkClass = (active: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition",
      active
        ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-950"
        : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70",
    );

  const quickSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setNavUser(null);
    notifyAuthChanged();
    router.refresh();
  };

  return (
    <>
      <header className="glass-header sticky top-0 z-40 no-print">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-15 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2.5 group focus:outline-none">
              <div className="h-8 w-8 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center shadow-xs transition-transform group-hover:scale-[1.03]">
                <Scale className="h-4 w-4" />
              </div>
              <div className="leading-tight hidden sm:block">
                <div className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white flex items-center gap-2">
                  SutraLedger
                  <Badge tone="amber" className="text-[10px] py-0 px-2">
                    Synthetic Demo
                  </Badge>
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  India Cap-Table &amp; Governance
                </div>
              </div>
            </Link>

            <div className="hidden xl:flex items-center gap-1 pl-2 border-l border-zinc-200/80 dark:border-zinc-800/80">
              <Link href="/portal" className={navLinkClass(pathname === "/portal")}>
                <LayoutDashboard className="h-3.5 w-3.5" />
                Portal
              </Link>
              <Link href="/compliance" className={navLinkClass(pathname === "/compliance")}>
                <FileCheck2 className="h-3.5 w-3.5" />
                Compliance
              </Link>
              <Link href="/audit" className={navLinkClass(pathname === "/audit")}>
                <ShieldCheck className="h-3.5 w-3.5" />
                Audit
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Spotlight ⌘K Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open Spotlight command palette"
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900 px-2.5 py-1 text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <kbd className="rounded bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-mono text-zinc-500 dark:text-zinc-300">
                ⌘K
              </kbd>
            </button>

            <LiveStatusPill />

            {/* Segmented View Switcher: CA/CS Firm vs Founder View */}
            <nav
              aria-label="Workspace mode"
              className="hidden md:inline-flex items-center rounded-full bg-zinc-200/75 dark:bg-zinc-900 p-0.5 border border-zinc-200/80 dark:border-zinc-800"
            >
              <Link
                href="/"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all",
                  !isFounderView && pathname !== "/compliance" && pathname !== "/audit" && pathname !== "/auth" && pathname !== "/portal"
                    ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
                )}
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>CA/CS</span>
              </Link>
              <Link
                href={`/founder/${activeSlug}`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all",
                  isFounderView
                    ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
                )}
              >
                <UserRound className="h-3.5 w-3.5" />
                <span>Founder</span>
              </Link>
            </nav>

            {/* Startup Quick Switcher */}
            {startups.length > 0 && (
              <select
                aria-label="Switch startup client"
                value={activeSlug}
                onChange={(e) => {
                  const nextSlug = e.target.value;
                  router.push(isFounderView ? `/founder/${nextSlug}` : `/startups/${nextSlug}`);
                }}
                className="hidden 2xl:block max-w-44 truncate rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-[#0071e3] cursor-pointer"
              >
                {startups.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}

            {/* Account Pill: Sign In -> /auth OR User -> /portal + quick Sign Out */}
            {navUser ? (
              <div className="inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900 pl-1.5 pr-1 py-0.5">
                <Link
                  href="/portal"
                  className="inline-flex items-center gap-1.5 pr-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 hover:text-[#0071e3] dark:hover:text-[#2997ff] transition"
                >
                  {navUser.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={navUser.avatarUrl} alt={navUser.name} className="h-5 w-5 rounded-full object-cover" />
                  ) : (
                    <span className="h-5 w-5 rounded-full bg-[#0071e3] dark:bg-[#2997ff] text-white dark:text-zinc-950 flex items-center justify-center text-[10px] font-semibold">
                      {navUser.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="max-w-28 truncate hidden sm:inline">{navUser.name.split(" ")[0]}</span>
                </Link>
                <button
                  type="button"
                  onClick={quickSignOut}
                  aria-label="Sign out"
                  title="Sign out"
                  className="h-6 w-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-rose-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <Link
                href="/auth"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] dark:bg-[#2997ff] text-white dark:text-zinc-950 px-3 py-1.5 text-xs font-medium hover:opacity-90 transition whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </Link>
            )}

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggle}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="h-8 w-8 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition cursor-pointer"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </header>

      <CommandPalette startups={startups} activeSlug={activeSlug} open={paletteOpen} onOpenChange={setPaletteOpen} />
    </>
  );
}
