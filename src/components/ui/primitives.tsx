"use client";

import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { clsx } from "clsx";
import { ChevronDown, Info, ShieldAlert, ShieldCheck, X } from "lucide-react";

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
        "inline-flex items-center justify-center gap-1.5 rounded-xl font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111113] dark:focus-visible:outline-white disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm",
        variant === "primary" &&
          "bg-[#111113] text-white hover:bg-[#27272a] dark:bg-white dark:text-[#09090b] dark:hover:bg-zinc-200 shadow-2xs",
        variant === "secondary" &&
          "bg-white dark:bg-[#18181b] text-[#111113] dark:text-[#fafafa] border border-black/[0.08] dark:border-white/[0.1] hover:bg-[#f4f4f5] dark:hover:bg-[#222226]",
        variant === "ghost" &&
          "text-[#52525b] dark:text-[#a1a1aa] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] hover:text-[#111113] dark:hover:text-white",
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
    neutral: "bg-[#f4f4f5] text-[#52525b] border-black/[0.06] dark:bg-white/[0.06] dark:text-[#a1a1aa] dark:border-white/[0.08]",
    blue: "bg-emerald-50/90 text-[#059669] border-emerald-200/70 dark:bg-emerald-950/45 dark:text-[#34d399] dark:border-emerald-800/50",
    emerald: "bg-emerald-50/90 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/45 dark:text-emerald-300 dark:border-emerald-800/50",
    amber: "bg-zinc-100 text-amber-800 border-amber-300/60 dark:bg-amber-950/35 dark:text-amber-300 dark:border-amber-800/50",
    rose: "bg-rose-50/90 text-rose-700 border-rose-200/70 dark:bg-rose-950/45 dark:text-rose-300 dark:border-rose-800/50",
    violet: "bg-zinc-100 text-zinc-700 border-zinc-200/80 dark:bg-zinc-800/70 dark:text-zinc-200 dark:border-zinc-700/70",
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

/** Calm, refined notice bar — conveys mandatory human CA/CS review & demo disclosures without jarring alert walls. */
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
      "bg-white/90 dark:bg-[#141418] border-black/[0.07] dark:border-white/[0.08] border-l-2 border-l-[#059669] dark:border-l-[#10b981] text-[#27272a] dark:text-[#d4d4d8]",
    blue:
      "bg-white/90 dark:bg-[#141418] border-black/[0.07] dark:border-white/[0.08] border-l-2 border-l-zinc-500 dark:border-l-zinc-400 text-[#27272a] dark:text-[#d4d4d8]",
    rose:
      "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/60 border-l-2 border-l-rose-600 text-rose-950 dark:text-rose-100",
  }[tone];
  const Icon = tone === "rose" ? ShieldAlert : tone === "blue" ? Info : ShieldCheck;
  const iconColor =
    tone === "rose" ? "text-rose-600 dark:text-rose-400" : tone === "blue" ? "text-zinc-500" : "text-[#059669] dark:text-[#10b981]";

  return (
    <div className={cn("rounded-xl border px-4 py-3 text-xs leading-relaxed flex gap-3 items-start", styles, className)}>
      <Icon className={cn("h-4 w-4 shrink-0 mt-0.5", iconColor)} />
      <div className="space-y-0.5 min-w-0">
        <p className="font-semibold tracking-tight text-[#111113] dark:text-[#fafafa]">{title}</p>
        <div className="text-[#52525b] dark:text-[#a1a1aa]">{children}</div>
      </div>
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "w-full rounded-xl border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#121215] px-3.5 py-2.5 text-sm text-[#111113] dark:text-[#fafafa] placeholder:text-[#a1a1aa] dark:placeholder:text-[#52525b] transition focus:border-[#111113] dark:focus:border-white/40 focus:outline-none focus:ring-3 focus:ring-black/[0.06] dark:focus:ring-white/[0.08]",
        className,
      )}
    />
  );
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select
        {...props}
        className={cn(
          "w-full appearance-none rounded-xl border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#121215] pl-3.5 pr-9 py-2.5 text-sm text-[#111113] dark:text-[#fafafa] transition focus:border-[#111113] dark:focus:border-white/40 focus:outline-none focus:ring-3 focus:ring-black/[0.06] dark:focus:ring-white/[0.08] cursor-pointer",
          className,
        )}
      />
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#71717a]" />
    </div>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        "w-full rounded-xl border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#121215] px-3.5 py-2.5 text-sm text-[#111113] dark:text-[#fafafa] placeholder:text-[#a1a1aa] dark:placeholder:text-[#52525b] transition focus:border-[#111113] dark:focus:border-white/40 focus:outline-none focus:ring-3 focus:ring-black/[0.06] dark:focus:ring-white/[0.08]",
        className,
      )}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-[#3f3f46] dark:text-[#d4d4d8]">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[#71717a]">{hint}</span>}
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
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs" />
        <RadixDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(94vw,640px)] max-h-[88vh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white dark:bg-[#121215] border border-black/[0.08] dark:border-white/[0.1] p-6 shadow-2xl focus:outline-none">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <RadixDialog.Title className="font-editorial text-xl text-[#111113] dark:text-[#fafafa]">
                {title}
              </RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="text-xs text-[#71717a] mt-1">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label="Close dialog"
                className="rounded-lg p-1.5 text-[#71717a] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#111113] dark:hover:text-white cursor-pointer"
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
