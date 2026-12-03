"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Check, CheckCircle2, Circle, Eye, EyeOff, X } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/primitives";
import { passwordRules } from "@/lib/security/password-policy";

/**
 * Layout shared by every sign-in, sign-up and account-recovery screen.
 * Phones: the form on ruled ledger paper. Desktop: the form beside an ink panel where Dhaagu says hello,
 * so the screen is recognisably Stakethread even with the logo covered (DESIGN.md, "The logo test").
 */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas text-fg lg:grid lg:grid-cols-[1fr_minmax(420px,40%)]">
      <div className="ledger-paper flex min-h-screen flex-col justify-between px-4 py-8">
        <div className="mx-auto w-full max-w-md flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-1.5 py-1 text-[13px] font-medium text-fg-muted hover:text-fg transition">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            <span>Home</span>
          </Link>
          <Link href="/pricing" className="py-1 text-[13px] font-medium text-fg-muted hover:text-fg transition">
            Pricing
          </Link>
        </div>

        <div className="mx-auto w-full max-w-[400px] my-8">
          <div className="flex flex-col items-center text-center mb-6">
            <Link href="/" className="h-10 w-10 rounded-xl overflow-hidden shadow-xs mb-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo.svg" alt="Stakethread" className="h-10 w-10 object-cover" />
            </Link>
            <h1 className="page-title text-fg">{title}</h1>
            {subtitle && <p className="text-[14px] text-fg-muted mt-1.5 max-w-[340px]">{subtitle}</p>}
          </div>
          <div className="rounded-2xl bg-surface-solid border border-line p-6 shadow-[var(--glass-shadow)] space-y-4">{children}</div>
          {footer && <div className="text-center text-[14px] text-fg-muted mt-5">{footer}</div>}
        </div>

        <div className="mx-auto w-full max-w-md text-center text-[13px] text-fg-muted">
          <Link href="/terms" className="hover:text-fg-secondary">Terms</Link>
          {" · "}
          <Link href="/privacy-policy" className="hover:text-fg-secondary">Privacy</Link>
        </div>
      </div>

      <aside aria-hidden className="relative hidden overflow-hidden bg-night text-night-fg lg:flex lg:flex-col lg:justify-end lg:p-12">
        {/* Ledger ruling in ink, with the munshi's marigold margin line */}
        <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,transparent_0_31px,var(--night-line)_31px_32px)]" />
        <div className="pointer-events-none absolute inset-y-0 left-8 w-px bg-night-accent/40" />
        <div className="relative max-w-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mascot/dhaagu3d/hello.webp" alt="" width={220} height={220} loading="lazy" decoding="async" className="-ml-4 h-[220px] w-[220px] object-contain" />
          <p className="mt-6 font-editorial text-[34px] leading-[1.08]">Deadline? Dhaagu ne dekh liya.</p>
          <p className="mt-4 text-[15px] leading-relaxed text-night-muted">
            Every share, register and filing on one thread, the way a munshi kept the bahi-khata. Sign in and see what
            needs you today.
          </p>
        </div>
      </aside>
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-lg bg-late-soft border border-late/30 px-3 py-2.5 text-[13px] text-late flex items-start gap-2">
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
  );
}

export function FormSuccess({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="status" className="rounded-lg bg-pos-soft border border-pos/30 px-3 py-2.5 text-[13px] text-pos flex items-start gap-2">
      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
  );
}

export function PasswordInput({
  value,
  onChange,
  autoComplete,
  placeholder,
  id,
  label,
  name,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  /** Accessible name, matching the visible caption above the field. */
  label: string;
  placeholder?: string;
  id?: string;
  /** Helps password managers tell the new-password and confirm fields apart. */
  name?: string;
  invalid?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? "text" : "password"}
        required
        name={name}
        autoComplete={autoComplete}
        // When the password is shown it becomes a text field, and phone keyboards would otherwise capitalise
        // the first letter or "correct" words, quietly saving a different password from the one typed.
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={invalid || undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="pr-9"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-fg-faint hover:text-fg-secondary cursor-pointer"
      >
        {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

/** Live checklist built from the server's own password rules, so it can't pass a password the server rejects. */
export function PasswordChecklist({ password, email }: { password: string; email?: string }) {
  if (!password) return null;
  const rules = passwordRules(password, { email }).filter((r) => !r.hideUntilFailed || !r.ok);
  return (
    <ul className="space-y-0.5 text-xs" aria-live="polite">
      {rules.map((r) => (
        <li key={r.id} className={`flex items-center gap-1.5 ${r.ok ? "text-pos" : r.hideUntilFailed ? "text-late" : "text-fg-muted"}`}>
          {r.ok ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden /> : r.hideUntilFailed ? <X className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <Circle className="h-3 w-3 shrink-0" aria-hidden />}
          <span>
            <span className="sr-only">{r.ok ? "Done: " : r.hideUntilFailed ? "Problem: " : "To do: "}</span>
            {r.hideUntilFailed ? r.error : r.label}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Shown under a confirm-password field once the person starts typing in it. */
export function PasswordMatchHint({ password, confirm }: { password: string; confirm: string }) {
  if (!confirm) return null;
  const ok = password === confirm;
  return (
    <p aria-live="polite" className={`flex items-center gap-1.5 text-xs ${ok ? "text-pos" : "text-late"}`}>
      {ok ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <X className="h-3.5 w-3.5 shrink-0" aria-hidden />}
      {ok ? "Passwords match" : "Passwords don't match yet"}
    </p>
  );
}

export async function postJson<T = Record<string, unknown>>(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  let json: (T & { error?: string }) | null = null;
  try {
    json = (await res.json()) as T & { error?: string };
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json: (json ?? {}) as T & { error?: string } };
}
