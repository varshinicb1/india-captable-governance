"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Building2, Briefcase, Check, Loader2, Sparkles, X } from "lucide-react";
import { OrbitMascot } from "./OrbitMascot";
import { resolveSteps, type TourKind, type TourStep } from "@/lib/onboarding/tours";
import { canAutoStartTour } from "@/lib/brand/public-routes";

export type { TourStep } from "@/lib/onboarding/tours";

interface GuidedTourProps {
  appName: string;
  /** Signed in at page load. The tour only starts on its own for signed-in users. */
  authenticated?: boolean;
}

interface SampleInfo {
  slug: string;
  name: string;
  opsCompanyId: string;
  stage: string;
}

interface SampleState {
  kind: string;
  samples: SampleInfo[];
  remaining: number;
}

type Phase = "closed" | "choose" | "preparing" | "touring";
type Rect = { top: number; left: number; width: number; height: number };

const SEEN_KEY = "onboarding:tour-seen:v4";
const PROGRESS_KEY = "onboarding:tour-progress:v4";
const PAD = 6;
const CARD_W = 400;

function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStore(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage blocked */
  }
}

function findTarget(selector?: string): HTMLElement | null {
  if (!selector) return null;
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  // Hidden (e.g. the desktop sidebar on a phone) means "no spotlight", not "point at nothing".
  if (r.width === 0 || r.height === 0) return null;
  return el;
}

const kindFromOrg = (orgKind: string): TourKind => (orgKind === "company" ? "founder" : "practice");

/**
 * First-run onboarding.
 *
 * 1. Ask whether the person runs a startup or is a CA/CS (pre-selected from the organisation type).
 * 2. Create their own sample company (or three sample clients) with random data, inside their organisation.
 * 3. Walk through a role-based tour on that sample: for founders, how an Indian company works and where
 *    each job lives; for CA/CS, how to run many clients.
 *
 * Skippable at every step, resumable, and replayable from the ? button (event "orbit:open-tour").
 */
export function GuidedTour({ appName, authenticated = false }: GuidedTourProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [phase, setPhase] = React.useState<Phase>("closed");
  const [kind, setKind] = React.useState<TourKind>("founder");
  const [sample, setSample] = React.useState<SampleState | null>(null);
  const [preparing, setPreparing] = React.useState<string>("");
  const [stepIdx, setStepIdx] = React.useState(0);
  const [rect, setRect] = React.useState<Rect | null>(null);
  const [viewport, setViewport] = React.useState({ w: 1280, h: 800 });
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const pushedFor = React.useRef<string | null>(null);

  const steps: TourStep[] = React.useMemo(() => {
    const primary = sample?.samples[0];
    return resolveSteps(kind, {
      app: appName,
      company: primary?.name ?? "your sample company",
      slug: primary?.slug ?? "",
      ops: primary?.opsCompanyId ?? "",
      clients: String(sample?.samples.length || 3),
    });
  }, [kind, sample, appName]);

  const current = steps[stepIdx] ?? steps[0]!;
  const isLast = stepIdx === steps.length - 1;
  const saved = React.useMemo(() => {
    if (phase !== "choose") return null;
    try {
      const p = JSON.parse(readStore(PROGRESS_KEY) ?? "null") as { kind: TourKind; step: number } | null;
      return p && p.step > 0 ? p : null;
    } catch {
      return null;
    }
  }, [phase]);

  const loadSample = React.useCallback(async (): Promise<SampleState | null> => {
    const res = await fetch("/api/onboarding/sample", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return null;
    const json = (await res.json()) as SampleState;
    setSample(json);
    return json;
  }, []);

  const openChooser = React.useCallback(async () => {
    // Employees and investors invited to one company have no organisation, so the startup / CA
    // tours and sample companies are not for them: never show the chooser.
    const me = (await fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)) as { organisations?: unknown[]; companies?: unknown[] } | null;
    if (me && (me.organisations?.length ?? 0) === 0 && (me.companies?.length ?? 0) > 0) {
      writeStore(SEEN_KEY, "1");
      return;
    }
    const s = sample ?? (await loadSample());
    if (!s) return;
    setKind(kindFromOrg(s.kind));
    setPhase("choose");
  }, [sample, loadSample]);

  // Auto-start once, on the first visit to an app page after sign-up; replay from the ? button.
  React.useEffect(() => {
    const onOpen = () => void openChooser();
    window.addEventListener("orbit:open-tour", onOpen);
    let timer: number | undefined;
    if (phase === "closed" && canAutoStartTour(pathname, authenticated) && !readStore(SEEN_KEY)) {
      timer = window.setTimeout(() => void openChooser(), 700);
    }
    return () => {
      window.removeEventListener("orbit:open-tour", onOpen);
      if (timer) window.clearTimeout(timer);
    };
    // Only re-check when the page changes; `phase` is read for the guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, openChooser, authenticated]);

  const close = React.useCallback(
    (markSeen = true) => {
      setPhase("closed");
      setRect(null);
      setConfirmRemove(false);
      if (markSeen) writeStore(SEEN_KEY, "done");
    },
    [],
  );

  const start = React.useCallback(
    async (chosen: TourKind, fromStep = 0) => {
      setKind(chosen);
      let s = sample ?? (await loadSample());
      if (!s) {
        toast.error("Sign in to start the tour.");
        return;
      }
      if (s.samples.length === 0 || s.remaining > 0) {
        setPhase("preparing");
        for (let i = 0; i < 4 && s && s.remaining > 0; i++) {
          setPreparing(s.samples.length === 0 ? "Creating your sample company…" : `Creating sample ${s.samples.length + 1}…`);
          const res = await fetch("/api/onboarding/sample", { method: "POST" }).catch(() => null);
          if (!res?.ok) break;
          s = (await res.json()) as SampleState;
          setSample(s);
        }
        if (!s || s.samples.length === 0) {
          toast.error("We couldn't create the sample company. Try again from the ? button.");
          close(false);
          return;
        }
        router.refresh();
      }
      writeStore(SEEN_KEY, "done");
      pushedFor.current = null;
      setStepIdx(fromStep);
      setPhase("touring");
    },
    [sample, loadSample, router, close],
  );

  const go = React.useCallback(
    (delta: number) =>
      setStepIdx((i) => {
        const next = Math.min(steps.length - 1, Math.max(0, i + delta));
        writeStore(PROGRESS_KEY, JSON.stringify({ kind, step: next }));
        return next;
      }),
    [steps.length, kind],
  );

  const finish = React.useCallback(() => {
    writeStore(PROGRESS_KEY, null);
    close(true);
  }, [close]);

  const removeSamples = React.useCallback(async () => {
    setRemoving(true);
    const res = await fetch("/api/onboarding/sample", { method: "DELETE" }).catch(() => null);
    setRemoving(false);
    if (!res?.ok) {
      toast.error("Couldn't remove the sample data. Try again.");
      return;
    }
    setSample(null);
    writeStore(PROGRESS_KEY, null);
    close(true);
    toast.success("Sample data removed. Your real companies are untouched.");
    router.push("/dashboard");
    router.refresh();
  }, [close, router]);

  // Open the step's screen (routes may carry a query string, so compare the full URL).
  React.useEffect(() => {
    if (phase !== "touring" || !current.route) return;
    const key = `${stepIdx}:${current.route}`;
    if (pushedFor.current === key) return;
    pushedFor.current = key;
    const here = window.location.pathname + window.location.search;
    if (here !== current.route) router.push(current.route);
  }, [phase, stepIdx, current.route, router]);

  // Measure the spotlight target (polls briefly while a route is loading).
  React.useEffect(() => {
    if (phase !== "touring") return;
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
        if (current.target && tries++ < 90) raf = requestAnimationFrame(measure);
      }
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
    };
  }, [phase, current, pathname]);

  React.useEffect(() => {
    if (phase === "closed") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
      if (phase !== "touring") return;
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, go, close]);

  React.useEffect(() => {
    const raf = requestAnimationFrame(() => setViewport({ w: window.innerWidth, h: window.innerHeight }));
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  if (phase === "closed") return null;
  const compact = viewport.w < 720;

  // ---------- Step 0: who are you? / creating the sample ----------
  if (phase === "choose" || phase === "preparing") {
    const options: { id: TourKind; icon: typeof Building2; title: string; body: string }[] = [
      {
        id: "founder",
        icon: Building2,
        title: "I run a startup",
        body: "Learn how a company works in India, and run yours yourself.",
      },
      {
        id: "practice",
        icon: Briefcase,
        title: "I'm a CA or CS",
        body: "Manage filings, registers and deadlines for many clients.",
      },
    ];
    return (
      <div className="fixed inset-0 z-[60] grid place-items-center p-3" aria-live="polite">
        <div className="overlay-enter absolute inset-0 bg-[rgba(20,18,14,0.5)]" />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Welcome to ${appName}`}
          className="dialog-enter tour-card relative w-full max-w-[480px] rounded-3xl"
        >
          <div className="flex items-start gap-4 p-6 pb-2">
            <OrbitMascot pose={phase === "preparing" ? "think" : "wave"} size={72} float={false} />
            <div className="min-w-0 flex-1 pt-1">
              <p className="text-xs font-medium text-fg-muted">Welcome to {appName}</p>
              <h2 className="mt-0.5 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-fg">
                {phase === "preparing" ? "Setting things up" : "Who are you here as?"}
              </h2>
            </div>
            {phase === "choose" && (
              <button
                type="button"
                onClick={() => close(true)}
                aria-label="Close"
                className="-mr-2 -mt-2 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:bg-surface-subtle hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {phase === "preparing" ? (
            <div className="px-6 pb-6 pt-2">
              <p className="flex items-center gap-2 text-sm text-fg-secondary">
                <Loader2 className="h-4 w-4 animate-spin text-brand" aria-hidden />
                {preparing}
              </p>
              <p className="mt-2 text-xs text-fg-muted">Random, made-up data, visible only to you. You can remove it any time.</p>
            </div>
          ) : (
            <>
              <div className="grid gap-2 px-6 pt-3" role="radiogroup" aria-label="Choose your tour">
                {options.map((o) => {
                  const selected = kind === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setKind(o.id)}
                      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors ${
                        selected ? "border-[var(--brand)] bg-surface-subtle" : "border-line hover:bg-surface-subtle"
                      }`}
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-subtle text-fg">
                        <o.icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold text-fg">{o.title}</span>
                        <span className="block text-[13px] leading-snug text-fg-muted">{o.body}</span>
                      </span>
                      <span
                        className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                          selected ? "border-[var(--brand)] bg-[var(--brand)] text-white" : "border-line"
                        }`}
                        aria-hidden
                      >
                        {selected && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="px-6 pt-3 text-xs text-fg-muted">
                {sample && sample.samples.length > 0
                  ? `Uses your sample data: ${sample.samples.map((s) => s.name.replace(" (Sample)", "")).join(", ")}.`
                  : kind === "founder"
                    ? "We'll create a sample company with random data, only for you, so you can try everything safely."
                    : "We'll create sample client companies with random data, only for you, so you can try everything safely."}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line px-6 py-4">
                <button type="button" onClick={() => close(true)} className="btn btn-sm mr-auto text-fg-muted hover:text-fg">
                  Skip for now
                </button>
                {saved && saved.kind === kind && (
                  <button type="button" onClick={() => void start(kind, saved.step)} className="btn btn-secondary btn-sm">
                    Resume step {saved.step + 1}
                  </button>
                )}
                <button type="button" onClick={() => void start(kind)} className="btn btn-primary btn-sm">
                  Start the tour
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---------- The tour ----------
  let cardX = (viewport.w - CARD_W) / 2;
  let cardY = Math.max(24, viewport.h / 2 - 220);
  if (rect && !compact) {
    const right = rect.left + rect.width + 16;
    cardX = right + CARD_W < viewport.w - 16 ? right : Math.max(16, rect.left - CARD_W - 16);
    cardY = Math.min(Math.max(16, rect.top - 40), Math.max(16, viewport.h - 470));
  }

  const progress = ((stepIdx + 1) / steps.length) * 100;

  return (
    <div className="fixed inset-0 z-[60]" aria-live="polite">
      {/* Dim layer. With a target, the spotlight's huge shadow does the dimming instead. */}
      <div
        className="overlay-enter absolute inset-0 bg-[rgba(20,18,14,0.5)]"
        style={{ opacity: rect ? 0 : 1, transition: "opacity 200ms var(--ease-out)" }}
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
        className={`dialog-enter tour-card absolute flex flex-col overflow-hidden rounded-3xl ${compact ? "inset-x-3 bottom-3" : "left-0 top-0"}`}
        style={
          compact
            ? { maxHeight: "72vh" }
            : {
                width: CARD_W,
                maxHeight: viewport.h - 32,
                transform: `translate(${cardX}px, ${cardY}px)`,
                transition: "transform 320ms var(--ease-in-out)",
              }
        }
      >
        <div className="h-1 w-full bg-[var(--border-hairline)]" aria-hidden>
          <div className="h-full bg-[var(--brand)] transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>

        <div className="flex items-start gap-3 p-5 pb-3">
          <OrbitMascot pose={current.pose} size={compact ? 52 : 64} float={false} />
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="text-xs font-medium text-fg-muted">
              {current.chapter} · {stepIdx + 1} of {steps.length}
            </p>
            <h2 className="mt-0.5 text-[20px] font-semibold leading-tight tracking-[-0.02em] text-fg">{current.title}</h2>
          </div>
          <button
            type="button"
            onClick={() => close(true)}
            aria-label="Close tour"
            className="-mr-1 -mt-1 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:bg-surface-subtle hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5">
          <p className="text-sm leading-relaxed text-fg-secondary">{current.description}</p>
          {current.points && current.points.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {current.points.map((pt) => (
                <li key={pt} className="flex gap-2.5 text-[13px] leading-snug text-fg">
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--marigold)]" aria-hidden />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          )}
          {current.app && (
            <p className="mt-3 flex gap-2 rounded-2xl bg-surface-subtle px-3 py-2.5 text-[13px] leading-snug text-fg">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden />
              <span>
                <span className="font-semibold">In {appName}: </span>
                {current.app}
              </span>
            </p>
          )}
          {isLast && (sample?.samples.length ?? 0) > 0 && (
            <div className="mt-4 rounded-2xl border border-line p-3">
              <p className="text-[13px] text-fg-secondary">Done exploring? Remove the sample data. Your real companies are never touched.</p>
              <button
                type="button"
                disabled={removing}
                onClick={() => (confirmRemove ? void removeSamples() : setConfirmRemove(true))}
                className="btn btn-secondary btn-sm mt-2"
              >
                {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {confirmRemove ? "Yes, remove sample data" : "Remove sample data"}
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
          {stepIdx === 0 ? (
            <button type="button" onClick={() => close(true)} className="btn btn-sm text-fg-muted hover:text-fg">
              Skip tour
            </button>
          ) : (
            <button type="button" onClick={() => go(-1)} className="btn btn-secondary btn-sm" aria-label="Previous step">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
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
  );
}
