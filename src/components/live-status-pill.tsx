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
    const es = new EventSource("/api/stream");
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
    return () => {
      es.close();
    };
  }, []);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={connected ? "Live SSE governance stream connected" : "Connecting to live stream…"}
        className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition cursor-pointer"
      >
        <span className="relative flex h-2 w-2">
          {connected && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          )}
          <span
            className={`relative inline-flex rounded-full h-2 w-2 ${connected ? "bg-emerald-500" : "bg-amber-400"}`}
          />
        </span>
        <span className="hidden lg:inline">{connected ? "Live" : "Sync"}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 rounded-2xl surface-card p-3.5 shadow-xl z-50 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-emerald-500" />
              Real-Time Event Stream (SSE)
            </span>
            <span className={`text-[10px] font-medium ${connected ? "text-emerald-600 dark:text-emerald-400" : "text-amber-500"}`}>
              {connected ? "Connected" : "Reconnecting"}
            </span>
          </div>
          {lastEvent ? (
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800 p-2.5 space-y-1">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">{lastEvent.summary}</p>
              <p className="text-[10px] text-zinc-500 font-mono">
                {lastEvent.type} · {new Date(lastEvent.ts).toLocaleTimeString("en-IN")}
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-zinc-500">
              Listening for live cap-table edits, draft sign-offs, and data-room link revocations (sanitized payloads only).
            </p>
          )}
        </div>
      )}
    </div>
  );
}
