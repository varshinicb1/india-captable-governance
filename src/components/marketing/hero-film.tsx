"use client";

import * as React from "react";
import { Pause, Play } from "lucide-react";
import { FILM, FILM_CHAPTERS } from "./film-data";

/**
 * The hero's product film: a 22-second HyperFrames render (design/hyperframes/site-film) of the
 * whole product story, spreadsheet to ledger to rounds to papers to deadlines.
 *
 * Performance: the frame reserves its 6:5 box up front (no layout shift) and paints a poster
 * through CSS, so only the poster for the active theme downloads. The video itself loads after
 * the page is idle, only while the frame is on screen, never on Save-Data, and never for
 * prefers-reduced-motion (those visitors get the poster and a Play button).
 * Accessibility: chapter buttons jump to each scene and a pause control is always present
 * (WCAG 2.2.2), and the film is described by an off-screen transcript.
 */
export function HeroFilm() {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const [theme, setTheme] = React.useState<"light" | "dark" | null>(null);
  const [wanted, setWanted] = React.useState(false); // allowed to load the video at all
  const [playing, setPlaying] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const userPaused = React.useRef(false);

  // Follow the site's theme class (the app toggles .dark on <html>).
  React.useEffect(() => {
    const html = document.documentElement;
    const read = () => setTheme(html.classList.contains("dark") ? "dark" : "light");
    read();
    const mo = new MutationObserver(read);
    mo.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);

  // Decide whether to load the film automatically.
  React.useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (reduce || conn?.saveData) {
      userPaused.current = true;
      return;
    }
    const start = () => setWanted(true);
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(start, { timeout: 2500 });
    else setTimeout(start, 1200);
  }, []);

  // Play only while visible; save battery off screen.
  React.useEffect(() => {
    const el = frameRef.current;
    const v = videoRef.current;
    if (!el || !v || !wanted) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting && !userPaused.current) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [wanted, theme]);

  const src = theme ? FILM.sources[theme] : null;

  const toggle = () => {
    const v = videoRef.current;
    if (!wanted) {
      userPaused.current = false;
      setWanted(true);
      return;
    }
    if (!v) return;
    if (v.paused) {
      userPaused.current = false;
      v.play().catch(() => {});
    } else {
      userPaused.current = true;
      v.pause();
    }
  };

  const jump = (t: number) => {
    userPaused.current = false;
    if (!wanted) setWanted(true);
    const v = videoRef.current;
    if (v) {
      v.currentTime = t + 0.05;
      v.play().catch(() => {});
    } else {
      setTime(t);
    }
  };

  const active = FILM_CHAPTERS.reduce((acc, c, i) => (time >= c.start ? i : acc), 0);

  return (
    <figure className="hero-film relative mx-auto w-full max-w-[600px]">
      <div
        ref={frameRef}
        className="hero-film-frame glass-solid relative aspect-[6/5] w-full overflow-hidden rounded-[28px] border border-line"
        data-theme-poster={theme ?? "light"}
      >
        {wanted && src && (
          <video
            ref={videoRef}
            key={theme ?? "light"}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${ready ? "opacity-100" : "opacity-0"}`}
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden
            tabIndex={-1}
            onPlaying={() => {
              setReady(true);
              setPlaying(true);
            }}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onLoadedData={(e) => {
              if (time > 0) e.currentTarget.currentTime = time;
            }}
          >
            <source src={src.mp4} type="video/mp4" />
          </video>
        )}
        <button
          type="button"
          onClick={toggle}
          className="hero-film-toggle absolute right-3 bottom-3 flex h-10 w-10 items-center justify-center rounded-full"
          aria-label={playing ? "Pause the product film" : "Play the product film"}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-[1px]" />}
        </button>
      </div>

      <ol className="mt-3 grid grid-cols-5 gap-1.5" aria-label="Film chapters">
        {FILM_CHAPTERS.map((c, i) => {
          const end = FILM_CHAPTERS[i + 1]?.start ?? FILM.duration;
          const pct = i < active ? 100 : i > active ? 0 : Math.min(100, ((time - c.start) / (end - c.start)) * 100);
          return (
            <li key={c.label}>
              <button
                type="button"
                onClick={() => jump(c.start)}
                className={`hero-film-chapter w-full text-left ${i === active && (playing || time > 0) ? "is-active" : ""}`}
                // The accessible name starts with the visible label (WCAG 2.5.3, label in name).
                aria-label={`${c.label}: play chapter ${i + 1}, ${c.title}`}
              >
                <span className="hero-film-track">
                  <span style={{ width: `${playing || time > 0 ? pct : 0}%` }} />
                </span>
                <span className="mt-1.5 block truncate text-[11.5px] font-medium text-fg-muted">{c.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <figcaption className="sr-only">
        {FILM.description}
      </figcaption>
    </figure>
  );
}
