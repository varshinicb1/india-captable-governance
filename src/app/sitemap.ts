import type { MetadataRoute } from "next";
import { GUIDE_PATHS } from "@/lib/guides/paths";
import { SITE_URL } from "@/lib/site";

// Only pages a visitor can open without signing in. Workspace routes redirect to /auth, so listing them wastes crawl budget.
const PUBLIC_ROUTES: Array<{ path: string; priority: number; changeFrequency: "weekly" | "monthly" | "yearly" }> = [
  { path: "", priority: 1, changeFrequency: "weekly" },
  { path: "/pricing", priority: 0.9, changeFrequency: "weekly" },
  { path: "/contact", priority: 0.5, changeFrequency: "monthly" },
  { path: "/switch-from-pulley", priority: 0.7, changeFrequency: "monthly" },
  { path: "/help", priority: 0.6, changeFrequency: "monthly" },
  { path: "/why-stakethread", priority: 0.7, changeFrequency: "monthly" },
  ...Object.values(GUIDE_PATHS).map((path) => ({ path, priority: 0.8, changeFrequency: "monthly" as const })),
  { path: "/partners", priority: 0.6, changeFrequency: "monthly" },
  { path: "/desktop", priority: 0.5, changeFrequency: "monthly" },
  { path: "/terms", priority: 0.3, changeFrequency: "yearly" },
  { path: "/privacy-policy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/refund-policy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/shipping-policy", priority: 0.2, changeFrequency: "yearly" },
  { path: "/cookie-policy", priority: 0.2, changeFrequency: "yearly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return PUBLIC_ROUTES.map(({ path, priority, changeFrequency }) => ({
    url: `${SITE_URL}${path}`,
    lastModified,
    changeFrequency,
    priority,
  }));
}
