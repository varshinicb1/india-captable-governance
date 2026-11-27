"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Compass, Sparkles, X } from "lucide-react";
import { OrbitMascot, type OrbitPose } from "./OrbitMascot";

export interface TourStep {
  id: string;
  title: string;
  description: string;
  pose: OrbitPose;
  route?: string;
  badge?: string;
}

interface GuidedTourProps {
  storageKey: string;
  appName: string;
  steps: TourStep[];
}

export function GuidedTour({ storageKey, appName, steps }: GuidedTourProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [stepIdx, setStepIdx] = React.useState(0);
  const [dismissed, setDismissed] = React.useState(true);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        if (!localStorage.getItem(storageKey)) {
          setDismissed(false);
        }
      } catch {
        setDismissed(true);
      }
    }, 0);
    const onOpenTour = () => {
      setStepIdx(0);
      setOpen(true);
      setDismissed(true);
    };
    window.addEventListener("orbit:open-tour", onOpenTour);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("orbit:open-tour", onOpenTour);
    };
  }, [storageKey]);

  const finish = React.useCallback(() => {
    setOpen(false);
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, "done");
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") setStepIdx((i) => Math.min(steps.length - 1, i + 1));
      if (e.key === "ArrowLeft") setStepIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, steps.length, finish]);

  const current = steps[stepIdx] ?? steps[0];
  if (!current) return null;

  const isLast = stepIdx === steps.length - 1;

  return (
    <>
      {/* Floating Orbit Guide Dock (bottom-right, safe above mobile chrome) */}
      {!open && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2 sm:bottom-6 sm:right-6">
          <AnimatePresence>
            {!dismissed && (
              <motion.button
                type="button"
                initial={{ opacity: 0, x: 12, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 8, scale: 0.96 }}
                onClick={() => {
                  setStepIdx(0);
                  setOpen(true);
                }}
                className="hidden sm:inline-flex items-center gap-2 rounded-full border border-black/10 bg-white/95 px-3.5 py-2 text-xs font-medium text-[#1d1d1f] shadow-lg backdrop-blur-xl transition hover:scale-[1.02] dark:border-white/15 dark:bg-[#1c1c1e]/95 dark:text-[#f5f5f7] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                <span>Take a 30s tour of {appName}</span>
              </motion.button>
            )}
          </AnimatePresence>

          <button
            type="button"
            onClick={() => {
              setStepIdx(0);
              setOpen(true);
            }}
            aria-label={`Open guided tour for ${appName}`}
            title={`Guided tour (${appName})`}
            className="group relative flex h-14 w-14 items-center justify-center rounded-full border border-black/10 bg-white/95 shadow-[0_8px_28px_rgba(0,0,0,0.14)] backdrop-blur-xl transition hover:scale-105 active:scale-95 dark:border-white/15 dark:bg-[#1c1c1e]/95 cursor-pointer"
          >
            <OrbitMascot pose={!dismissed ? "wave" : "idle"} size={50} interactive />
          </button>
        </div>
      )}

      {/* Interactive Guided Tour Modal / Sheet */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-sm sm:items-center sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) finish();
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`${appName} guided tour`}
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className="w-full max-w-md overflow-hidden rounded-3xl border border-black/10 bg-white/98 shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-[#161618]/98"
            >
              {/* Top Bar */}
              <div className="flex items-center justify-between border-b border-black/6 px-5 py-3.5 dark:border-white/10">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#6e6e73] dark:text-[#98989d]">
                  <Compass className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>
                    {appName} Tour · Step {stepIdx + 1} of {steps.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={finish}
                  aria-label="Close tour"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#6e6e73] transition hover:bg-black/5 hover:text-[#1d1d1f] dark:text-[#98989d] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Mascot & Content */}
              <div className="px-6 pt-6 pb-5 text-center">
                <div className="mx-auto mb-3 flex h-32 w-32 items-center justify-center rounded-full bg-gradient-to-b from-[#0071e3]/10 to-transparent dark:from-[#2997ff]/15">
                  <OrbitMascot pose={current.pose} size={116} interactive={false} />
                </div>

                {current.badge && (
                  <span className="mb-2 inline-block rounded-full bg-[#0071e3]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0071e3] dark:bg-[#2997ff]/15 dark:text-[#2997ff]">
                    {current.badge}
                  </span>
                )}

                <h3 className="text-[20px] font-semibold tracking-[-0.025em] text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {current.title}
                </h3>
                <p className="mt-2 text-[14px] leading-relaxed text-[#6e6e73] dark:text-[#a1a1a6]">
                  {current.description}
                </p>

                {current.route && (
                  <button
                    type="button"
                    onClick={() => {
                      router.push(current.route!);
                      finish();
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-[#f5f5f7] px-3.5 py-1.5 text-xs font-medium text-[#1d1d1f] transition hover:bg-black/5 dark:border-white/15 dark:bg-white/10 dark:text-[#f5f5f7] dark:hover:bg-white/15 cursor-pointer"
                  >
                    <span>Open {current.route}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Progress Dots & Controls */}
              <div className="flex items-center justify-between border-t border-black/6 bg-[#f5f5f7]/60 px-5 py-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center gap-1.5">
                  {steps.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-label={`Go to step ${idx + 1}`}
                      onClick={() => setStepIdx(idx)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        idx === stepIdx
                          ? "w-5 bg-[#1d1d1f] dark:bg-white"
                          : "w-1.5 bg-black/20 dark:bg-white/25"
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {stepIdx > 0 && (
                    <button
                      type="button"
                      onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                      className="inline-flex h-9 items-center gap-1 rounded-full border border-black/10 bg-white px-3.5 text-xs font-medium text-[#1d1d1f] transition hover:bg-black/5 dark:border-white/15 dark:bg-white/10 dark:text-[#f5f5f7] cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Back</span>
                    </button>
                  )}

                  {isLast ? (
                    <button
                      type="button"
                      onClick={finish}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 text-xs font-medium text-white transition hover:opacity-90 dark:bg-white dark:text-[#1d1d1f] cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Done</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 text-xs font-medium text-white transition hover:opacity-90 dark:bg-white dark:text-[#1d1d1f] cursor-pointer"
                    >
                      <span>Next</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
