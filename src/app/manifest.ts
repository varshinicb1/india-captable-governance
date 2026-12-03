import type { MetadataRoute } from "next";
import { BRAND_COLORS, SITE } from "@/lib/site";

/** Web app manifest: makes the app installable (Chrome, Edge, Android, iOS Home Screen, macOS dock). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: SITE.name,
    short_name: SITE.name,
    description: SITE.tagline,
    start_url: "/dashboard?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: BRAND_COLORS.paper,
    theme_color: BRAND_COLORS.paper,
    categories: ["business", "finance", "productivity"],
    lang: "en-IN",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      { name: "Today", url: "/dashboard", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Deadlines", url: "/calendar", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Filing queue", url: "/filings", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
