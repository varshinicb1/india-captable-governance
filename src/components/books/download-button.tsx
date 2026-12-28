"use client";

import { useState } from "react";
import { toast } from "sonner";

/** Fetches one of MyCA's files and saves it, so a refusal shows as a message and not as a broken page. */
export function DownloadButton({ slug, query, children, className = "btn btn-secondary" }: { slug: string; query: string; children: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const res = await fetch(`/api/startups/${slug}/books/download?${query}`).catch(() => null);
    if (res?.ok) {
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "books";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } else {
      const data = (await res?.json().catch(() => null)) as { error?: string } | null;
      toast.error(data?.error ?? "The file didn't download. Try again.");
    }
    setBusy(false);
  };
  return <button type="button" className={className} onClick={() => void save()} disabled={busy}>{busy ? "Getting the file…" : children}</button>;
}
