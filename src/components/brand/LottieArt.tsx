"use client";

import * as React from "react";
import type { AnimationItem, LottiePlayer } from "lottie-web";

/**
 * Lottie animations from public/lottie/ (built by design/lottie/build.py). They are the free,
 * splash-free versions of the Rive scenes. The player is the "light" SVG build of lottie-web: no
 * eval, so the strict CSP holds. It loads lazily, once, on first use.
 */
export type LottieName =
  | "orbit"
  | "loader"
  | "success"
  | "theme-toggle"
  | "empty-documents"
  | "empty-people"
  | "empty-ledger"
  | "empty-search"
  | "hero";

let player: Promise<LottiePlayer> | null = null;
function loadPlayer() {
  player ??= import("lottie-web/build/player/lottie_light").then((m) => m.default);
  return player;
}

const dataCache = new Map<LottieName, Promise<unknown>>();
function loadData(name: LottieName) {
  let p = dataCache.get(name);
  if (!p) {
    p = fetch(`/lottie/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`lottie ${name}: ${r.status}`);
      return r.json();
    });
    p.catch(() => dataCache.delete(name));
    dataCache.set(name, p);
  }
  return p;
}

const reducedQuery = "(prefers-reduced-motion: reduce)";
function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(reducedQuery);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
export function usePrefersReducedMotion() {
  return React.useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(reducedQuery).matches,
    () => false,
  );
}

export interface LottieArtProps {
  name: LottieName;
  /** Pixels, or any CSS length such as "100%" to fill a sized parent. */
  width: number | string;
  height: number | string;
  /** Shown until the animation is ready, and kept if it fails to load. Match the size. */
  fallback?: React.ReactNode;
  loop?: boolean;
  autoplay?: boolean;
  /** Frame to hold when the user prefers reduced motion. */
  stillFrame?: number;
  /** Called once the animation is on screen, and again after it is rebuilt. */
  onReady?: (anim: AnimationItem, reducedMotion: boolean) => void;
  className?: string;
  ariaLabel?: string;
}

export function LottieArt({
  name,
  width,
  height,
  fallback = null,
  loop = true,
  autoplay = true,
  stillFrame = 0,
  onReady,
  className = "",
  ariaLabel,
}: LottieArtProps) {
  const box = React.useRef<HTMLDivElement>(null);
  const [ready, setReady] = React.useState(false);
  const reduced = usePrefersReducedMotion();
  const onReadyRef = React.useRef(onReady);
  React.useEffect(() => {
    onReadyRef.current = onReady;
  });

  React.useEffect(() => {
    let anim: AnimationItem | null = null;
    let cancelled = false;
    Promise.all([loadPlayer(), loadData(name)])
      .then(([lottie, data]) => {
        if (cancelled || !box.current) return;
        anim = lottie.loadAnimation({
          container: box.current,
          renderer: "svg",
          loop,
          autoplay: autoplay && !reduced,
          // lottie-web writes into the data it is given, so each instance gets its own copy
          animationData: structuredClone(data),
          rendererSettings: { preserveAspectRatio: "xMidYMid meet" },
        });
        anim.addEventListener("DOMLoaded", () => {
          if (cancelled || !anim) return;
          if (reduced) anim.goToAndStop(stillFrame, true);
          onReadyRef.current?.(anim, reduced);
          setReady(true);
        });
      })
      .catch(() => {
        /* keep the fallback */
      });
    return () => {
      cancelled = true;
      anim?.destroy();
      setReady(false);
    };
  }, [name, loop, autoplay, stillFrame, reduced]);

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width, height }}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      <div ref={box} className="absolute inset-0" style={{ visibility: ready ? "visible" : "hidden" }} />
      {!ready && fallback}
    </div>
  );
}

/** Frame ranges of the named markers in a Lottie file (used for Orbit's poses). */
export function markerSegments(anim: AnimationItem) {
  const markers = (anim as unknown as { animationData?: { markers?: { cm: string; tm: number; dr: number }[] } })
    .animationData?.markers ?? [];
  return Object.fromEntries(markers.map((m) => [m.cm, [m.tm, m.tm + m.dr] as [number, number]]));
}
