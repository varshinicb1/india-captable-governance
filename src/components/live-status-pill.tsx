"use client";

import { useEffect, useState } from "react";
import { Radio } from "lucide-react";

interface LiveEvent {
  id: string;
  type: string;
  summary: string;
  ts: string;
}

export function LiveStatusPill() {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<LiveEvent | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // The live stream holds a connection open, and an open connection keeps the
    // server awake (and billed). Only stream while the tab is visible and
    // someone has used it in the last 15 minutes; reconnect when they return.
    const IDLE_MS = 15 * 60 * 1000;
    let es: EventSource | null = null;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const disconnect = () => {
      es?.close();
      es = null;
      setConnected(false);
    };

    const connect = () => {
      if (es || document.visibilityState !== "visible") return;
      es = new EventSource("/api/stream");
      es.onopen = () => setConnected(true);
      es.onerror = () => setConnected(false);
      es.addEventListener("governance", (e) => {
        try {
          const parsed = JSON.parse((e as MessageEvent).data) as LiveEvent;
          setConnected(true);
          if (parsed.type !== "connected") setLastEvent(parsed);
        } catch {
          // Ignore malformed frame
        }
      });
    };

    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(disconnect, IDLE_MS);
    };

    const onActivity = () => {
      resetIdle();
      connect();
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") onActivity();
      else disconnect();
    };

    const activityEvents = ["pointerdown", "keydown", "scroll"] as const;
    for (const ev of activityEvents) window.addEventListener(ev, onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    onActivity();

    return () => {
      for (const ev of activityEvents) window.removeEventListener(ev, onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
      if (idleTimer) clearTimeout(idleTimer);
      es?.close();
      es = null;
    };
  }, []);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={connected ? "Live SSE governance stream connected" : "Connecting to live stream…"}
        className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-[11px] font-medium text-[#52514c] dark:text-[#98a1ab] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition cursor-pointer"
      >
        <span className="relative flex h-2 w-2">
          {connected && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          )}
          <span className={`relative inline-flex rounded-full h-2 w-2 ${connected ? "bg-emerald-500" : "bg-amber-400"}`} />
        </span>
        <span>{connected ? "Live Stream" : "Syncing"}</span>
      </button>

      {open && (
        <div className="absolute bottom-9 left-0 w-64 rounded-xl surface-card p-3.5 shadow-xl z-50 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold flex items-center gap-1.5 text-[#141413] dark:text-[#f5f4f0]">
              <Radio className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#14b8a6]" />
              SSE Event Stream
            </span>
            <span className={`text-[10px] font-medium ${connected ? "text-emerald-600 dark:text-emerald-400" : "text-amber-500"}`}>
              {connected ? "Active" : "Reconnecting"}
            </span>
          </div>
          {lastEvent ? (
            <div className="rounded-lg bg-[#f4f2ed] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.07] p-2.5 space-y-1">
              <p className="font-medium text-[#141413] dark:text-[#f5f4f0]">{lastEvent.summary}</p>
              <p className="text-[10px] text-[#787670] font-num">
                {lastEvent.type} · {new Date(lastEvent.ts).toLocaleTimeString("en-IN")}
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-[#787670] leading-relaxed">
              Listening for live cap-table edits, draft sign-offs, and data-room revocations.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
