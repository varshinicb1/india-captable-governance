"use client";

import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { clsx } from "clsx";
import { AlertTriangle, Info, X } from "lucide-react";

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
        "inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0071e3] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm",
        variant === "primary" &&
          "bg-[#0071e3] text-white hover:bg-[#0060c2] dark:bg-[#2997ff] dark:text-zinc-950 dark:hover:bg-[#53acff] shadow-xs",
        variant === "secondary" &&
          "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/80",
        variant === "ghost" &&
          "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70 hover:text-zinc-950 dark:hover:text-white",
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
    neutral: "bg-zinc-100 text-zinc-700 border-zinc-200/80 dark:bg-zinc-800/80 dark:text-zinc-300 dark:border-zinc-700/80",
    blue: "bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60",
    amber: "bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60",
    rose: "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60",
    violet: "bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/60",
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
    amber: "bg-amber-50/90 border-amber-200/90 text-amber-950 dark:bg-amber-950/35 dark:border-amber-800/60 dark:text-amber-100",
    blue: "bg-sky-50/90 border-sky-200/90 text-sky-950 dark:bg-sky-950/35 dark:border-sky-800/60 dark:text-sky-100",
    rose: "bg-rose-50/90 border-rose-200/90 text-rose-950 dark:bg-rose-950/35 dark:border-rose-800/60 dark:text-rose-100",
  }[tone];
  const Icon = tone === "blue" ? Info : AlertTriangle;
  return (
    <div className={cn("rounded-2xl border px-4 py-3 text-xs leading-relaxed flex gap-3 items-start", styles, className)}>
      <Icon className="h-4 w-4 shrink-0 mt-0.5 opacity-85" />
      <div className="space-y-0.5">
        <p className="font-semibold tracking-tight">{title}</p>
        <div className="opacity-90">{children}</div>
      </div>
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 transition focus:border-[#0071e3] dark:focus:border-[#2997ff] focus:outline-none focus:ring-2 focus:ring-[#0071e3]/15",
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
        "w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 transition focus:border-[#0071e3] dark:focus:border-[#2997ff] focus:outline-none focus:ring-2 focus:ring-[#0071e3]/15",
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
        "w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 transition focus:border-[#0071e3] dark:focus:border-[#2997ff] focus:outline-none focus:ring-2 focus:ring-[#0071e3]/15",
        className,
      )}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">{hint}</span>}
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
        <RadixDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(94vw,640px)] max-h-[88vh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-3xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-6 shadow-2xl focus:outline-none">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <RadixDialog.Title className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {title}
              </RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label="Close dialog"
                className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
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
