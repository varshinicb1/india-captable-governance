import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { Inter, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { TopNav } from "@/components/top-nav";
import { GuidedTour, type TourStep } from "@/components/brand/GuidedTour";
import { listStartups } from "@/lib/queries";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/security/auth";

const SUTRA_TOUR_STEPS: TourStep[] = [
  {
    id: "overview",
    title: "Welcome to SutraLedger OS",
    description:
      "Your unified operating system for India & US entities — manage equity, corporate letterheads, HR, legal documents, and treasury under one login.",
    pose: "wave",
    badge: "1 · Overview",
    route: "/dashboard",
  },
  {
    id: "automations",
    title: "Autonomous Workflows",
    description:
      "Execute zero-touch New-Hire Onboarding, US ↔ India Intercompany IP Transfer Pricing, Month-End Close, and Series A Diligence Remediation in one click.",
    pose: "point",
    badge: "2 · Autopilot",
    route: "/automations",
  },
  {
    id: "studio",
    title: "Watermarked Document Studio",
    description:
      "22 India & US templates (Offer Letters, PAS-3, DGCL §141(f), IRS §83(b), POSH, NDA, MoU) stamped on your corporate letterhead with SHA-256 signing.",
    pose: "think",
    badge: "3 · Studio",
    route: "/studio",
  },
  {
    id: "finance",
    title: "Treasury, Invoicing & Commissions",
    description:
      "Issue GST & US invoices, settle partner commissions automatically, and track real-time Net Profit across your India (INR) and US (USD) entities.",
    pose: "cheer",
    badge: "4 · Treasury",
    route: "/finance",
  },
];

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-newsreader",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SutraLedger OS — Autonomous Multi-Entity Governance, Legal, HR & Treasury",
  description:
    "Run your India Private Limited and US Delaware C-Corp from one audited ledger: cap tables, watermarked legal templates, payroll, GST/US invoicing, and cross-border transfer pricing.",
  icons: {
    icon: "/brand/logo.svg",
  },
  openGraph: {
    title: "SutraLedger OS — India & US Company Operating System",
    description:
      "Cap tables, watermarked corporate letterheads, 22 IN & US compliance templates, HR payroll, and autonomous workflows by ML Dynamic Solutions Private Limited.",
    type: "website",
    siteName: "SutraLedger · ML Dynamic Solutions Private Limited",
  },
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [startups, cookieStore] = await Promise.all([listStartups(), cookies()]);
  const navItems = startups.map((s) => ({ slug: s.slug, name: s.name, stage: s.stage }));
  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const initialAuthenticated = Boolean(verifySessionToken(sessionToken));

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${jetBrainsMono.variable} ${newsreader.variable}`}
    >
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <TopNav startups={navItems} initialAuthenticated={initialAuthenticated}>
            {children}
          </TopNav>
          <GuidedTour
            appName="SutraLedger"
            storageKey="sutraledger:tour-seen:v2"
            steps={SUTRA_TOUR_STEPS}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
