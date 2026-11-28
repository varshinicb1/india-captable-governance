import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/"] },
    sitemap: "https://india-captable-governance-978232153579.us-central1.run.app/sitemap.xml",
  };
}
