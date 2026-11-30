import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { TopNav } from "@/components/top-nav";
import { GuidedTour, type TourStep } from "@/components/brand/GuidedTour";
import { listStartups } from "@/lib/queries";

const SUTRA_TOUR_STEPS: TourStep[] = [
  {
    id: "overview",
    title: "Welcome to SutraLedger OS",
    description:
      "Your unified workspace for India & US entities — manage cap tables, letterheads, HR, legal documents, and treasury under one login.",
    pose: "wave",
    badge: "1 · Overview",
    route: "/dashboard",
  },
  {
    id: "automations",
    title: "Autonomous Company OS",
    description:
      "Execute zero-touch New-Hire Onboarding, US ↔ India Intercompany IP Transfer Pricing, Month-End Close, and Series A Diligence Auto-Fix in one click.",
    pose: "point",
    badge: "2 · Automations",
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
      "Issue GST & US invoices, settle partner commissions automatically, and track real-time Net Profit across mldynamic.com (INR) and vidyuthlabs.com (USD).",
    pose: "cheer",
    badge: "4 · Finance",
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
  title: "SutraLedger — India Cap-Table & Secretarial Governance | ML Dynamic Solutions",
  description:
    "Precision cap-table, dilution/waterfall modeling, and secretarial governance platform for Indian startups and CA/CS practices by ML Dynamic Solutions Private Limited.",
  icons: {
    icon: "/brand/logo.svg",
  },
  openGraph: {
    title: "SutraLedger — India Cap-Table & Secretarial Governance",
    description:
      "Multi-client cap-table ledgers, CCPS/iSAFE waterfalls, and Companies Act secretarial drafts by ML Dynamic Solutions Private Limited.",
    type: "website",
    siteName: "SutraLedger · ML Dynamic Solutions Private Limited",
  },
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const startups = await listStartups();
  const navItems = startups.map((s) => ({ slug: s.slug, name: s.name, stage: s.stage }));

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${jetBrainsMono.variable} ${newsreader.variable}`}
    >
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <TopNav startups={navItems}>{children}</TopNav>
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
