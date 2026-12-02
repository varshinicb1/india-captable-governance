"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/primitives";
import { AuthShell, FormError, FormSuccess, postJson } from "./auth-shell";

/** Confirms the emailed token once, on mount (tokens are single-use, so no automatic retries). */
export function VerifyEmailPanel({ token, kind }: { token: string; kind: "verify" | "email_change" }) {
  const [state, setState] = useState<{ ok: boolean; message: string } | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) {
      setState({ ok: false, message: "This link is incomplete." });
      return;
    }
    void postJson<{ message?: string }>("/api/auth/verify-email", { token, kind }).then((r) =>
      setState({ ok: r.ok, message: r.ok ? (r.json.message ?? "Email confirmed.") : (r.json.error ?? "This link is invalid or has expired.") }),
    );
  }, [token, kind]);

  return (
    <AuthShell title={kind === "email_change" ? "Confirm your new email" : "Confirm your email"}>
      {!state && <p className="text-[13px] text-fg-muted">Checking your link…</p>}
      {state && (state.ok ? <FormSuccess message={state.message} /> : <FormError message={state.message} />)}
      {state && (
        <Link href={state.ok && kind === "verify" ? "/dashboard" : "/auth"} className="block">
          <Button className="w-full">{state.ok && kind === "verify" ? "Continue" : "Go to sign in"}</Button>
        </Link>
      )}
    </AuthShell>
  );
}
