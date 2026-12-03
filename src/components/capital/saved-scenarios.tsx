"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BookmarkPlus, Columns3, Trash2, Upload } from "lucide-react";
import { modelRound } from "@/lib/domain/round";
import type { Instrument } from "@/lib/domain/types";
import { fmtInr2, fmtInrCompact, fmtNum, fmtPct } from "@/lib/format";
import { Card, cn, Input } from "@/components/ui/primitives";
import { useMoney } from "@/jurisdictions/react";

/** The Round Modeler inputs a scenario stores (crore units, as typed). */
export interface ScenarioInputs {
  preMoneyCr: number;
  investmentCr: number;
  targetPoolPct: number;
  poolTiming: "pre_money" | "post_money";
  convertNotes: boolean;
  investorName: string;
  seriesLabel: string;
}

interface Saved {
  id: string;
  name: string;
  inputs: ScenarioInputs;
  createdAt: string;
}

interface Summary {
  price: number;
  post: number;
  investorPct: number;
  foundersBefore: number;
  foundersAfter: number;
  poolPct: number;
  noteShares: number;
  postFd: number;
}

function summarise(instruments: Instrument[], s: ScenarioInputs): { ok: Summary } | { error: string } {
  try {
    const r = modelRound(instruments, {
      preMoneyInr: s.preMoneyCr * 1e7,
      investmentInr: s.investmentCr * 1e7,
      targetPoolPct: s.targetPoolPct,
      poolTiming: s.poolTiming,
      convertNotes: s.convertNotes,
      investorName: s.investorName || "New investor",
      seriesLabel: s.seriesLabel,
    });
    const founders = r.holdings.filter((h) => h.holderType === "founder");
    return { ok: {
      price: r.pricePerShareInr,
      post: r.postMoneyInr,
      investorPct: r.investorPct,
      foundersBefore: founders.reduce((a, h) => a + h.beforePct, 0),
      foundersAfter: founders.reduce((a, h) => a + h.afterPct, 0),
      poolPct: r.poolPctPost,
      noteShares: r.convertedNotes.reduce((a, c) => a + c.sharesIssued, 0),
      postFd: r.postFd,
    } };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Invalid inputs" };
  }
}

/**
 * Saved scenarios and side-by-side comparison for the Round Modeler. Founders compare two or three term
 * sheets at once. Stored per company on the server (equity_scenarios), so the whole team sees them.
 */
export default function SavedScenarios({ slug, instruments, current, onLoad }: { slug: string; instruments: Instrument[]; current: ScenarioInputs; onLoad: (s: ScenarioInputs) => void }) {
  const { money2: fmtInr2, compact: fmtInrCompact, number: fmtNum } = useMoney();
  const [list, setList] = useState<Saved[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [compare, setCompare] = useState<string[]>([]);

  const [version, setVersion] = useState(0);
  const load = useCallback(async () => setVersion((v) => v + 1), []);
  useEffect(() => {
    let live = true;
    fetch(`/api/startups/${slug}/equity`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ scenarios: Saved[] }>) : null))
      .then((j) => {
        if (live && j) setList(j.scenarios);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slug, version]);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/startups/${slug}/equity`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "save_scenario", name: name.trim() || `${current.seriesLabel} at ₹${current.preMoneyCr} Cr`, inputs: current }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; scenario?: Saved };
      if (!res.ok) setMsg(j.error ?? "Could not save the scenario");
      else {
        setName("");
        if (j.scenario) setCompare((c) => [...c, j.scenario!.id].slice(-3));
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    const res = await fetch(`/api/startups/${slug}/equity?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      setCompare((c) => c.filter((x) => x !== id));
      await load();
    } else setMsg(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Could not delete it");
  };

  const toggle = (id: string) => setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-3)));

  const columns = useMemo(() => {
    const cols = [{ id: "current", name: "Current inputs", inputs: current }, ...list.filter((s) => compare.includes(s.id))];
    return cols.map((c) => ({ ...c, r: summarise(instruments, c.inputs) }));
  }, [current, list, compare, instruments]);

  const rows: { label: string; get: (r: Summary, i: ScenarioInputs) => string }[] = [
    { label: "Pre-money / new money", get: (_r, i) => `₹${i.preMoneyCr} Cr / ₹${i.investmentCr} Cr` },
    { label: "Pool", get: (_r, i) => `${i.targetPoolPct}% ${i.poolTiming === "pre_money" ? "pre" : "post"}-money` },
    { label: "Price per share", get: (r) => fmtInr2(r.price) },
    { label: "Post-money", get: (r) => fmtInrCompact(r.post) },
    { label: "New investor", get: (r) => fmtPct(r.investorPct) },
    { label: "Founders after", get: (r) => `${fmtPct(r.foundersAfter)} (${(r.foundersAfter - r.foundersBefore).toFixed(2)} pts)` },
    { label: "Unallocated pool after", get: (r) => fmtPct(r.poolPct) },
    { label: "Shares from notes", get: (r) => fmtNum(r.noteShares) },
    { label: "Fully diluted after", get: (r) => fmtNum(r.postFd) },
  ];

  return (
    <Card className="p-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold tracking-[-0.015em] text-fg flex items-center gap-2">
            <Columns3 className="h-4 w-4 text-accent" />
            Saved scenarios
          </h3>
          <p className="text-xs text-fg-muted mt-0.5">Save term sheets and compare up to three side by side with your current inputs.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Fund X term sheet" className="w-56" maxLength={80} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={save} disabled={busy}>
            <BookmarkPlus className="h-3.5 w-3.5" />
            Save current
          </button>
        </div>
      </div>
      {msg && <p className="text-xs text-late">{msg}</p>}
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {list.map((s) => (
            <li key={s.id} className={cn("flex items-center gap-1 rounded-full border px-1 py-0.5 text-xs", compare.includes(s.id) ? "border-brand bg-brand/10" : "border-line")}>
              <label className="flex items-center gap-1.5 pl-2 pr-1 cursor-pointer">
                <input type="checkbox" checked={compare.includes(s.id)} onChange={() => toggle(s.id)} className="accent-brand" />
                <span className="text-fg">{s.name}</span>
              </label>
              <button type="button" title="Load into the modeler" aria-label={`Load ${s.name}`} className="rounded-full p-1 text-fg-muted hover:text-fg cursor-pointer" onClick={() => onLoad(s.inputs)}>
                <Upload className="h-3.5 w-3.5" />
              </button>
              <button type="button" title="Delete" aria-label={`Delete ${s.name}`} className="rounded-full p-1 text-fg-muted hover:text-late cursor-pointer" onClick={() => remove(s.id)}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {columns.length > 1 && (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-fg-muted border-b border-line">
                <th className="px-2 py-2 text-left font-medium" />
                {columns.map((c) => (
                  <th key={c.id} className="px-2 py-2 text-right font-medium whitespace-nowrap text-fg">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b border-line/60 last:border-0">
                  <td className="px-2 py-2 text-fg-muted whitespace-nowrap">{row.label}</td>
                  {columns.map((c) => (
                    <td key={c.id} className="px-2 py-2 text-right font-num whitespace-nowrap">
                      {"ok" in c.r ? row.get(c.r.ok, c.inputs) : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length === 0 && <p className="text-xs text-fg-muted">No saved scenarios yet. Save the current inputs to compare term sheets.</p>}
    </Card>
  );
}
