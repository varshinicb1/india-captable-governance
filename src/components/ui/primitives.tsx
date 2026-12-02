"use client";

import { useEffect } from "react";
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
        // Exact properties, strong ease-out, and a subtle press so the UI feels like it heard you.
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium select-none whitespace-nowrap cursor-pointer",
        "transition-[background-color,color,border-color,box-shadow,scale] duration-150 ease-[var(--ease-out)] active:scale-[0.97]",
        "disabled:pointer-events-none disabled:opacity-45",
        size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-4 text-[13px]",
        variant === "primary" &&
          "bg-accent text-on-accent hover:bg-accent-hover shadow-[0_1px_2px_rgba(30,30,80,0.18),inset_0_1px_0_rgba(255,255,255,0.12)]",
        variant === "secondary" &&
          "bg-surface text-fg border border-line hover:bg-surface-subtle hover:border-line-strong shadow-[0_1px_2px_rgba(9,9,11,0.04)]",
        variant === "ghost" && "text-fg-secondary hover:bg-fg/[0.05] hover:text-fg",
        variant === "danger" &&
          "bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400",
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
    neutral: "bg-surface-subtle text-fg-secondary border-line",
    blue: "bg-sky-50 text-sky-700 border-sky-200/70 dark:bg-sky-950/45 dark:text-sky-300 dark:border-sky-800/50",
    emerald: "bg-emerald-50/90 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/45 dark:text-emerald-300 dark:border-emerald-800/50",
    amber: "bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/35 dark:text-amber-300 dark:border-amber-800/50",
    rose: "bg-rose-50/90 text-rose-700 border-rose-200/70 dark:bg-rose-950/45 dark:text-rose-300 dark:border-rose-800/50",
    violet: "bg-violet-50 text-violet-700 border-violet-200/70 dark:bg-violet-950/45 dark:text-violet-300 dark:border-violet-800/50",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap",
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
      "bg-surface border-line text-fg-secondary",
    blue:
      "bg-surface border-line text-fg-secondary",
    rose:
      "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/60 text-rose-950 dark:text-rose-100",
  }[tone];
  const Icon = tone === "rose" ? ShieldAlert : tone === "blue" ? Info : ShieldCheck;
  const iconColor =
    tone === "rose" ? "text-rose-600 dark:text-rose-400" : tone === "blue" ? "text-fg-muted" : "text-accent";

  // Disclaimers stay one quiet line until someone wants the detail; rose (errors) stay open.
  if (tone !== "rose") {
    return (
      <details className={cn("group rounded-xl border text-[13px] leading-relaxed", styles, className)}>
        <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
          <Icon className={cn("h-4 w-4 shrink-0", iconColor)} />
          <span className="min-w-0 flex-1 truncate font-medium text-fg-secondary">{title}</span>
          <span className="shrink-0 text-xs text-fg-muted group-open:hidden">Details</span>
          <span className="hidden shrink-0 text-xs text-fg-muted group-open:inline">Hide</span>
        </summary>
        <div className="px-4 pb-3 pl-[42px] text-fg-muted">{children}</div>
      </details>
    );
  }

  return (
    <div className={cn("rounded-xl border px-4 py-3 text-[13px] leading-relaxed flex gap-3 items-start", styles, className)}>
      <Icon className={cn("h-4 w-4 shrink-0 mt-0.5", iconColor)} />
      <div className="space-y-0.5 min-w-0">
        <p className="font-medium text-fg">{title}</p>
        <div className="text-fg-secondary">{children}</div>
      </div>
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "w-full rounded-lg border border-line bg-surface h-9 px-3 text-[13px] text-fg placeholder:text-fg-faint transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-fg/40 focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-fg/[0.07]",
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
          "w-full appearance-none rounded-lg border border-line bg-surface h-9 pl-3 pr-9 text-[13px] text-fg transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-fg/40 focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-fg/[0.07] cursor-pointer",
          className,
        )}
      />
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-muted" />
    </div>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        "w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13px] text-fg placeholder:text-fg-faint transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus:border-fg/40 focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-fg/[0.07]",
        className,
      )}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-fg-secondary">{label}</span>
      {children}
      {hint && <span className="block text-xs text-fg-muted">{hint}</span>}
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
        <RadixDialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
        <RadixDialog.Content className="dialog-content fixed left-1/2 top-1/2 z-50 w-[min(94vw,640px)] max-h-[88vh] overflow-y-auto [transform:translate(-50%,-50%)] rounded-2xl bg-surface border border-line p-6 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.28)] focus:outline-none">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <RadixDialog.Title className="text-[17px] font-semibold tracking-[-0.015em] text-fg">
                {title}
              </RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="text-[13px] text-fg-muted mt-1">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label="Close dialog"
                className="-mr-1.5 -mt-1 rounded-lg p-1.5 text-fg-muted hover:bg-fg/[0.06] hover:text-fg cursor-pointer"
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

/** Close a hand-rolled overlay on Escape, like every native dialog does. */
export function useEscapeToClose(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);
}
