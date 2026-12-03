"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { Button, Card, Field, Input } from "@/components/ui/primitives";

interface View {
  state: "open" | "submitted" | "expired";
  kind: "mbp1" | "dir8" | "both";
  companyName: string;
  cin: string;
  directorName: string;
  din: string | null;
  expiresAt: string;
}
interface Interest {
  entity: string;
  nature: string;
  shareholdingPct: string;
  since: string;
}

const blank = (): Interest => ({ entity: "", nature: "", shareholdingPct: "", since: "" });

export function DisclosureForm({ token }: { token: string }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [interests, setInterests] = useState<Interest[]>([blank()]);
  const [noInterests, setNoInterests] = useState(false);
  const [notDisqualified, setNotDisqualified] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [fullName, setFullName] = useState("");
  const [place, setPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/disclose/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as View & { error?: string };
        if (!live) return;
        if (!r.ok) setError(j.error ?? "This link isn't valid.");
        else setView(j);
      })
      .catch(() => live && setError("Couldn't load the form. Check your connection."));
    return () => {
      live = false;
    };
  }, [token]);

  const mbp1 = view?.kind === "mbp1" || view?.kind === "both";
  const dir8 = view?.kind === "dir8" || view?.kind === "both";
  const setRow = (i: number, k: keyof Interest, v: string) => setInterests((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/disclose/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName,
          place,
          noInterests: mbp1 ? noInterests : true,
          notDisqualified,
          confirm,
          interests: mbp1 && !noInterests
            ? interests.filter((r) => r.entity.trim()).map((r) => ({ entity: r.entity, nature: r.nature, shareholdingPct: r.shareholdingPct ? Number(r.shareholdingPct) : undefined, since: r.since }))
            : [],
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setError(j.error ?? "Couldn't submit");
      else setDone(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-dvh bg-canvas px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-wide text-fg-muted">Stakethread · director disclosure</p>
          <h1 className="text-2xl font-semibold text-fg">
            {view ? (view.kind === "both" ? "MBP-1 and DIR-8" : view.kind === "mbp1" ? "MBP-1: disclosure of interest" : "DIR-8: not disqualified") : "Director disclosure"}
          </h1>
          {view && (
            <p className="text-sm text-fg-muted">
              For {view.companyName}
              {view.cin ? ` (CIN ${view.cin})` : ""}. Director: {view.directorName}
              {view.din ? `, DIN ${view.din}` : ""}.
            </p>
          )}
        </div>
        {error && <Card className="p-4 text-sm text-due">{error}</Card>}
        {!view && !error && <p className="text-sm text-fg-muted">Loading…</p>}
        {(done || view?.state === "submitted") && (
          <Card className="p-6 flex gap-3 items-start">
            <CheckCircle2 className="h-5 w-5 text-pos shrink-0" />
            <div className="text-sm text-fg-secondary">Thank you. The company secretary has your disclosure. You can close this page.</div>
          </Card>
        )}
        {view?.state === "expired" && !done && <Card className="p-4 text-sm text-fg-muted">This link has expired. Ask the company secretary for a new one.</Card>}
        {view?.state === "open" && !done && (
          <form onSubmit={submit} className="space-y-6">
            {mbp1 && (
              <Card className="p-5 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-fg">Your interests (MBP-1)</h2>
                  <p className="text-xs text-fg-muted">
                    Companies, bodies corporate, firms or other associations in which you or your relatives are interested, including shareholding. Section
                    184(1) of the Companies Act, 2013 and Rule 9(1) of the Companies (Meetings of Board and its Powers) Rules, 2014.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm text-fg-secondary cursor-pointer">
                  <input type="checkbox" checked={noInterests} onChange={(e) => setNoInterests(e.target.checked)} /> I have no such interests
                </label>
                {!noInterests &&
                  interests.map((r, i) => (
                    <div key={i} className="grid gap-2 sm:grid-cols-[2fr_1.4fr_0.8fr_1fr_auto] items-end">
                      <Field label="Entity">
                        <Input value={r.entity} onChange={(e) => setRow(i, "entity", e.target.value)} maxLength={200} />
                      </Field>
                      <Field label="Nature of interest">
                        <Input value={r.nature} placeholder="Director, partner…" onChange={(e) => setRow(i, "nature", e.target.value)} maxLength={120} />
                      </Field>
                      <Field label="Holding %">
                        <Input inputMode="decimal" value={r.shareholdingPct} onChange={(e) => setRow(i, "shareholdingPct", e.target.value.replace(/[^\d.]/g, ""))} />
                      </Field>
                      <Field label="Since">
                        <Input type="date" value={r.since} onChange={(e) => setRow(i, "since", e.target.value)} />
                      </Field>
                      <button type="button" aria-label="Remove row" className="p-2 text-fg-muted hover:text-fg cursor-pointer" onClick={() => setInterests((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : [blank()]))}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                {!noInterests && (
                  <Button type="button" variant="secondary" size="sm" onClick={() => setInterests((rs) => [...rs, blank()])}>
                    <Plus className="h-3.5 w-3.5" /> Add another
                  </Button>
                )}
              </Card>
            )}
            {dir8 && (
              <Card className="p-5 space-y-3">
                <h2 className="text-base font-semibold text-fg">Not disqualified (DIR-8)</h2>
                <label className="flex items-start gap-2 text-sm text-fg-secondary cursor-pointer">
                  <input type="checkbox" className="mt-1" checked={notDisqualified} onChange={(e) => setNotDisqualified(e.target.checked)} />
                  <span>
                    I am not disqualified from being appointed as a director under section 164(1) or 164(2) of the Companies Act, 2013 (Rule 14(1), Companies
                    (Appointment and Qualification of Directors) Rules, 2014).
                  </span>
                </label>
              </Card>
            )}
            <Card className="p-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Full name (as your signature)">
                  <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={160} />
                </Field>
                <Field label="Place">
                  <Input required value={place} onChange={(e) => setPlace(e.target.value)} maxLength={80} />
                </Field>
              </div>
              <label className="flex items-start gap-2 text-sm text-fg-secondary cursor-pointer">
                <input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
                <span>The information above is true and complete. I will tell the company of any change at the next board meeting.</span>
              </label>
              <p className="text-xs text-fg-muted">
                Your typed name, the date, your IP address and browser are recorded with this disclosure. The company may also ask you to sign the printed
                form.
              </p>
              <div className="flex justify-end">
                <Button type="submit" disabled={busy || !confirm}>
                  {busy ? "Submitting…" : "Submit"}
                </Button>
              </div>
            </Card>
          </form>
        )}
      </div>
    </main>
  );
}
