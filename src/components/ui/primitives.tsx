"use client";

import { useContext, useEffect, useId } from "react";
import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { clsx } from "clsx";
import { ChevronDown, Info, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { FieldErrors } from "./field-errors";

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
  size?: "sm" | "md" | "lg";
}) {
  // One recipe for every button in the app: see .btn in globals.css (pill, optical centring, press scale).
  return (
    <button
      {...props}
      className={cn(
        "btn",
        size === "sm" && "btn-sm",
        size === "lg" && "btn-lg",
        variant === "primary" && "btn-primary",
        variant === "secondary" && "btn-secondary",
        variant === "ghost" && "btn-ghost",
        variant === "danger" && "btn-danger",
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
    blue: "bg-pos-soft text-pos border-pos/25",
    emerald: "bg-pos-soft text-pos border-pos/25",
    amber: "bg-due-soft text-due border-due/25",
    rose: "bg-late-soft text-late border-late/25",
    violet: "bg-chart-4/10 text-chart-4 border-chart-4/25",
  };
  return (
    <span
      className={cn(
        "chip",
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
      "bg-late-soft dark:bg-late-soft border-late/80 dark:border-late/60 text-late dark:text-late",
  }[tone];
  const Icon = tone === "rose" ? ShieldAlert : tone === "blue" ? Info : ShieldCheck;
  const iconColor =
    tone === "rose" ? "text-late dark:text-late" : tone === "blue" ? "text-fg-muted" : "text-accent";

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
        "field",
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
          "field appearance-none pr-9 cursor-pointer",
          className,
        )}
      />
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-muted" aria-hidden />
    </div>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        "field",
        className,
      )}
    />
  );
}

/** `name` is the field's name in the route, so what the route says about it shows here (checked-form.tsx). */
export function Field({ label, hint, name, className, children }: { label: string; hint?: string; name?: string; className?: string; children: ReactNode }) {
  const id = useId();
  const field = name ?? id;
  const error = useContext(FieldErrors)[field];
  return (
    <div id={id} data-field={field} className={cn("min-w-0 space-y-1.5", className)}>
      <label className="block min-w-0 space-y-1.5">
        <span className="block text-[13px] font-medium leading-4 text-fg-secondary">{label}</span>
        {children}
        {hint && <span className="block text-xs text-fg-muted">{hint}</span>}
      </label>
      {error && <p id={`${id}-error`} role="alert" className="text-[13px] font-medium text-late">{error}</p>}
    </div>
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
        <RadixDialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-black/30 backdrop-blur-[6px] dark:bg-black/55" />
        <RadixDialog.Content className="dialog-content fixed left-1/2 top-1/2 z-50 w-[min(94vw,640px)] max-h-[88vh] overflow-y-auto [transform:translate(-50%,-50%)] rounded-[1.75rem] glass-solid border border-line p-6 sm:p-7 shadow-xl focus:outline-none">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <RadixDialog.Title className="text-lg font-semibold text-fg">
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
                className="-mr-2 -mt-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-subtle text-fg-muted hover:bg-fg/[0.1] hover:text-fg cursor-pointer"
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
