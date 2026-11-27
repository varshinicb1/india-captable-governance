"use client";

import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { clsx } from "clsx";
import { Info, ShieldAlert, ShieldCheck, X } from "lucide-react";

export function cn(...inputs: (string | undefined | null | false)[]) {
  return clsx(inputs);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
}) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-xl font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f766e] dark:focus-visible:outline-[#14b8a6] disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm",
        variant === "primary" &&
          "bg-[#0f766e] text-white hover:bg-[#115e59] dark:bg-[#14b8a6] dark:text-[#071312] dark:hover:bg-[#2dd4bf] shadow-xs",
        variant === "secondary" &&
          "bg-white dark:bg-[#171c24] text-[#141413] dark:text-[#f5f4f0] border border-black/10 dark:border-white/10 hover:bg-[#f4f2ed] dark:hover:bg-[#1e2530]",
        variant === "ghost" &&
          "text-[#52514c] dark:text-[#a8b0ba] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] hover:text-[#141413] dark:hover:text-white",
        variant === "danger" &&
          "bg-rose-600/95 text-white hover:bg-rose-700 dark:bg-rose-500/90 dark:hover:bg-rose-400 dark:text-white",
        className,
      )}
    />
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cn("surface-card rounded-2xl", className)} />;
}

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: "neutral" | "blue" | "emerald" | "amber" | "rose" | "violet";
  className?: string;
  children: ReactNode;
}) {
  const styles: Record<string, string> = {
    neutral: "bg-[#f2f0eb] text-[#52514c] border-black/[0.06] dark:bg-white/[0.06] dark:text-[#a8b0ba] dark:border-white/[0.08]",
    blue: "bg-teal-50/90 text-[#0f766e] border-teal-200/70 dark:bg-teal-950/50 dark:text-[#2dd4bf] dark:border-teal-800/60",
    emerald: "bg-emerald-50/90 text-emerald-800 border-emerald-200/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60",
    amber: "bg-stone-100 text-amber-900 border-amber-300/60 dark:bg-amber-950/35 dark:text-amber-200 dark:border-amber-800/50",
    rose: "bg-rose-50/90 text-rose-800 border-rose-200/70 dark:bg-rose-950/45 dark:text-rose-300 dark:border-rose-800/60",
    violet: "bg-slate-100 text-slate-800 border-slate-200/80 dark:bg-slate-800/70 dark:text-slate-200 dark:border-slate-700/70",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-tight whitespace-nowrap",
        styles[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Calm, refined editorial notice bar — conveys mandatory human CA/CS review & demo disclosures without jarring alert walls. */
export function NoticeBanner({
  tone = "amber",
  title,
  children,
  className,
}: {
  tone?: "amber" | "blue" | "rose";
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const styles = {
    amber:
      "bg-[#f3f1ec]/90 dark:bg-[#141820] border-black/[0.07] dark:border-white/[0.08] border-l-2 border-l-[#0f766e] dark:border-l-[#14b8a6] text-[#292826] dark:text-[#d5dae0]",
    blue:
      "bg-[#f3f1ec]/80 dark:bg-[#141820] border-black/[0.07] dark:border-white/[0.08] border-l-2 border-l-slate-500 dark:border-l-slate-400 text-[#292826] dark:text-[#d5dae0]",
    rose:
      "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/60 border-l-2 border-l-rose-600 text-rose-950 dark:text-rose-100",
  }[tone];
  const Icon = tone === "rose" ? ShieldAlert : tone === "blue" ? Info : ShieldCheck;
  const iconColor =
    tone === "rose" ? "text-rose-600 dark:text-rose-400" : tone === "blue" ? "text-slate-500" : "text-[#0f766e] dark:text-[#14b8a6]";

  return (
    <div className={cn("rounded-xl border px-4 py-3 text-xs leading-relaxed flex gap-3 items-start", styles, className)}>
      <Icon className={cn("h-4 w-4 shrink-0 mt-0.5", iconColor)} />
      <div className="space-y-0.5 min-w-0">
        <p className="font-semibold tracking-tight text-[#141413] dark:text-[#f5f4f0]">{title}</p>
        <div className="text-[#52514c] dark:text-[#98a1ab]">{children}</div>
      </div>
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "w-full rounded-xl border border-black/[0.11] dark:border-white/[0.11] bg-white dark:bg-[#0e1116] px-3.5 py-2.5 text-sm text-[#141413] dark:text-[#f5f4f0] placeholder:text-[#8c8a84] dark:placeholder:text-[#5c6570] transition focus:border-[#0f766e] dark:focus:border-[#14b8a6] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/12 dark:focus:ring-[#14b8a6]/15",
        className,
      )}
    />
  );
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        "w-full rounded-xl border border-black/[0.11] dark:border-white/[0.11] bg-white dark:bg-[#0e1116] px-3.5 py-2.5 text-sm text-[#141413] dark:text-[#f5f4f0] transition focus:border-[#0f766e] dark:focus:border-[#14b8a6] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/12 dark:focus:ring-[#14b8a6]/15",
        className,
      )}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        "w-full rounded-xl border border-black/[0.11] dark:border-white/[0.11] bg-white dark:bg-[#0e1116] px-3.5 py-2.5 text-sm text-[#141413] dark:text-[#f5f4f0] placeholder:text-[#8c8a84] dark:placeholder:text-[#5c6570] transition focus:border-[#0f766e] dark:focus:border-[#14b8a6] focus:outline-none focus:ring-3 focus:ring-[#0f766e]/12 dark:focus:ring-[#14b8a6]/15",
        className,
      )}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-[#3b3a36] dark:text-[#c7cdd6]">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[#787670] dark:text-[#76808c]">{hint}</span>}
    </label>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs" />
        <RadixDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(94vw,640px)] max-h-[88vh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white dark:bg-[#12161c] border border-black/10 dark:border-white/10 p-6 shadow-2xl focus:outline-none">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <RadixDialog.Title className="font-editorial text-2xl text-[#141413] dark:text-[#f5f4f0]">
                {title}
              </RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="text-xs text-[#787670] dark:text-[#8c96a2] mt-1">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label="Close dialog"
                className="rounded-lg p-1.5 text-[#787670] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#141413] dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </RadixDialog.Close>
          </div>
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
