import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { TopNav } from "@/components/top-nav";
import { listStartups } from "@/lib/queries";

export const metadata: Metadata = {
  title: "SutraLedger — India Cap-Table & Secretarial Governance",
  description:
    "Synthetic demo platform for Indian startups and CA/CS firms: Equity, CCPS, CCD, iSAFE, ESOP pools, round dilution, exit waterfalls, secretarial drafts, and watermarked data rooms.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const startups = await listStartups();
  const navItems = startups.map((s) => ({ slug: s.slug, name: s.name, stage: s.stage }));

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen flex flex-col antialiased">
        <ThemeProvider>
          <TopNav startups={navItems} />
          <main className="flex-1">{children}</main>
          <footer className="no-print border-t border-zinc-200/70 dark:border-zinc-800/70 mt-16 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400 px-4">
            <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-2">
              <p>
                <strong>Synthetic Demo Workspace</strong> · All companies, CIN placeholders, stakeholders, and figures are fictional.
              </p>
              <p>
                Not legal, tax, or secretarial advice · Mandatory qualified CA/CS/legal human review required before use.
              </p>
            </div>
          </footer>
        </ThemeProvider>
      </body>
    </html>
  );
}
