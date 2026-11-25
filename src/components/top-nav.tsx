"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Building2, Moon, Scale, Sun, UserRound } from "lucide-react";
import { useTheme } from "./theme-provider";
import { Badge, cn } from "./ui/primitives";

export interface NavStartupItem {
  slug: string;
  name: string;
  stage: string;
}

export function TopNav({ startups }: { startups: NavStartupItem[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggle } = useTheme();

  const isFounderView = pathname.startsWith("/founder");
  const isShareView = pathname.startsWith("/share");

  const activeSlug =
    startups.find((s) => pathname.includes(`/startups/${s.slug}`) || pathname.includes(`/founder/${s.slug}`))?.slug ??
    startups[0]?.slug ??
    "kaveri-agritech";

  if (isShareView) return null;

  return (
    <header className="glass-header sticky top-0 z-40 no-print">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-15 flex items-center justify-between gap-3">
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
                India Cap-Table &amp; Secretarial Governance
              </div>
            </div>
          </Link>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Segmented View Switcher: CA/CS Firm vs Founder View */}
          <nav
            aria-label="Workspace mode"
            className="inline-flex items-center rounded-full bg-zinc-200/75 dark:bg-zinc-900 p-0.5 border border-zinc-200/80 dark:border-zinc-800"
          >
            <Link
              href="/"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all",
                !isFounderView
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
              )}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>CA/CS Firm</span>
            </Link>
            <Link
              href={`/founder/${activeSlug}`}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all",
                isFounderView
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200",
              )}
            >
              <UserRound className="h-3.5 w-3.5" />
              <span>Founder View</span>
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
              className="hidden md:block max-w-52 truncate rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-[#0071e3] cursor-pointer"
            >
              {startups.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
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
  );
}
