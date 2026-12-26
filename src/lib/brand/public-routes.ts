import { GUIDE_PATHS } from "@/lib/guides/paths";

/** Public information pages: shown to everyone, outside the signed-in app. */
export const PUBLIC_INFO_ROUTES: ReadonlySet<string> = new Set([
  "/pricing",
  "/terms",
  "/privacy-policy",
  "/refund-policy",
  "/shipping-policy",
  "/cookie-policy",
  "/contact",
  "/switch-from-pulley",
  "/help",
  "/status",
  "/desktop",
  "/partners",
  "/why-stakethread",
  ...Object.values(GUIDE_PATHS),
]);

/**
 * Pages where the guided tour may start on its own: signed-in app pages only. Never the public
 * site, sign-in, onboarding or shared data rooms, and never for a signed-out visitor (who would
 * only get a 401 from the sample-company API).
 */
export function canAutoStartTour(pathname: string, authenticated: boolean): boolean {
  if (!authenticated) return false;
  if (pathname === "/" || PUBLIC_INFO_ROUTES.has(pathname)) return false;
  return !["/auth", "/onboarding", "/share"].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
