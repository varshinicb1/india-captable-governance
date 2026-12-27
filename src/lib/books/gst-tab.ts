"use client";

import { useSyncExternalStore } from "react";

/** Companies whose books came back without a GST number. Kept in this tab's memory only, so the menu can leave GST out. */
const without = new Set<string>();
const listeners = new Set<() => void>();

export function noteGstin(slug: string, registered: boolean): void {
  if (registered ? !without.delete(slug) : without.has(slug)) return;
  if (!registered) without.add(slug);
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Null until something is known to be without a number. */
export const useUnregistered = (slug: string): boolean => useSyncExternalStore(subscribe, () => without.has(slug), () => false);
