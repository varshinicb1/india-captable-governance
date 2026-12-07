/** Browser-side helpers for web push. Safe to import anywhere; every function checks for support first. */

/** The Stakethread desktop app for firms (desktop/). It shows deadline alerts itself and is already "installed". */
export function isDesktopApp(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("StakethreadDesktop/");
}

export function pushSupported(): boolean {
  // Electron has no web push service; the desktop app polls and shows native alerts instead.
  return typeof window !== "undefined" && !isDesktopApp() && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** iPhone/iPad Safari only allows push once the app is installed to the Home Screen. */
export function needsInstallForPush(): boolean {
  if (typeof window === "undefined") return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && !isStandalone();
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (isDesktopApp()) return true;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const pad = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Linux";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${browser} on ${os}`;
}

/** Asks permission, subscribes this browser and registers it with the server. */
export async function enablePush(vapidPublicKey: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!pushSupported()) return { ok: false, error: "This browser can't receive push notifications." };
  if (needsInstallForPush()) return { ok: false, error: "On iPhone and iPad, add the app to your Home Screen first, then turn this on from there." };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { ok: false, error: "Notifications are blocked for this site in your browser settings." };
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidPublicKey) }));
  const res = await fetch("/api/notifications/push", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint, label: deviceLabel() }),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: j.error ?? "Couldn't turn on push notifications." };
  }
  return { ok: true };
}

/** Removes this browser's subscription, on the server (while still signed in) and in the browser. */
export async function disablePushOnThisDevice(): Promise<void> {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await fetch("/api/notifications/push", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => {});
  await sub.unsubscribe().catch(() => false);
}

export async function pushEnabledOnThisDevice(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return Boolean(await reg?.pushManager.getSubscription());
}
