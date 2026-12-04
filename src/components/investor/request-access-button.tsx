"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Asks the company for cap table access. */
export function RequestAccessButton({ slug }: { slug: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const r = await fetch(`/api/investor/${encodeURIComponent(slug)}`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "request_access" }),
            });
            if (!r.ok) {
              const j = (await r.json().catch(() => ({}))) as { error?: string };
              throw new Error(j.error ?? "Couldn't send the request.");
            }
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Couldn't send the request.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Sending…" : "Ask to see the cap table"}
      </button>
      {error && (
        <p role="alert" className="text-[13px] text-fg-secondary">
          {error}
        </p>
      )}
    </div>
  );
}
