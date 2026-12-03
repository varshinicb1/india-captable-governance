/*
 * Service worker: installable app, offline fallback and push alerts.
 *
 * Privacy first: it never caches pages or API responses (they hold company data and the device may be
 * shared). It caches only versioned static files (/_next/static, icons, fonts) and one offline page.
 * Pushes carry no data; on a push it asks /api/notifications (with the user's own session) what's new.
 */
const VERSION = "v1";
const STATIC_CACHE = `static-${VERSION}`;
// Cloudflare serves public/offline.html at /offline (it redirects the .html URL), so cache the final URL.
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/brand/logo.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  url.pathname.startsWith("/icons/") ||
  url.pathname.startsWith("/brand/") ||
  /\.(?:woff2?|ttf)$/.test(url.pathname);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    // Always the network; the offline page only when there is no connection.
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL).then((r) => r || Response.error())));
    return;
  }

  if (isStatic(url)) {
    // Versioned, immutable files: cache first.
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok && res.type === "basic") {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

async function latestUnread() {
  try {
    const res = await fetch("/api/notifications?limit=5", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return null;
    const j = await res.json();
    return (j.items || []).filter((n) => !n.readAt);
  } catch {
    return null;
  }
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      windows.forEach((w) => w.postMessage({ type: "notifications:refresh" }));
      const items = await latestUnread();
      const icon = "/icons/icon-192.png";
      const badge = "/icons/badge-72.png";
      if (!items || items.length === 0) {
        // Signed out on this device, or already read: say only that something is waiting.
        return self.registration.showNotification("You have new alerts", {
          body: "Open the app to see them.",
          icon,
          badge,
          tag: "alerts",
          data: { url: "/dashboard" },
        });
      }
      const top = items[0];
      return self.registration.showNotification(top.title, {
        body: items.length > 1 ? `${top.body ? `${top.body}\n` : ""}+${items.length - 1} more` : top.body || "",
        icon,
        badge,
        tag: "alerts",
        renotify: true,
        requireInteraction: top.severity === "late",
        data: { url: top.url || "/dashboard" },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || "/dashboard";
  // Only ever open pages of this app.
  const path = typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin && "focus" in w) {
          await w.focus();
          return w.navigate ? w.navigate(path) : undefined;
        }
      }
      return self.clients.openWindow(path);
    })(),
  );
});
