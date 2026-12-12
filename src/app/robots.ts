import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

const PRIVATE = [
  "/api/", "/auth", "/share/", "/dashboard", "/automations", "/letterhead", "/studio", "/boardroom", "/calendar",
  "/hr", "/contractors", "/invoices", "/finance", "/capital", "/startups/", "/founder/", "/compliance", "/audit", "/portal", "/account", "/settings/",
  "/import", "/filings", "/oauth/", "/mcp", "/partners/dashboard",
  // "/me$", not "/me": a bare prefix would also hide /media/ (public images) from crawlers.
  "/practice", "/me$", "/investor", "/requests",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
