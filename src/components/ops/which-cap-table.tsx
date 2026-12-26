"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export interface CapTableChoice {
  id: string;
  name: string;
  cin: string;
}

/** Asks a person which cap table belongs to this company, when the name alone doesn't say. */
export function WhichCapTable({ companyId, companyName, options }: { companyId: string; companyName: string; options: CapTableChoice[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/ops/company-link", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ companyId, startupId: picked }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      toast.success("Cap table matched");
      router.refresh();
      return;
    }
    const data = (await res?.json().catch(() => null)) as { error?: string } | null;
    toast.error(data?.error ?? "That didn't go through. Try again.");
  };

  return (
    <section className="surface-card p-5 sm:px-6">
      <h2 className="section-title">Which cap table belongs to {companyName}?</h2>
      <p className="mt-1 text-sm text-fg-muted">The name alone doesn&apos;t settle it, so its numbers stay off this page until you choose.</p>
      <form onSubmit={save} className="mt-3">
        <fieldset disabled={busy}>
          <legend className="sr-only">Cap table for {companyName}</legend>
          {options.map((o) => (
            <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-3 border-t border-line py-2.5 text-[14px]">
              <input type="radio" name="cap-table" value={o.id} checked={picked === o.id} onChange={() => setPicked(o.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" />
              <span className="min-w-0">
                <span className="block font-medium text-fg">{o.name}</span>
                <span className="block break-all text-[13px] text-fg-muted">{o.cin || "No CIN yet"}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={!picked || busy} className="btn btn-primary mt-3">{busy ? "Saving…" : "Use this cap table"}</button>
      </form>
    </section>
  );
}
