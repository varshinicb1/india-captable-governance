"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/primitives";
import { AuthShell, FormError, postJson } from "./auth-shell";

export interface InvitePreview {
  organisation: string;
  company: string | null;
  roleLabel: string;
  email: string;
}

/** Invitation landing: accept when signed in, otherwise sign in or create an account first. */
export function InvitePanel({ token, preview, signedInAs }: { token: string; preview: InvitePreview | null; signedInAs: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(preview ? null : "This invitation link is invalid or has expired. Ask the person who invited you for a new one.");
  const where = preview?.company ? `${preview.company} (${preview.organisation})` : preview?.organisation;
  const back = `/auth/invite?token=${encodeURIComponent(token)}`;

  const accept = async () => {
    setBusy(true);
    setError(null);
    const r = await postJson<{ companyId?: string | null }>("/api/invitations/accept", { token });
    setBusy(false);
    if (!r.ok) return setError(r.json.error ?? "We couldn't accept this invitation.");
    router.push("/dashboard");
    router.refresh();
  };

  return (
    <AuthShell title="You're invited" subtitle={preview ? `Join ${where} as ${preview.roleLabel}.` : undefined}>
      <FormError message={error} />
      {preview && (
        <>
          <p className="text-[13px] text-fg-secondary">
            This invitation was sent to <span className="font-medium text-fg">{preview.email}</span>.
            {signedInAs ? (
              <> You&apos;re signed in as <span className="font-medium text-fg">{signedInAs}</span>.</>
            ) : null}
          </p>
          {signedInAs ? (
            <Button className="w-full" disabled={busy} onClick={accept}>
              {busy ? "Joining…" : "Accept invitation"}
            </Button>
          ) : (
            <div className="space-y-2">
              <Link href={`/auth/invite/register?token=${encodeURIComponent(token)}`} className="block">
                <Button className="w-full">Create an account</Button>
              </Link>
              <Link href={`/auth?next=${encodeURIComponent(back)}`} className="block">
                <Button variant="secondary" className="w-full">I already have an account</Button>
              </Link>
            </div>
          )}
        </>
      )}
    </AuthShell>
  );
}
