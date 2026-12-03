"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { HI } from "./hi";

export type Lang = "en" | "hi";
const KEY = "stakethread-lang";

interface LangValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Translates an English UI string; returns it unchanged when there is no translation. */
  t: (en: string) => string;
}

const LangContext = createContext<LangValue>({ lang: "en", setLang: () => {}, t: (s) => s });

export function LangProvider({ children }: { children: ReactNode }) {
  // English on the server and the first client render, so hydration always matches.
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    if (saved === "hi") {
      // Reading a saved preference after mount; a one-time sync from storage.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLangState("hi");
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === "hi" ? "hi" : "en";
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {}
  }, []);

  const value = useMemo<LangValue>(() => ({ lang, setLang, t: (s: string) => (lang === "hi" ? (HI[s] ?? s) : s) }), [lang, setLang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang(): LangValue {
  return useContext(LangContext);
}
