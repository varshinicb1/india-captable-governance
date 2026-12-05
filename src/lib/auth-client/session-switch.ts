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

/** Logout must never hang the button: give up waiting after this long and leave anyway. */
export const LOGOUT_TIMEOUT_MS = 6000;
/** Unsubscribing push talks to the browser's push service, which can be slow; don't let it hold sign-out. */
export const PUSH_TIMEOUT_MS = 1500;

let inFlight: Promise<void> | null = null;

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
      if (k && !KEEP_LOCAL_KEYS.has(k)) keys.push(k);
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
}

/**
 * Signs out this browser. Safe to call many times: repeated clicks share one sign-out.
 * The server revokes the session and clears the cookie; we then reload onto the sign-in page.
 */
export function signOut(deps: SignOutDeps = {}): Promise<void> {
  if (inFlight) return inFlight;
  const doFetch = deps.fetchImpl ?? fetch;
  const navigate = deps.navigate ?? ((url: string) => window.location.replace(url));
  const storage = deps.storage !== undefined ? deps.storage : typeof window !== "undefined" ? window.localStorage : null;
  const session = deps.session !== undefined ? deps.session : typeof window !== "undefined" ? window.sessionStorage : null;
  inFlight = (async () => {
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
      await Promise.all([push, logout]);
    } finally {
      clearAccountLocalData(storage, session);
      navigate(deps.to ?? "/auth?signedOut=1");
    }
  })();
  // A navigation that the browser cancels (rare) must not leave the button dead forever.
  inFlight.finally(() => setTimeout(() => (inFlight = null), 3000));
  return inFlight;
}

/** Only same-site paths, so a crafted ?next= can't send someone off-site after sign-in. */
export function safeDestination(dest: string | null | undefined, fallback = "/dashboard"): string {
  if (!dest || !dest.startsWith("/") || dest.startsWith("//") || dest.startsWith("/\\")) return fallback;
  return dest;
}

/** After a successful sign-in or sign-up: load the destination fresh, so nothing from the last account carries over. */
export function finishSignIn(dest: string | null | undefined, navigate: (url: string) => void = (u) => window.location.assign(u)) {
  navigate(safeDestination(dest));
}
