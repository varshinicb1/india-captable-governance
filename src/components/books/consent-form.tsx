"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { twoStepHref } from "@/lib/books/two-step";

/** The tick a person sets themselves. It is never set for them. */
export function NoticeTick({ noticeUrl, checked, onChange }: { noticeUrl: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[14px] text-fg-secondary">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" />
      <span>
        I am 18 or older, and I have read and agree to{" "}
        <a href={noticeUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-fg underline underline-offset-2">MyCA&apos;s privacy notice</a>.
      </span>
    </label>
  );
}

export function ConsentForm({ slug, noticeUrl }: { slug: string; noticeUrl: string }) {
  const router = useRouter();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ error?: string; code?: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/startups/${slug}/books/consent`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agree }),
    }).catch(() => null);
    if (res?.ok) return router.refresh();
    const data = (await res?.json().catch(() => null)) as { error?: string; code?: string } | null;
    setError(data ?? {});
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="text-[15px] text-fg-secondary">MyCA keeps these books. It gets your name, email and role here so it knows who is looking.</p>
      <NoticeTick noticeUrl={noticeUrl} checked={agree} onChange={setAgree} />
      {error && <p role="alert" className="text-[14px] font-medium text-late">{error.error ?? "That didn't go through. Try again."}</p>}
      {error?.code === "NEEDS_TWO_STEP" && (
        <Link href={twoStepHref(`/books/${slug}`)} className="block text-[14px] font-medium text-fg underline underline-offset-4">Set up two-step sign-in</Link>
      )}
      <button type="submit" className="btn btn-primary" disabled={!agree || busy}>{busy ? "Opening…" : "Open books"}</button>
    </form>
  );
}
