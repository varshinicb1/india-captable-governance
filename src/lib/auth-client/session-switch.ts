/**
 * Browser-side sign-in and sign-out.
 *
 * Both end with a full page load, never a client-side route change. A soft navigation keeps the React tree,
 * the Next.js router cache and any request still in flight from the previous account, so the next person to
 * sign in on the same browser could briefly (or, if an old response lands late, lastingly) see the previous
 * account's menu or portal. A full load throws all of that away and the server renders the new account fresh.
 */

/** Device preferences that are not about any account. Everything else in local storage is cleared on sign-out. */
const KEEP_LOCAL_KEYS = new Set(["stakethread-theme", "stakethread-lang", "pwa-install-dismissed-at", "pwa-installed"]);
/** Tour and setup progress hold no account data; keeping them stops the welcome tour reappearing after every sign-in. */
const KEEP_LOCAL_PREFIXES = ["onboarding:"];

/** Logout must never hang the button: give up waiting after this long and leave anyway. */
export const LOGOUT_TIMEOUT_MS = 6000;
/** Unsubscribing push talks to the browser's push service, which can be slow; don't let it hold sign-out. */
export const PUSH_TIMEOUT_MS = 1500;

let inFlight: Promise<void> | null = null;

const CHANNEL = "stakethread-auth";
/** Identifies this tab, so it ignores its own announcements (a BroadcastChannel delivers to other channel objects in the same tab too). */
const TAB_ID = Math.random().toString(36).slice(2);

/**
 * True once this tab has started leaving for another account (sign-out or sign-in in progress). Account checks
 * must not reload the page then: a reload raced the navigation to the sign-in page, reopened the old page
 * (/investor), bounced to /auth?next=/investor and so sent the next person who signed in to the investor view.
 */
let leaving = false;
export function isLeavingAccount(): boolean {
  return leaving;
}
/** Test hook. */
export function resetLeavingForTests() {
  leaving = false;
  inFlight = null;
}

/** Tell this site's other open tabs that the signed-in account changed (sign-in, sign-out, switch). */
export function announceAuthChange() {
  try {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(CHANNEL);
    ch.postMessage({ at: Date.now(), tab: TAB_ID });
    ch.close();
  } catch {}
}

/** Runs `cb` when another tab of this site signs in or out. Returns the unsubscribe. */
export function onAuthChangeElsewhere(cb: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e: MessageEvent) => {
    if ((e.data as { tab?: string } | null)?.tab === TAB_ID) return;
    cb();
  };
  return () => ch.close();
}

/**
 * Whether a tab must reload because the account on the cookie is not the one it is showing.
 * `shown` is undefined until the tab knows who it is showing; null means signed out.
 */
export function accountChanged(shown: string | null | undefined, now: string | null): boolean {
  return shown !== undefined && shown !== now;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([p, new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms))]);
}

/** Local-only data that could belong to the account that is signing out. */
export function clearAccountLocalData(storage: Pick<Storage, "length" | "key" | "removeItem"> | null, session?: Pick<Storage, "clear"> | null) {
  try {
    session?.clear();
  } catch {}
  if (!storage) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && !KEEP_LOCAL_KEYS.has(k) && !KEEP_LOCAL_PREFIXES.some((p) => k.startsWith(p))) keys.push(k);
    }
    keys.forEach((k) => storage.removeItem(k));
  } catch {}
}

export interface SignOutDeps {
  fetchImpl?: typeof fetch;
  disablePush?: () => Promise<void>;
  navigate?: (url: string) => void;
  storage?: Pick<Storage, "length" | "key" | "removeItem"> | null;
  session?: Pick<Storage, "clear"> | null;
  /** Ask the server to end every session of this user, not only this browser's. */
  everywhere?: boolean;
  to?: string;
  /** Fallback when the server didn't confirm: a native form post to logout (navigates the page). */
  formPost?: (url: string) => void;
}

/**
 * Signs out this browser. Safe to call many times: repeated clicks share one sign-out.
 * The server revokes the session and clears the cookie; we then reload onto the sign-in page.
 */
export function signOut(deps: SignOutDeps = {}): Promise<void> {
  if (inFlight) return inFlight;
  leaving = true;
  const doFetch = deps.fetchImpl ?? fetch;
  const navigate = deps.navigate ?? ((url: string) => window.location.replace(url));
  const storage = deps.storage !== undefined ? deps.storage : typeof window !== "undefined" ? window.localStorage : null;
  const session = deps.session !== undefined ? deps.session : typeof window !== "undefined" ? window.sessionStorage : null;
  const formPost =
    deps.formPost ??
    ((url: string) => {
      const f = document.createElement("form");
      f.method = "POST";
      f.action = url;
      document.body.appendChild(f);
      f.submit();
    });
  inFlight = (async () => {
    let confirmed = false;
    try {
      const push = deps.disablePush ? withTimeout(deps.disablePush().catch(() => {}), PUSH_TIMEOUT_MS) : Promise.resolve();
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = setTimeout(() => ctrl?.abort(), LOGOUT_TIMEOUT_MS);
      const logout = doFetch(deps.everywhere ? "/api/auth/revoke-all" : "/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal: ctrl?.signal,
      })
        .catch(() => null)
        .finally(() => clearTimeout(timer));
      const [, res] = await Promise.all([push, logout]);
      confirmed = Boolean(res?.ok);
    } finally {
      clearAccountLocalData(storage, session);
      announceAuthChange();
      // The server didn't confirm (network blip, error): sign out with a plain form post instead, which the
      // browser sends as a page navigation; the server ends the session and redirects to the sign-in page.
      // Never leave someone looking at a sign-in page while their session is still alive.
      if (confirmed || deps.everywhere) navigate(deps.to ?? "/auth?signedOut=1");
      else formPost("/api/auth/logout");
    }
  })();
  // A navigation that the browser cancels (rare) must not leave the button dead forever.
  inFlight.finally(() =>
    setTimeout(() => {
      inFlight = null;
      leaving = false;
    }, 3000),
  );
  return inFlight;
}

/** Only same-site paths, so a crafted ?next= can't send someone off-site after sign-in. */
export function safeDestination(dest: string | null | undefined, fallback = "/dashboard"): string {
  if (!dest || !dest.startsWith("/") || dest.startsWith("//") || dest.startsWith("/\\")) return fallback;
  return dest;
}

/** After a successful sign-in or sign-up: load the destination fresh, so nothing from the last account carries over. */
export function finishSignIn(dest: string | null | undefined, navigate: (url: string) => void = (u) => window.location.assign(u)) {
  leaving = true;
  announceAuthChange();
  navigate(safeDestination(dest));
}
