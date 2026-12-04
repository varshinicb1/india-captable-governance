import { isClientPortalPath, isValidSlug } from "@/lib/client-portal/rules";
import { BRAND_COLORS, SITE } from "@/lib/site";

/**
 * Web app manifest for one client portal, so "Install app" / "Add to Home Screen" on /<firm>/<client>
 * opens that portal instead of the firm workspace. Public on purpose: it only echoes a well-formed
 * path back and never looks anything up, so it says nothing about which firms or clients exist.
 */
export function GET(req: Request) {
  const p = new URL(req.url).searchParams.get("p") ?? "";
  const parts = p.split("/").filter(Boolean).map((s) => s.toLowerCase());
  if (!isClientPortalPath(p) || parts.length !== 2 || !isValidSlug(parts[1]!)) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  const path = `/${parts[0]}/${parts[1]}`;
  return new Response(
    JSON.stringify({
      id: path,
      name: `Documents · ${SITE.name}`,
      short_name: "Documents",
      description: "Private documents shared by your CA/CS firm.",
      start_url: path,
      scope: path,
      display: "standalone",
      background_color: BRAND_COLORS.paper,
      theme_color: BRAND_COLORS.paper,
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    }),
    { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } },
  );
}
