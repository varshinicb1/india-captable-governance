import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Sign-out and sign-in in the browser. Regression for the live report: sign-out took several clicks and
 * 10-15 seconds, and the next account to sign in on the same browser saw the previous account's investor view.
 */

class MemStorage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
  }
  keys() {
    return [...this.m.keys()].sort();
  }
}

async function load() {
  vi.resetModules();
  return import("./session-switch");
}

describe("signOut", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("many clicks send one logout request and one navigation", async () => {
    const { signOut } = await load();
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}", { status: 200 }));
    const navigate = vi.fn();
    const deps = { fetchImpl: fetchImpl as unknown as typeof fetch, navigate, storage: null, session: null };
    const runs = [signOut(deps), signOut(deps), signOut(deps), signOut(deps)];
    await Promise.all(runs);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]![0]).toBe("/api/auth/logout");
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/auth?signedOut=1");
  });

  it("leaves within the timeout even if the server or push service never answers", async () => {
    const { signOut, LOGOUT_TIMEOUT_MS } = await load();
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
    );
    const disablePush = vi.fn(() => new Promise<void>(() => {}));
    const navigate = vi.fn();
    const formPost = vi.fn();
    const done = signOut({ fetchImpl: fetchImpl as unknown as typeof fetch, disablePush, navigate, formPost, storage: null, session: null });
    await vi.advanceTimersByTimeAsync(LOGOUT_TIMEOUT_MS + 10);
    await done;
    // Unconfirmed: falls back to a form post that signs out as a page navigation.
    expect(formPost).toHaveBeenCalledWith("/api/auth/logout");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("a refused logout (429, 500) is not treated as signed out", async () => {
    const { signOut } = await load();
    const navigate = vi.fn();
    const formPost = vi.fn();
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}", { status: 429 }));
    await signOut({ fetchImpl: fetchImpl as unknown as typeof fetch, navigate, formPost, storage: null, session: null });
    expect(formPost).toHaveBeenCalledWith("/api/auth/logout");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("a slow push unsubscribe does not hold the logout request back", async () => {
    const { signOut } = await load();
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));
    const disablePush = vi.fn(() => new Promise<void>(() => {}));
    void signOut({ fetchImpl: fetchImpl as unknown as typeof fetch, disablePush, navigate: vi.fn(), storage: null, session: null });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("clears the account's local data but keeps device preferences", async () => {
    const { signOut } = await load();
    const storage = new MemStorage();
    storage.setItem("stakethread-theme", "dark");
    storage.setItem("stakethread-lang", "hi");
    storage.setItem("pwa-installed", "1");
    storage.setItem("stakethread.cert.signer", '{"name":"Previous User"}');
    storage.setItem("onboarding:setup-done", "1");
    const session = new MemStorage();
    session.setItem("dr:abc", "x");
    await signOut({ fetchImpl: (async () => new Response("{}")) as unknown as typeof fetch, navigate: vi.fn(), storage, session });
    expect(storage.keys()).toEqual(["onboarding:setup-done", "pwa-installed", "stakethread-lang", "stakethread-theme"]);
    expect(session.length).toBe(0);
  });

  it("sign out everywhere calls revoke-all", async () => {
    const { signOut } = await load();
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));
    await signOut({ everywhere: true, fetchImpl: fetchImpl as unknown as typeof fetch, navigate: vi.fn(), storage: null, session: null });
    expect(fetchImpl.mock.calls[0]![0]).toBe("/api/auth/revoke-all");
  });
});

describe("finishSignIn", () => {
  it("loads the destination with a full page load and refuses off-site targets", async () => {
    const { finishSignIn } = await load();
    const nav = vi.fn();
    finishSignIn("/dashboard", nav);
    finishSignIn("//evil.example", nav);
    finishSignIn("https://evil.example", nav);
    finishSignIn("/\\evil.example", nav);
    finishSignIn(undefined, nav);
    expect(nav.mock.calls.map((c) => c[0])).toEqual(["/dashboard", "/dashboard", "/dashboard", "/dashboard", "/dashboard"]);
  });
});

describe("other tabs", () => {
  it("a tab reloads only when the account behind the cookie differs from the one it shows", async () => {
    const { accountChanged } = await load();
    expect(accountChanged(undefined, "a@x.com")).toBe(false); // first look: nothing shown yet
    expect(accountChanged("a@x.com", "a@x.com")).toBe(false);
    expect(accountChanged("ivy@x.com", "cora@x.com")).toBe(true); // other tab switched account
    expect(accountChanged("ivy@x.com", null)).toBe(true); // other tab signed out, or session ended
    expect(accountChanged(null, "cora@x.com")).toBe(true); // other tab signed in
    expect(accountChanged(null, null)).toBe(false);
  });

  it("sign-out and sign-in tell the other tabs, not this one", async () => {
    const { signOut, finishSignIn, onAuthChangeElsewhere } = await load();
    const heard = vi.fn();
    const mine = vi.fn();
    // Another tab: its own channel object, outside this tab's announcements filter.
    const other = new BroadcastChannel("stakethread-auth");
    other.onmessage = () => heard();
    const stopMine = onAuthChangeElsewhere(mine);
    const stop = () => {
      other.close();
      stopMine();
    };
    await signOut({ fetchImpl: (async () => new Response("{}")) as unknown as typeof fetch, navigate: vi.fn(), storage: null, session: null });
    finishSignIn("/dashboard", vi.fn());
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(2));
    expect(mine).not.toHaveBeenCalled();
    stop();
  });
});

describe("leaving flag (no reload racing the sign-out navigation)", () => {
  it("is set while signing out and when finishing sign-in", async () => {
    const { isLeavingAccount, resetLeavingForTests, signOut: so, finishSignIn: fin } = await import("./session-switch");
    resetLeavingForTests();
    expect(isLeavingAccount()).toBe(false);
    const p = so({ fetchImpl: (async () => new Response("{}", { status: 200 })) as typeof fetch, navigate: () => {}, storage: null, session: null });
    expect(isLeavingAccount()).toBe(true);
    await p;
    resetLeavingForTests();
    fin("/dashboard", () => {});
    expect(isLeavingAccount()).toBe(true);
    resetLeavingForTests();
  });
});
