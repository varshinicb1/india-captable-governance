"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { OrbitMascot, type OrbitPose } from "./OrbitMascot";

export interface TourStep {
  id: string;
  title: string;
  description: string;
  pose: OrbitPose;
  /** Navigate here before showing the step. */
  route?: string;
  /** CSS selector of the element to spotlight. Omit for a centred step. */
  target?: string;
  badge?: string;
}

interface GuidedTourProps {
  storageKey: string;
  appName: string;
  steps: TourStep[];
}

type Rect = { top: number; left: number; width: number; height: number };

const PAD = 6;
const CARD_W = 360;

function findTarget(selector?: string): HTMLElement | null {
  if (!selector) return null;
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  // Hidden (e.g. the desktop sidebar on a phone) means "no spotlight", not "point at nothing".
  if (r.width === 0 || r.height === 0) return null;
  return el;
}

/**
 * Onboarding tour. Orbit walks through the real screens, spotlighting the actual
 * navigation item for each area so people learn where things live, not just what exists.
 * The spotlight and card glide between targets with transform (ease-in-out: it's on-screen
 * movement); entering and leaving is a quick fade. Arrow keys and Esc work throughout.
 */
export function GuidedTour({ storageKey, appName, steps }: GuidedTourProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const [stepIdx, setStepIdx] = React.useState(0);
  const [rect, setRect] = React.useState<Rect | null>(null);
  const [viewport, setViewport] = React.useState({ w: 1280, h: 800 });

  const current = steps[stepIdx] ?? steps[0];
  const isLast = stepIdx === steps.length - 1;

  React.useEffect(() => {
    const onOpenTour = () => {
      setStepIdx(0);
      setOpen(true);
    };
    window.addEventListener("orbit:open-tour", onOpenTour);
    let timer: number | undefined;
    if (pathname === "/dashboard") {
      try {
        if (!localStorage.getItem(storageKey)) timer = window.setTimeout(() => setOpen(true), 700);
      } catch {
        /* storage blocked: skip auto-launch */
      }
    }
    return () => {
      window.removeEventListener("orbit:open-tour", onOpenTour);
      if (timer) window.clearTimeout(timer);
    };
  }, [pathname, storageKey]);

  const finish = React.useCallback(() => {
    setOpen(false);
    try {
      localStorage.setItem(storageKey, "done");
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  const go = React.useCallback(
    (delta: number) => setStepIdx((i) => Math.min(steps.length - 1, Math.max(0, i + delta))),
    [steps.length],
  );

  // Navigate to the step's screen.
  React.useEffect(() => {
    if (!open || !current?.route || pathname === current.route) return;
    router.push(current.route);
  }, [open, current, pathname, router]);

  // Measure the spotlight target (polls briefly while a route is loading).
  React.useEffect(() => {
    if (!open || !current) return;
    let raf = 0;
    let tries = 0;
    const measure = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const el = findTarget(current.target);
      if (el) {
        const r = el.getBoundingClientRect();
        setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
      } else {
        setRect(null);
        if (current.target && tries++ < 60) raf = requestAnimationFrame(measure);
      }
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
    };
  }, [open, current, pathname]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, go, finish]);

  if (!open || !current) return null;

  // Card placement: beside the target when there's room, otherwise centred.
  const compact = viewport.w < 720;
  let cardX = (viewport.w - CARD_W) / 2;
  let cardY = Math.max(24, viewport.h / 2 - 170);
  if (rect && !compact) {
    const right = rect.left + rect.width + 16;
    cardX = right + CARD_W < viewport.w - 16 ? right : Math.max(16, rect.left - CARD_W - 16);
    cardY = Math.min(Math.max(16, rect.top - 40), viewport.h - 340);
  }
  if (compact) {
    cardX = 12;
    cardY = viewport.h - 330;
  }

  return (
    <div className="fixed inset-0 z-[60]" aria-live="polite">
      {/* Dim layer. With a target, the spotlight's huge shadow does the dimming instead. */}
      <div
        className="overlay-enter absolute inset-0 bg-[rgba(20,18,14,0.5)]"
        style={{ opacity: rect ? 0 : 1, transition: "opacity 200ms var(--ease-out)" }}
        onClick={finish}
      />
      {rect && (
        <div
          className="pointer-events-none absolute left-0 top-0 rounded-xl ring-2 ring-[var(--marigold)]"
          style={{
            width: rect.width,
            height: rect.height,
            transform: `translate(${rect.left}px, ${rect.top}px)`,
            boxShadow: "0 0 0 9999px rgba(20,18,14,0.5)",
            transition: "transform 320ms var(--ease-in-out), width 320ms var(--ease-in-out), height 320ms var(--ease-in-out)",
          }}
        />
      )}

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${appName} tour, step ${stepIdx + 1} of ${steps.length}`}
        className="dialog-enter absolute left-0 top-0 rounded-2xl border border-line bg-surface shadow-[0_24px_64px_-16px_rgba(20,18,14,0.45)]"
        style={{
          width: compact ? viewport.w - 24 : CARD_W,
          transform: `translate(${cardX}px, ${cardY}px)`,
          transition: "transform 320ms var(--ease-in-out)",
        }}
      >
        <div className="flex items-start gap-4 p-5 pb-4">
          <OrbitMascot pose={current.pose} size={76} float={false} />
          <div className="min-w-0 flex-1 pt-1">
            <p className="text-xs font-medium text-fg-muted">
              {current.badge ?? `Step ${stepIdx + 1} of ${steps.length}`}
            </p>
            <h2 className="mt-0.5 font-editorial text-[22px] leading-tight text-fg">{current.title}</h2>
          </div>
          <button
            type="button"
            onClick={finish}
            aria-label="Close tour"
            className="-mr-1 -mt-1 inline-flex h-8 w-8 items-center justify-center rounded-full text-fg-muted hover:bg-surface-subtle hover:text-fg cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="px-5 text-sm leading-relaxed text-fg-secondary">{current.description}</p>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
          <div className="flex items-center gap-1.5" aria-hidden>
            {steps.map((s, i) => (
              <span
                key={s.id}
                className="h-1.5 rounded-full transition-[width,background-color] duration-200 ease-[var(--ease-out)]"
                style={{
                  width: i === stepIdx ? 18 : 6,
                  backgroundColor: i <= stepIdx ? "var(--brand)" : "var(--border-strong)",
                }}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {stepIdx === 0 ? (
              <button type="button" onClick={finish} className="btn btn-sm text-fg-muted hover:text-fg">
                Skip
              </button>
            ) : (
              <button type="button" onClick={() => go(-1)} className="btn btn-secondary btn-sm" aria-label="Previous step">
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            )}
            {isLast ? (
              <button type="button" onClick={finish} className="btn btn-primary btn-sm">
                Start working
              </button>
            ) : (
              <button type="button" onClick={() => go(1)} className="btn btn-primary btn-sm">
                {stepIdx === 0 ? "Show me around" : "Next"}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
