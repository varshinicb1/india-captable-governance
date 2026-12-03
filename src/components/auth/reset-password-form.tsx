"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/primitives";
import { passwordPolicyErrors } from "@/lib/security/password-policy";
import { AuthShell, FormError, FormSuccess, PasswordChecklist, PasswordInput, PasswordMatchHint, postJson } from "./auth-shell";

export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(token ? null : "This reset link is incomplete. Request a new one.");
  const [done, setDone] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const policy = passwordPolicyErrors(password);
    if (policy.length) return setError(policy[0]!);
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const r = await postJson<{ message?: string }>("/api/auth/password/reset", { token, password });
    setBusy(false);
    if (!r.ok) return setError(r.json.error ?? "We couldn't reset your password.");
    setDone(r.json.message ?? "Password updated.");
  };

  return (
    <AuthShell title="Choose a new password" subtitle="For your security, you'll be signed out on every device.">
      <FormError message={error} />
      <FormSuccess message={done} />
      {done ? (
        <Link href="/auth" className="block">
          <Button className="w-full">Sign in</Button>
        </Link>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3.5">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-fg-secondary">New password</span>
            <PasswordInput label="New password" name="new-password" value={password} onChange={setPassword} autoComplete="new-password" />
            <PasswordChecklist password={password} />
          </div>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-fg-secondary">Confirm new password</span>
            <PasswordInput
              label="Confirm new password"
              name="confirm-password"
              value={confirm}
              onChange={setConfirm}
              autoComplete="new-password"
              invalid={Boolean(confirm) && confirm !== password}
            />
            <PasswordMatchHint password={password} confirm={confirm} />
          </div>
          <Button type="submit" disabled={busy || !token} className="w-full">
            {busy ? "Saving…" : "Set new password"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
