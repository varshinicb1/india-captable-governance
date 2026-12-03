"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Settings } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/components/ui/primitives";

interface Item {
  id: string;
  kind: string;
  title: string;
  body: string;
  url: string;
  severity: "late" | "due" | "info";
  createdAt: string;
  readAt: string | null;
}

const POLL_MS = 90_000;

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

const DOT: Record<Item["severity"], string> = { late: "bg-late", due: "bg-due", info: "bg-fg-faint" };

/**
 * Bell in the top bar: unread count, a glass panel with recent alerts, and a toast when a new one arrives
 * while the app is open. Polls only while the tab is visible, and refreshes when the service worker says a
 * push arrived.
 */
export function NotificationBell() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications?limit=30", { cache: "no-store" });
      if (!res.ok) return;
      const j = (await res.json()) as { items: Item[]; unread: number; popups: boolean };
      setItems(j.items);
      setUnread(j.unread);
      // Pop up only alerts that arrived after the first load, and only unread ones.
      if (seen.current && j.popups) {
        const fresh = j.items.filter((n) => !n.readAt && !seen.current!.has(n.id)).slice(0, 3);
        for (const n of fresh) {
          toast(n.title, {
            description: n.body || undefined,
            action: { label: "Open", onClick: () => router.push(n.url) },
            duration: n.severity === "late" ? 12_000 : 7_000,
          });
        }
      }
      seen.current = new Set(j.items.map((n) => n.id));
    } catch {
      /* offline: keep what we have */
    }
  }, [router]);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const id = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    const onSw = (e: MessageEvent) => {
      if ((e.data as { type?: string })?.type === "notifications:refresh") void load();
    };
    navigator.serviceWorker?.addEventListener("message", onSw);
    window.addEventListener("notifications:refresh", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      navigator.serviceWorker?.removeEventListener("message", onSw);
      window.removeEventListener("notifications:refresh", tick);
    };
  }, [load]);

  const markAll = async () => {
    setItems((xs) => xs.map((x) => (x.readAt ? x : { ...x, readAt: new Date().toISOString() })));
    setUnread(0);
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ all: true }),
    }).catch(() => {});
  };

  const openItem = async (n: Item) => {
    setOpen(false);
    if (!n.readAt) {
      setItems((xs) => xs.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
      setUnread((u) => Math.max(0, u - 1));
      void fetch("/api/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [n.id] }),
      }).catch(() => {});
    }
    router.push(n.url);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unread > 0 ? `Alerts, ${unread} unread` : "Alerts"}
        aria-expanded={open}
        className="glass relative inline-flex h-10 w-10 items-center justify-center rounded-full text-fg-muted hover:text-fg transition cursor-pointer"
      >
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && (
          <span
            className={cn(
              "absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full px-1 text-[10.5px] font-semibold leading-[18px] text-center tabular-nums",
              // Red only when something is actually late (money at stake); otherwise a calm ink badge.
              items.some((n) => !n.readAt && n.severity === "late") ? "bg-late text-white" : "bg-fg text-canvas",
            )}
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />
          <div
            role="dialog"
            aria-label="Alerts"
            className="popover-enter glass-solid origin-top-right fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-16 sm:top-12 z-50 sm:w-[380px] rounded-3xl p-2"
          >
            <div className="flex items-center justify-between px-3 pt-2 pb-2">
              <p className="text-[14px] font-semibold text-fg">Alerts</p>
              <div className="flex items-center gap-1">
                {unread > 0 && (
                  <button type="button" onClick={markAll} className="btn btn-secondary btn-sm">
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Alert settings"
                  onClick={() => {
                    setOpen(false);
                    router.push("/account#notifications");
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-fg-muted hover:text-fg hover:bg-surface-subtle cursor-pointer"
                >
                  <Settings className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              {items.length === 0 ? (
                <p className="px-3 py-8 text-center text-[13px] text-fg-muted">
                  No alerts yet. We&apos;ll remind you before every filing deadline.
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {items.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => void openItem(n)}
                        className={cn(
                          "w-full text-left flex gap-3 rounded-2xl px-3 py-2.5 hover:bg-surface-subtle cursor-pointer transition-colors",
                          !n.readAt && "bg-surface-subtle/60",
                        )}
                      >
                        <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.readAt ? "bg-line-strong" : DOT[n.severity])} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block text-[13px] leading-snug", n.readAt ? "text-fg-secondary" : "text-fg font-medium")}>{n.title}</span>
                          {n.body && <span className="block text-[12px] text-fg-muted mt-0.5 truncate">{n.body}</span>}
                          <span className="block text-[11px] text-fg-faint mt-0.5">{ago(n.createdAt)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
