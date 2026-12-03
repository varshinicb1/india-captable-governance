import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { existsSync } from "node:fs";
import path from "node:path";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { TopNav } from "@/components/top-nav";
import { GuidedTour, type TourStep } from "@/components/brand/GuidedTour";
import { listStartups } from "@/lib/queries";
import { getPageSession, listAccessibleStartupIds } from "@/lib/access/server";
import { SITE, SITE_URL } from "@/lib/site";

const SUTRA_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Hi, I'm Orbit",
    description:
      "I'll show you around SutraLedger in under a minute: where your companies, people, money and paperwork live. Replay it any time from the ? button.",
    pose: "wave",
    badge: "Welcome",
    route: "/dashboard",
  },
  {
    id: "overview",
    title: "Today: just tap and go",
    description: "Everything that needs you, most urgent first. Each item has one button: file, collect, settle or sign.",
    pose: "point",
    route: "/dashboard",
    target: '[data-tour="nav:/dashboard"]',
  },
  {
    id: "studio",
    title: "Documents, on your letterhead",
    description: "Offer letters, board resolutions, NDAs and 20-odd India and US templates. Fill a few fields, sign, and it lands in the vault.",
    pose: "think",
    route: "/studio",
    target: '[data-tour="nav:/studio"]',
  },
  {
    id: "equity",
    title: "Cap table and rounds",
    description: "Who owns what, how a new round dilutes everyone, and what each holder gets at exit.",
    pose: "point",
    target: '[data-tour="nav:equity"]',
  },
  {
    id: "people",
    title: "People and payroll",
    description: "Add a hire, run payroll with PF, PT and TDS worked out, and issue payslips in one click.",
    pose: "wave",
    route: "/hr",
    target: '[data-tour="nav:/hr"]',
  },
  {
    id: "money",
    title: "Money in, money out",
    description: "Every pay-in and pay-out across your India and US entities, with commissions settled automatically.",
    pose: "point",
    route: "/finance",
    target: '[data-tour="nav:/finance"]',
  },
  {
    id: "compliance",
    title: "Stay on the right side of the law",
    description: "Deadlines, controls and an audit trail nobody can quietly edit. Drafts are always for a CA or CS to review.",
    pose: "think",
    route: "/compliance",
    target: '[data-tour="nav:/compliance"]',
  },
  {
    id: "search",
    title: "Type what you want",
    description: "Press ⌘K and type \"pay TDS\" or \"add hire\". It jumps straight there.",
    pose: "point",
    target: '[data-tour="search"]',
  },
  {
    id: "done",
    title: "You're all set",
    description: "That's the tour. I'll pop up when there's something worth knowing.",
    pose: "cheer",
    badge: "Done",
    route: "/dashboard",
  },
];

const body = Inter({
  subsets: ["latin"],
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
  title: { default: SITE.title, template: "%s · SutraLedger" },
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
  },
  twitter: {
    card: "summary_large_image",
    title: SITE.title,
    description: SITE.description,
  },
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
// On by default. The exports come from a free Rive workspace, so each artboard opens with a short
// Rive splash. Set RIVE_ENABLED=0 to fall back to the splash-free Lottie versions.
const RIVE_FILES: Record<string, string> = {
  orbit: "mascot/orbit.riv",
  loader: "rive/loader.riv",
  success: "rive/success.riv",
  empty: "rive/empty.riv",
  "theme-toggle": "rive/theme-toggle.riv",
  hero: "rive/hero.riv",
};
const AVAILABLE_RIVE = (process.env.RIVE_ENABLED !== "0" ? Object.entries(RIVE_FILES) : [])
  .filter(([, file]) => existsSync(path.join(process.cwd(), "public", file)))
  .map(([name]) => name)
  .join(" ");

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Navigation only lists companies the signed-in user can open; signed-out visitors see none.
  const access = await getPageSession().catch(() => null);
  const visibleIds = access ? await listAccessibleStartupIds(access.user.id) : new Set<string>();
  const startups = access ? (await listStartups()).filter((s) => visibleIds.has(s.id)) : [];
  const navItems = startups.map((s) => ({ slug: s.slug, name: s.name, stage: s.stage }));
  const initialAuthenticated = Boolean(access);

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${body.variable} ${jetBrainsMono.variable}`}
    >
      <body className="min-h-screen antialiased" data-rive={AVAILABLE_RIVE || undefined}>
        <ThemeProvider>
          <TopNav startups={navItems} initialAuthenticated={initialAuthenticated}>
            {children}
          </TopNav>
          <GuidedTour
            appName="SutraLedger"
            storageKey="sutraledger:tour-seen:v3"
            steps={SUTRA_TOUR_STEPS}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
