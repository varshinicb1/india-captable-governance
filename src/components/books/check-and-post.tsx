"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import type { Confirmed, DraftState, Preview, ReadyPreview } from "@/lib/books/change";
import { rupees } from "@/lib/books/format";
import { textLink } from "./daily-parts";

/** The last two steps of every change: what MyCA will post, and the button that posts it. */

const FIGURES = [["taxable", "Before tax"], ["tax", "GST"], ["total", "Total"], ["amount", "Amount"], ["charges", "Bank charges"], ["interest", "Interest"]] as const;

export async function send<T>(url: string, body: unknown, method = "POST"): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const data = (await res?.json().catch(() => null)) as (T & { error?: string }) | null;
  return res?.ok && data ? { ok: true, data } : { ok: false, error: data?.error ?? "That didn't go through. Check your connection and try again." };
}

export function Problem({ children }: { children: ReactNode }) {
  return <p role="alert" className="text-[14px] font-medium text-fg">{children}</p>;
}

function WhatPosts({ preview }: { preview: ReadyPreview }) {
  const figures = FIGURES.filter(([k]) => preview.figures[k] !== undefined && (k !== "interest" || preview.figures[k] !== 0));
  return (
    <>
      <p className="break-words text-[15px] text-fg">{preview.summary}</p>
      {figures.length > 0 && (
        <dl className="border-t border-line pt-2 text-[14px]">
          {figures.map(([k, label]) => (
            <div key={k} className={`flex justify-between gap-4 py-1 ${k === "total" ? "text-[17px] font-semibold text-fg" : "text-fg-secondary"}`}>
              <dt>{label}</dt>
              <dd className="font-num">{rupees(preview.figures[k]!)}</dd>
            </div>
          ))}
        </dl>
      )}
      {preview.effects.length > 0 && (
        <ul className="space-y-1.5 border-t border-line pt-3 text-[14px] text-fg-secondary">
          {preview.effects.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
    </>
  );
}

export function Finished({ how, backHref, backLabel }: { how: DraftState; backHref: string; backLabel: string }) {
  return (
    <section className="surface-card max-w-2xl space-y-4 p-5 sm:p-6" role="status">
      <h2 className="section-title">This draft is finished</h2>
      <p className="text-[15px] text-fg-secondary">
        {how === "posted" ? "It has already been posted, so there is nothing left to do." : how === "dropped" ? "It was dropped, so it won't be posted." : "It isn't open any more: it was posted or dropped. Nothing was posted now."}
      </p>
      <Link href={backHref} className="btn btn-secondary">{backLabel}</Link>
    </section>
  );
}

export function CheckAndPost({ slug, confirmLabel, preview, onPreview, onCheckAgain, backHref, backLabel, againHref, children }: {
  slug: string;
  confirmLabel: string;
  preview: Preview;
  onPreview: (p: Preview) => void;
  /** Asks MyCA for a fresh preview of the same entry. */
  onCheckAgain: () => void;
  backHref: string;
  backLabel: string;
  againHref?: string;
  /** The other things a person can do here: change it, save it, drop it. */
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [done, setDone] = useState<Extract<Confirmed, { state: "posted" | "finished" }> | null>(null);

  const post = async (seal: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const r = await send<Confirmed>(`/api/startups/${slug}/books/confirm`, { seal });
    sending.current = false;
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.data.state === "posted" || r.data.state === "finished") return setDone(r.data);
    if (r.data.state === "changed") {
      setChanged(true);
      return onPreview(r.data.preview);
    }
    if (r.data.state === "blocked") return onPreview(r.data);
    setError(r.data.newer ? "You checked another entry since, so check this one again. Nothing was posted." : "This wasn't posted, because the check is out of date. Check it again, then confirm.");
  };

  if (done?.state === "finished") return <Finished how={done.how} backHref={backHref} backLabel={backLabel} />;
  if (done) {
    return (
      <section className="surface-card max-w-2xl space-y-4 p-5 sm:p-6" role="status">
        <h2 className="section-title">Done</h2>
        <p className="break-words text-[15px] text-fg">{done.text}</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href={backHref} className="btn btn-primary">{backLabel}</Link>
          {againHref && <a href={againHref} className={textLink}>Add another</a>}
        </div>
      </section>
    );
  }
  return (
    <section className="surface-card max-w-2xl space-y-4 p-5 sm:p-6" aria-live="polite">
      {preview.state === "ready" ? (
        <>
          <h2 className="section-title">What will be posted</h2>
          {changed && <Problem>The books changed since you opened this, so nothing was posted. This is what will be posted now.</Problem>}
          <WhatPosts preview={preview} />
        </>
      ) : (
        <>
          <h2 className="section-title">This can&apos;t be posted yet</h2>
          <ul className="space-y-1.5 text-[15px] text-fg-secondary">{preview.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </>
      )}
      {error && <Problem>{error}</Problem>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {preview.state === "ready" && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void post(preview.seal)}>{busy ? "Posting…" : confirmLabel}</button>}
        {(error || preview.state === "blocked") && <button type="button" className={textLink} disabled={busy} onClick={() => { setError(null); onCheckAgain(); }}>Check again</button>}
        {children}
      </div>
    </section>
  );
}
