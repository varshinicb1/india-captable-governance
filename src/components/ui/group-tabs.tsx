"use client";

import type { TabGroup } from "@/lib/tab-groups";
import { cn } from "./primitives";

/** Up to five tabs in one row that never scrolls, and the open tab's screens as plain links under it. */
export function GroupTabs({ label, groups, value, onChange, notes = {} }: { label: string; groups: TabGroup[]; value: string; onChange: (id: string) => void; notes?: Record<string, string | undefined> }) {
  const open = groups.find((g) => g.tabs.some((t) => t.id === value)) ?? groups[0];
  return (
    <nav aria-label={label} className="no-print space-y-1">
      <div className="flex border-b border-line">
        {groups.map((g) => (
          <button
            key={g.label}
            type="button"
            aria-current={g === open ? "true" : undefined}
            onClick={() => g !== open && onChange(g.tabs[0]!.id)}
            className={cn(
              "-mb-px min-h-11 min-w-0 flex-1 border-b-2 px-1 text-[13px] font-medium sm:flex-none sm:px-4 sm:text-[14px] cursor-pointer",
              g === open ? "border-brand text-fg" : "border-transparent text-fg-muted hover:text-fg",
            )}
          >
            {g.label}
          </button>
        ))}
      </div>
      {open && open.tabs.length > 1 && (
        <div className="flex flex-wrap gap-x-5">
          {open.tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              data-tour={`tab:${t.id}`}
              aria-current={t.id === value ? "page" : undefined}
              onClick={() => onChange(t.id)}
              className={cn("min-h-11 text-[14px] cursor-pointer", t.id === value ? "font-semibold text-fg" : "text-fg-muted hover:text-fg")}
            >
              {t.label}
              {notes[t.id] && <span className="font-normal text-fg-muted"> · {notes[t.id]}</span>}
            </button>
          ))}
        </div>
      )}
    </nav>
  );
}
