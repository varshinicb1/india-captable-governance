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
    title: "Welcome to SutraLedger",
    description:
      "Manage multi-client Indian startup cap tables, CCPS/iSAFE instruments, and governance workflows from one precision ledger.",
    pose: "wave",
    badge: "1 · Practice",
    route: "/",
  },
  {
    id: "captable",
    title: "Live Dilution & Exit Waterfalls",
    description:
      "Open any client entity to model pre/post-round dilution, liquidation preferences, and interactive ₹ Cr exit waterfalls.",
    pose: "point",
    badge: "2 · Cap Table",
    route: "/startups/kaveri-agritech",
  },
  {
    id: "founder",
    title: "Founder View & Watermarked Rooms",
    description:
      "Switch to Founder View for equity clarity, ESOP vesting schedules, and revocable investor diligence rooms.",
    pose: "think",
    badge: "3 · Founder View",
    route: "/founder/kaveri-agritech",
  },
  {
    id: "portal",
    title: "Portal, Compliance & Audit Chain",
    description:
      "Sign in with Google or Demo Sandbox in your Portal to manage MCA secretarial checklists and verify SHA-256 audit logs.",
    pose: "cheer",
    badge: "4 · Portal",
    route: "/portal",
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
            storageKey="sutraledger:tour-seen:v1"
            steps={SUTRA_TOUR_STEPS}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
