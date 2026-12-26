import type { Metadata, Viewport } from "next";
import type { NavContext } from "@/lib/nav-extra";
import { pickActiveFirmId } from "@/lib/access/accounts";
import type { ReactNode } from "react";
import { existsSync } from "node:fs";
import path from "node:path";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { TopNav } from "@/components/top-nav";
import { GuidedTour } from "@/components/brand/GuidedTour";
import { availableRiveNames } from "@/lib/brand/rive-files";
import { PwaClient } from "@/components/pwa/pwa-client";
import { ErrorReporter } from "@/components/pwa/error-reporter";
import { LangProvider } from "@/lib/i18n/lang";
import { listBooksAccess } from "@/lib/books/access";
import { listStartups } from "@/lib/queries";
import { getPageSession, listAccessibleStartupIds } from "@/lib/access/server";
import { SITE, SITE_URL } from "@/lib/site";

const body = Inter({
  subsets: ["latin"],
  // Optical size axis: Inter switches to its tighter "Display" cut at headline sizes, like SF Pro does
  axes: ["opsz"],
  variable: "--font-body",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE.title, template: "%s · Stakethread" },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: [...SITE.keywords],
  authors: [{ name: SITE.legalName }],
  creator: SITE.legalName,
  publisher: SITE.legalName,
  category: "business software",
  formatDetection: { telephone: false, email: false, address: false },
  openGraph: {
    type: "website",
    siteName: SITE.name,
    locale: SITE.locale,
    url: "/",
    title: SITE.title,
    description: SITE.description,
    // A static file, not app/opengraph-image.png: that becomes a route with the PNG inlined twice in the Worker.
    images: [{ url: "/og/stakethread-card.png", width: 1200, height: 630, alt: "Stakethread: who owns your company, and the paperwork that proves it." }],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE.title,
    description: SITE.description,
    images: ["/og/stakethread-card.png"],
  },
  appleWebApp: { capable: true, title: SITE.name, statusBarStyle: "default" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#13120f" },
  ],
  colorScheme: "light dark",
};

export const dynamic = "force-dynamic";

// Rive files are optional: each UI element upgrades from its static fallback as soon as its
// .riv is added to /public. Listed on <body data-rive> so the client never requests a missing file.
// Off unless RIVE_ENABLED=1: the exports come from a free Rive workspace, so each artboard opens
// with a Rive splash. Off, every element plays its splash-free Lottie or animated SVG version.
const RIVE_FILES: Record<string, string> = {
  orbit: "mascot/orbit.riv",
  dhaagu: "mascot/dhaagu.riv",
  loader: "rive/loader.riv",
  success: "rive/success.riv",
  empty: "rive/empty.riv",
  "theme-toggle": "rive/theme-toggle.riv",
  hero: "rive/hero.riv",
};
const AVAILABLE_RIVE = availableRiveNames(RIVE_FILES, process.env.RIVE_ENABLED, (file) =>
  existsSync(path.join(process.cwd(), "public", file)),
);

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Navigation only lists companies the signed-in user can open; signed-out visitors see none.
  const access = await getPageSession().catch(() => null);
  const visibleIds = access ? await listAccessibleStartupIds(access.user.id) : new Set<string>();
  const startups = access ? await listStartups([...visibleIds]) : [];
  const navItems = startups.map((s) => ({ slug: s.slug, name: s.name, stage: s.stage }));
  const books = access ? (await listBooksAccess(access.user.id).catch(() => [])).map((b) => b.slug) : [];
  const initialAuthenticated = Boolean(access);
  // Same shape the nav later reads from /api/auth/me, so each portal renders its own menu from the first paint.
  const initialNavCtx: NavContext | null = access
    ? (() => {
        const orgs = access.memberships.orgs;
        const companies = access.memberships.companies;
        const roles = companies.map((c) => c.role as string);
        return {
          orgKind: orgs.find((o) => o.firmId === pickActiveFirmId(access.user, access.memberships))?.firmKind ?? null,
          hasCompany: companies.length > 0,
          companyOnly: orgs.length === 0 && (companies.length > 0 || access.user.role === "investor"),
          investor: access.user.role === "investor" || roles.includes("investor"),
          holder: roles.includes("employee"),
          books,
        };
      })()
    : null;

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${body.variable} ${jetBrainsMono.variable}`}
    >
      <head>
        {/* Apply the saved theme before first paint, so dark mode never flashes white */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("stakethread-theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";if(t==="dark")document.documentElement.classList.add("dark")}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-screen antialiased" data-rive={AVAILABLE_RIVE || undefined}>
        <ThemeProvider>
          <LangProvider>
            <TopNav startups={navItems} initialAuthenticated={initialAuthenticated} initialNavCtx={initialNavCtx}>
              {children}
            </TopNav>
            <GuidedTour appName={SITE.name} authenticated={initialAuthenticated} />
            <PwaClient authenticated={initialAuthenticated} />
            <ErrorReporter />
          </LangProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
