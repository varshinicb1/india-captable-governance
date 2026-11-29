import type { MetadataRoute } from "next";

const BASE = "https://india-captable-governance-978232153579.us-central1.run.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    "",
    "/letterhead",
    "/studio",
    "/boardroom",
    "/calendar",
    "/hr",
    "/contractors",
    "/invoices",
    "/finance",
    "/pricing",
    "/compliance",
    "/audit",
    "/auth",
    "/portal",
  ].map((route) => ({
    url: `${BASE}${route}`,
    lastModified: new Date(),
    changeFrequency: route === "" || route === "/pricing" ? "daily" : "weekly",
    priority: route === "" ? 1 : route === "/pricing" ? 0.9 : 0.7,
  }));
}
