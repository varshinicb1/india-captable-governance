// Pure rules for the firm desktop app: which URLs stay in the window, which open in the browser,
// how deep links map to pages, and which notifications to show. No Electron imports, so it is unit-tested
// with `node --test` (desktop/test/policy.test.js).
"use strict";

const DEFAULT_ORIGIN = "https://stakethread.mldynamic.com";

/** First page a firm sees. */
const HOME_PATH = "/practice";

/** Sign-in page (the web app's own). */
const SIGN_IN_PATH = "/auth";

/**
 * Public marketing and legal pages. They open in the person's browser, never in the firm app.
 * "/" is special: the web app sends signed-out people there, so inside the app it becomes the sign-in page.
 */
const BROWSER_ONLY_PREFIXES = [
  "/pricing",
  "/contact",
  "/terms",
  "/privacy-policy",
  "/refund-policy",
  "/shipping-policy",
  "/cookie-policy",
  "/switch-from-pulley",
  "/status",
  "/desktop",
];

/**
 * Founder home ("Today"), which firm staff never see in the web menu either. Inside the app it goes to the
 * firm home. Client pages (/startups/<slug>, /founder/<slug>, /capital/<slug>) stay: firms work on them.
 */
const FOUNDER_ONLY_PREFIXES = ["/dashboard"];

/**
 * Payment and e-sign popups the web app opens (Razorpay checkout and bank pages behind it, Leegality signing).
 * A popup that starts on one of these hosts may move freely between https pages (banks' 3-D Secure pages
 * live on many hosts); the main window never leaves our origin.
 */
const FLOW_POPUP_HOSTS = ["api.razorpay.com", "checkout.razorpay.com", "razorpay.com", "app.leegality.com", "sandbox.leegality.com"];

/** Third-party sign-in pages refuse embedded windows (Google blocks them), so they open in the browser. */
const BLOCKED_EMBED_HOSTS = ["accounts.google.com"];

function matchesPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

/** Reads the app origin, allowing an override only for local development builds. */
function resolveOrigin(envValue, isPackaged) {
  if (!isPackaged && typeof envValue === "string" && envValue.trim()) {
    try {
      const u = new URL(envValue.trim());
      if (u.protocol === "https:" || (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"))) {
        return u.origin;
      }
    } catch {
      /* fall through to the default */
    }
  }
  return DEFAULT_ORIGIN;
}

/**
 * Decides what happens when the window tries to load `rawUrl`.
 * Returns one of:
 *   { action: "allow" }
 *   { action: "redirect", url }   load this app URL instead
 *   { action: "external", url }   open in the default browser (http/https/mailto/tel only)
 *   { action: "block" }           anything else (file:, javascript:, custom schemes, other hosts' frames)
 */
function classifyNavigation(rawUrl, origin) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return { action: "block" };
  }
  if (u.protocol === "about:" && u.href === "about:blank") return { action: "allow" };
  if (u.origin === origin) {
    const p = u.pathname;
    if (p === "/" || p === "") return { action: "redirect", url: origin + SIGN_IN_PATH };
    if (BROWSER_ONLY_PREFIXES.some((x) => matchesPrefix(p, x))) return { action: "external", url: u.href };
    if (FOUNDER_ONLY_PREFIXES.some((x) => matchesPrefix(p, x))) return { action: "redirect", url: origin + HOME_PATH };
    return { action: "allow" };
  }
  if (u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:" || u.protocol === "tel:") {
    return { action: "external", url: u.href };
  }
  return { action: "block" };
}

/** True when the host must not be embedded (sign-in providers). */
function isBlockedEmbedHost(rawUrl) {
  try {
    return BLOCKED_EMBED_HOSTS.includes(new URL(rawUrl).hostname);
  } catch {
    return false;
  }
}

/** True when a window.open target may open as an in-app popup for payment or signing. */
function isFlowPopup(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.protocol === "https:" && FLOW_POPUP_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Turns a deep link into an app URL, or null when it is not one of ours.
 * Accepted: stakethread://open/<path>?<query>  and  stakethread://<path> (e.g. stakethread://calendar).
 * Only a path is ever taken from the link: the host part can never change the origin.
 */
function deepLinkToUrl(link, origin) {
  if (typeof link !== "string" || !link.toLowerCase().startsWith("stakethread:")) return null;
  let u;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  let path = u.hostname === "open" || u.hostname === "" ? u.pathname : "/" + u.hostname + u.pathname;
  path = path.replace(/\/{2,}/g, "/");
  if (!path.startsWith("/")) path = "/" + path;
  if (path === "/") path = HOME_PATH;
  // Path characters only; anything odd sends the person home rather than to a crafted URL.
  if (!/^\/[A-Za-z0-9\-._~/%]*$/.test(path) || path.includes("..")) path = HOME_PATH;
  const target = new URL(path + u.search, origin);
  if (target.origin !== origin) return origin + HOME_PATH;
  const verdict = classifyNavigation(target.href, origin);
  if (verdict.action === "allow") return target.href;
  if (verdict.action === "redirect") return verdict.url;
  return origin + HOME_PATH;
}

/** Finds a stakethread:// link among process arguments (Windows/Linux pass deep links this way). */
function deepLinkFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  return argv.find((a) => typeof a === "string" && a.toLowerCase().startsWith("stakethread:")) ?? null;
}

/**
 * What the app should do about the signed-in account (from /api/auth/me).
 *   { state: "signed-out" }                    let the web sign-in page run
 *   { state: "firm" }                          the active organisation is a CA/CS practice
 *   { state: "switch", organisationId, name }  the person has a practice but another workspace is active
 *   { state: "not-firm" }                      no practice at all: this app is not for them
 */
function firmGate(me) {
  if (!me || me.authenticated !== true || !me.user) return { state: "signed-out" };
  if (me.activeOrganisation && me.activeOrganisation.kind === "practice") return { state: "firm" };
  const practice = Array.isArray(me.organisations) ? me.organisations.find((o) => o && o.kind === "practice") : null;
  if (practice) return { state: "switch", organisationId: String(practice.id), name: String(practice.name ?? "your firm") };
  return { state: "not-firm" };
}

/**
 * Picks notifications to show on the desktop: unread, not shown before, newest first, at most `max`.
 * `seen` is a Set of ids already shown (kept by the caller). On the very first poll (`firstRun`)
 * only overdue and due items are shown, so a fresh install doesn't replay the whole inbox.
 */
function pickNewNotifications(items, seen, { firstRun = false, max = 3 } = {}) {
  if (!Array.isArray(items)) return [];
  const fresh = items.filter(
    (n) => n && typeof n.id === "string" && !n.readAt && !seen.has(n.id) && (!firstRun || n.severity === "late" || n.severity === "due"),
  );
  // Overdue first, then due, then the rest; the server already sorts newest first inside each.
  const rank = { late: 0, due: 1, info: 2 };
  fresh.sort((a, b) => (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3));
  return fresh.slice(0, max);
}

/** Notification click target, kept on our origin. */
function notificationUrl(n, origin) {
  if (n && typeof n.url === "string" && n.url.startsWith("/") && !n.url.startsWith("//")) {
    const target = new URL(n.url, origin);
    if (target.origin === origin) {
      const verdict = classifyNavigation(target.href, origin);
      if (verdict.action === "allow") return target.href;
      if (verdict.action === "redirect") return verdict.url;
    }
  }
  return origin + "/calendar";
}

module.exports = {
  DEFAULT_ORIGIN,
  HOME_PATH,
  SIGN_IN_PATH,
  resolveOrigin,
  classifyNavigation,
  isBlockedEmbedHost,
  isFlowPopup,
  deepLinkToUrl,
  deepLinkFromArgv,
  firmGate,
  pickNewNotifications,
  notificationUrl,
};
