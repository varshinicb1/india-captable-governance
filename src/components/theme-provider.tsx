"use client";

import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { SuccessMark } from "@/components/brand/RiveAsset";

type Theme = "light" | "dark";

interface ThemeContextValue {
  theme: Theme;
  /** Pass the click event to have the new theme wipe in as a circle from the pointer. */
  toggle: (origin?: { clientX: number; clientY: number } | unknown) => void;
}

const STORAGE_KEY = "sutraledger-theme";
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): Theme {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "dark" || stored === "light") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getServerSnapshot(): Theme {
  return "light";
}

const ThemeContext = createContext<ThemeContextValue>({ theme: "light", toggle: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const toggle = (origin?: unknown) => {
    const next: Theme = theme === "light" ? "dark" : "light";
    const apply = () => {
      window.localStorage.setItem(STORAGE_KEY, next);
      document.documentElement.classList.toggle("dark", next === "dark");
      emitChange();
    };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!doc.startViewTransition || reduced) {
      apply();
      return;
    }
    // Reveal the new appearance as a circle growing from where the person clicked (or the centre).
    const o = origin as { clientX?: number; clientY?: number } | undefined;
    const x = typeof o?.clientX === "number" && o.clientX > 0 ? o.clientX : window.innerWidth / 2;
    const y = typeof o?.clientY === "number" && o.clientY > 0 ? o.clientY : window.innerHeight / 2;
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const root = document.documentElement.style;
    root.setProperty("--vt-x", `${x}px`);
    root.setProperty("--vt-y", `${y}px`);
    root.setProperty("--vt-r", `${r}px`);
    doc.startViewTransition(apply);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggle }}>
      <MotionConfig reducedMotion="user">
        {children}
        <Toaster
          position="bottom-right"
          closeButton
          theme={theme}
          icons={{ success: <SuccessMark size={18} /> }}
          toastOptions={{
            className: "font-sans !text-[13px] !rounded-xl !border-line !bg-surface !text-fg",
          }}
        />
      </MotionConfig>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
