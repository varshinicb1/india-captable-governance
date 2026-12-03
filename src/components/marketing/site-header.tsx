"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Menu, Moon, Sun, X } from "lucide-react";
import { BrandLockup } from "./brand";
import { useTheme } from "@/components/theme-provider";

const NAV = [
  { href: "/#product", label: "Product" },
  { href: "/#firms", label: "For CA & CS firms" },
  { href: "/#cross-border", label: "India + US" },
  { href: "/pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    const frame = requestAnimationFrame(onScroll);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Links close the sheet themselves; Escape closes it too, and page scroll is locked while it is open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
    <header
      className={`sticky top-0 z-50 transition-[background-color,border-color,box-shadow] duration-300 ${
        scrolled || open
          ? "border-b border-line bg-[color-mix(in_srgb,var(--bg-canvas)_88%,transparent)] backdrop-blur-md"
          : "border-b border-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <BrandLockup />

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-md px-3 py-2 text-[13.5px] font-medium transition-colors hover:text-fg ${
                pathname === item.href ? "text-fg" : "text-fg-secondary"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="hidden h-9 w-9 items-center justify-center rounded-md text-fg-secondary hover:bg-accent-soft hover:text-fg sm:inline-flex"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link
            href="/auth"
            className="hidden rounded-md px-3 py-2 text-[13.5px] font-medium text-fg-secondary hover:text-fg sm:inline-flex"
          >
            Sign in
          </Link>
          <Link href="/auth?mode=register" className="btn btn-primary btn-sm hidden sm:inline-flex">
            Start free
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-fg hover:bg-accent-soft lg:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

    </header>
      {open && (
        <div
          id="mobile-nav"
          className="overlay-enter fixed inset-x-0 top-16 bottom-0 z-40 overflow-y-auto border-t border-line bg-canvas lg:hidden"
        >
          <nav aria-label="Mobile" className="flex flex-col px-5 pt-4 pb-10">
            {NAV.map((item, i) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                style={{ animationDelay: `${i * 30}ms` }}
                className="mobile-nav-item flex items-center justify-between border-b border-line py-4 font-editorial text-[26px] text-fg"
              >
                {item.label}
                <ArrowRight className="h-4 w-4 text-fg-muted" />
              </Link>
            ))}
            <div className="mt-8 grid gap-3">
              <Link href="/auth?mode=register" className="btn btn-primary h-12 text-[15px]">
                Start free
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/auth" className="btn btn-secondary h-12 text-[15px]">
                Sign in
              </Link>
              <button type="button" onClick={toggle} className="btn h-11 text-fg-secondary">
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {theme === "dark" ? "Light theme" : "Dark theme"}
              </button>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
