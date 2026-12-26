"use client";

import { useState, type FormEvent } from "react";
import { Field, Input } from "@/components/ui/primitives";
import type { Checked, DraftDetails, Preview } from "@/lib/books/change";
import { isChange, formOf } from "@/lib/books/forms";
import { CheckAndPost, Finished, Problem, send } from "./check-and-post";
import { textLink } from "./daily-parts";

/** A saved draft, with a preview MyCA has just worked out: post it, or drop it with a reason. */
export function DraftCheck({ slug, draft, first }: { slug: string; draft: DraftDetails; first: Preview }) {
  const [preview, setPreview] = useState(first);
  const [ended, setEnded] = useState<{ how: "posted" | "dropped" | null } | null>(null);
  const [dropping, setDropping] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/startups/${slug}/books/drafts/${encodeURIComponent(draft.id)}`;
  const back = { backHref: `/books/${slug}/needs-you`, backLabel: "Back to Needs you" };

  const again = async () => {
    setError(null);
    const r = await send<Checked>(`${url}/preview`, {});
    if (!r.ok) return setError(r.error);
    if (r.data.state === "finished") return setEnded({ how: r.data.how });
    if (r.data.state !== "elsewhere") setPreview(r.data);
  };
  const drop = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await send<{ state: "dropped" | "finished" }>(url, { reason }, "DELETE");
    setBusy(false);
    if (r.ok) setEnded({ how: r.data.state === "dropped" ? "dropped" : null });
    else setError(r.error);
  };

  if (ended) return <Finished how={ended.how} {...back} />;
  return (
    <div className="space-y-4">
      <CheckAndPost slug={slug} confirmLabel={isChange(draft.name) ? formOf(draft.name).confirm : "Post it"} preview={preview} onPreview={setPreview} onCheckAgain={() => void again()} {...back}>
        {!dropping && <button type="button" className={textLink} onClick={() => setDropping(true)}>Drop this draft</button>}
      </CheckAndPost>
      {error && !dropping && <Problem>{error}</Problem>}
      {dropping && (
        <form onSubmit={drop} className="surface-card max-w-2xl space-y-4 p-5 sm:p-6">
          <Field label="Why are you dropping it?"><Input required value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
          {error && <Problem>{error}</Problem>}
          <button type="submit" className="btn btn-secondary" disabled={busy}>{busy ? "Dropping…" : "Drop draft"}</button>
        </form>
      )}
    </div>
  );
}
