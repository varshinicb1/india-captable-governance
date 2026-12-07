// Requests the Worker turns away itself, before Next.js runs (saves CPU time on the free plan).

// Paths that only vulnerability scanners and bots ask for. None of them are app routes.
const SCANNER_PREFIX =
  /^\/(?:wp-[^/]*|wordpress|xmlrpc\.php|phpmyadmin|pma|cgi-bin|\.git|\.svn|\.hg|\.aws|\.ssh|\.vscode|\.idea|vendor\/phpunit|actuator|server-status|owa|autodiscover|boaform|HNAP1)(?:\/|$)/i;
const SCANNER_SUFFIX = /\.(?:php\d?|asp|aspx|jsp|cgi|env|ini|sql|bak|old|swp)$|\/\.DS_Store$|\/\.env(?:\.[\w-]+)?$/i;

export function isScannerPath(pathname: string): boolean {
  return SCANNER_PREFIX.test(pathname) || SCANNER_SUFFIX.test(pathname);
}

const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

export function isAllowedMethod(method: string): boolean {
  return ALLOWED_METHODS.has(method.toUpperCase());
}

/** Addresses the app used before (workers.dev, and sutraledger.mldynamic.com before the Stakethread rename). */
const LEGACY_HOSTS = new Set(["sutraledger.mldynamic.com"]);

export function isLegacyHost(hostname: string, canonical: string): boolean {
  if (!canonical || hostname === canonical) return false;
  return hostname.endsWith(".workers.dev") || LEGACY_HOSTS.has(hostname);
}

/**
 * Addresses people type or other sites link to that the app doesn't use. Each moves to the real page
 * so nobody lands on a 404 (e.g. /login, /signup, /privacy from a search result or an old email).
 */
const FRIENDLY_REDIRECTS: Record<string, string> = {
  "/login": "/auth",
  "/signin": "/auth",
  "/sign-in": "/auth",
  "/log-in": "/auth",
  "/signup": "/auth?mode=register",
  "/sign-up": "/auth?mode=register",
  "/register": "/auth?mode=register",
  "/forgot-password": "/auth?mode=forgot",
  "/reset-password": "/auth?mode=forgot",
  "/privacy": "/privacy-policy",
  "/refund": "/refund-policy",
  "/refunds": "/refund-policy",
  "/cancellation": "/refund-policy",
  "/cookies": "/cookie-policy",
  "/shipping": "/shipping-policy",
  "/tos": "/terms",
  "/terms-of-service": "/terms",
  "/grievance": "/contact#grievance",
  "/grievances": "/contact#grievance",
  "/support": "/help",
  "/security.txt": "/.well-known/security.txt",
};

/** Where a mistyped or legacy address should go, or null to serve it as is. */
export function friendlyRedirect(pathname: string): string | null {
  const key = pathname.length > 1 ? pathname.replace(/\/+$/, "").toLowerCase() : pathname;
  return FRIENDLY_REDIRECTS[key] ?? null;
}

/**
 * Short addresses of the desktop app's one-line installers. next.config.ts rewrites them too, but on Workers the
 * OpenNext router does not apply the rewrite to /install.sh, so the Worker maps them itself before Next.js runs.
 */
const INSTALL_SCRIPT_PATHS: Record<string, string> = {
  "/install.sh": "/api/desktop-install/unix",
  "/install/windows.ps1": "/api/desktop-install/windows",
};

/** The API path that serves an installer address, or null. */
export function installScriptPath(pathname: string): string | null {
  return INSTALL_SCRIPT_PATHS[pathname] ?? null;
}
