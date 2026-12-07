"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Info, RefreshCw } from "lucide-react";
import { Button, Card, Field, Textarea } from "@/components/ui/primitives";
import { api, fmtDate, type Overview } from "./shared";

interface Provider { id: string; label: string; free: boolean; configured: boolean }
interface StatusRow { id: string; name: string; cin: string; mcaName: string; status: string; activeCompliance: string; checkedAt: string; hasDirectors: boolean }
interface Part { provider: string; asOf: string; fetchedAt: string; label: string }
interface Company {
  cin: string; name: string; status: string; activeCompliance: string; roc: string; category: string; subCategory: string; companyClass: string;
  incorporatedOn: string; registeredAddress: string; email: string; listed: string; nicCode: string; industry: string;
  authorisedCapitalInr: number | null; paidUpCapitalInr: number | null; lastAgmDate: string; lastBalanceSheetDate: string;
  directors: Array<{ din: string; name: string; designation: string; appointedOn: string; ceasedOn: string }>;
  charges: Array<{ chargeId: string; holder: string; amountInr: number | null; createdOn: string; satisfiedOn: string; status: string }>;
}
interface Change { key: string; kind: string; action: "add" | "update"; title: string; detail: string }
interface Detail {
  client: { id: string; name: string; cin: string; slug: string };
  providers: Provider[];
  mca: { company: Company; parts: Partial<Record<"master" | "directors" | "charges", Part>> } | null;
  plan: { changes: Change[]; notes: Array<{ level: "warning" | "info"; text: string }> };
  canWrite: boolean;
  fetch?: { ok: boolean; cached?: boolean; message?: string; reason?: string };
  pasted?: { fields: number; directors: number; charges: number };
  applied?: string[];
  failed?: Array<{ key: string; error: string }>;
}

const inr = (n: number | null) => (n == null ? "" : `₹${n.toLocaleString("en-IN")}`);
const isWarning = (s: string) => /strike|struck|dissolv|liquidat|amalgamat|dormant|non[- ]?compli/i.test(s);

/** Company data from MCA for each client, and the changes it suggests for the client's registers. */
export function McaPanel({ data }: { data: Overview }) {
  const [rows, setRows] = useState<StatusRow[] | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ clients: StatusRow[]; providers: Provider[] }>("/api/firm/mca?view=status");
      setRows(r.clients);
      setProviders(r.providers);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't load MCA data.");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const live = providers.some((p) => p.configured);

  const checkAll = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ checked: number; remaining: number; results: Array<{ ok: boolean; message?: string }> }>("/api/firm/mca", { method: "POST", body: JSON.stringify({ action: "fetch-all" }) });
      const failed = r.results.find((x) => !x.ok)?.message;
      setMsg(r.checked === 0 ? "Every client with a CIN was checked in the last week." : `Checked ${r.checked} client${r.checked === 1 ? "" : "s"}.${r.remaining ? ` ${r.remaining} more to go; press again.` : ""}${failed ? ` ${failed}` : ""}`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't check clients.");
    } finally {
      setBusy(false);
    }
  };

  if (picked) return <McaClient startupId={picked} onBack={() => { setPicked(null); void load(); }} />;

  return (
    <div className="space-y-3">
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="section-title">Company data from MCA</h2>
            <p className="text-sm text-fg-muted max-w-2xl">
              {live
                ? "Status, class, capital and address come from MCA's own Company Master Data. Directors and charges come from the MCA V3 page you paste in. Nothing changes in a register until you tick it."
                : "Live lookups are not switched on yet. You can still paste a client's master data from the MCA V3 portal to fill directors, charges and the profile."}
            </p>
          </div>
          {live && (
            <Button size="sm" onClick={checkAll} disabled={busy}>
              <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} aria-hidden /> Check all clients
            </Button>
          )}
        </div>
        {msg && <p className="text-sm text-fg-secondary" role="status">{msg}</p>}
      </Card>

      <Card className="p-0 overflow-hidden">
        {!rows ? (
          <div className="skeleton h-40" aria-busy />
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-fg-muted">No clients yet. Add them on the Add clients tab.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-fg-muted border-b border-line">
                  <th className="px-4 py-2.5 font-medium">Client</th>
                  <th className="px-3 py-2.5 font-medium">MCA status</th>
                  <th className="px-3 py-2.5 font-medium">Last checked</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3 min-w-0">
                      <span className="text-fg">{r.name}</span>
                      <span className="block text-xs text-fg-muted font-mono break-all">{r.cin || "No CIN"}</span>
                    </td>
                    <td className="px-3 py-3">
                      {r.status ? (
                        <span className={isWarning(`${r.status} ${r.activeCompliance}`) ? "text-due font-semibold" : "text-fg"}>
                          {r.status}
                          {r.activeCompliance && <span className="block text-xs font-normal text-fg-muted">{r.activeCompliance}</span>}
                        </span>
                      ) : (
                        <span className="text-fg-muted">Not checked</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-fg-secondary whitespace-nowrap">{r.checkedAt ? fmtDate(r.checkedAt) : ""}</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" className="text-xs font-medium text-fg-secondary hover:text-fg underline underline-offset-2 whitespace-nowrap cursor-pointer" onClick={() => setPicked(r.id)}>
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {data.clients.some((c) => /SAMPLE/i.test(c.cin)) && <p className="text-xs text-fg-muted">Sample companies have made-up CINs, so MCA has nothing for them.</p>}
    </div>
  );
}

function McaClient({ startupId, onBack }: { startupId: string; onBack: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [paste, setPaste] = useState("");
  const [ticked, setTicked] = useState<Set<string>>(new Set());

  const take = (r: Detail) => {
    setD(r);
    setTicked(new Set(r.plan.changes.map((c) => c.key)));
  };
  useEffect(() => {
    api<Detail>(`/api/firm/mca?startupId=${encodeURIComponent(startupId)}`).then(take, (e: Error) => setErr(e.message));
  }, [startupId]);

  const run = async (label: string, body: Record<string, unknown>) => {
    setBusy(label);
    setErr(null);
    try {
      take(await api<Detail>("/api/firm/mca", { method: "POST", body: JSON.stringify({ startupId, ...body }) }));
      if (label === "paste") setPaste("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  const live = d?.providers.some((p) => p.configured) ?? false;
  const c = d?.mca?.company;
  const facts = useMemo(
    () =>
      c
        ? ([
            ["Name", c.name],
            ["Status", c.status],
            ["ACTIVE compliance", c.activeCompliance],
            ["Class and category", [c.companyClass, c.category, c.subCategory].filter(Boolean).join(", ")],
            ["Registrar", c.roc],
            ["Incorporated", c.incorporatedOn ? fmtDate(c.incorporatedOn) : ""],
            ["Authorised capital", inr(c.authorisedCapitalInr)],
            ["Paid-up capital", inr(c.paidUpCapitalInr)],
            ["Last AGM", c.lastAgmDate ? fmtDate(c.lastAgmDate) : ""],
            ["Last balance sheet", c.lastBalanceSheetDate ? fmtDate(c.lastBalanceSheetDate) : ""],
            ["Registered office", c.registeredAddress],
            ["Email on MCA", c.email],
            ["Industry", [c.nicCode, c.industry].filter(Boolean).join(" · ")],
          ] as Array<[string, string]>).filter(([, v]) => v)
        : [],
    [c],
  );

  if (!d) {
    return (
      <Card className="p-6 space-y-3">
        <button type="button" onClick={onBack} className="text-xs font-medium text-fg-secondary hover:text-fg underline underline-offset-2 cursor-pointer">All clients</button>
        {err ? <p className="text-sm text-fg-secondary">{err}</p> : <div className="skeleton h-40 rounded-xl" aria-busy />}
      </Card>
    );
  }

  const source = (p?: Part) => (p ? `${p.label}, as of ${fmtDate(p.asOf)}` : "");

  return (
    <div className="space-y-3">
      <Card className="p-5 space-y-3">
        <button type="button" onClick={onBack} className="text-xs font-medium text-fg-secondary hover:text-fg underline underline-offset-2 cursor-pointer">All clients</button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="section-title">{d.client.name}</h2>
            <p className="text-xs text-fg-muted font-mono break-all">{d.client.cin || "No CIN"}</p>
          </div>
          {live && (
            <Button size="sm" onClick={() => run("fetch", { action: "fetch", refresh: Boolean(d.mca?.parts.master) })} disabled={Boolean(busy)}>
              <RefreshCw className={`h-4 w-4 ${busy === "fetch" ? "animate-spin" : ""}`} aria-hidden /> {d.mca?.parts.master ? "Fetch again from MCA" : "Fetch from MCA"}
            </Button>
          )}
        </div>
        {d.fetch && !d.fetch.ok && <p className="text-sm text-fg-secondary" role="status">{d.fetch.message}</p>}
        {d.fetch?.message && d.fetch.ok && <p className="text-sm text-due" role="status">{d.fetch.message}</p>}
        {err && <p className="text-sm text-fg-secondary" role="alert">{err}</p>}
        {facts.length > 0 ? (
          <>
            <dl className="divide-y divide-line border-y border-line">
              {facts.map(([k, v]) => (
                <div key={k} className="grid grid-cols-1 sm:grid-cols-[12rem_1fr] gap-x-4 gap-y-0.5 py-2 text-sm">
                  <dt className="text-fg-muted">{k}</dt>
                  <dd className={`text-fg min-w-0 break-words ${k === "Status" && isWarning(v) ? "text-due font-semibold" : ""} ${/capital/i.test(k) ? "font-num" : ""}`}>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-fg-muted">
              {[
                `${d.mca?.parts.directors && d.mca.parts.directors.fetchedAt === d.mca.parts.master?.fetchedAt ? "All" : "Company details"}: ${source(d.mca?.parts.master)}`,
                d.mca?.parts.directors && d.mca.parts.directors.fetchedAt !== d.mca.parts.master?.fetchedAt ? `directors and charges: ${source(d.mca.parts.directors)}` : "",
              ].filter(Boolean).join("; ")}.
              {" "}MCA&rsquo;s open data is refreshed about monthly, so a very recent change may not show yet.
            </p>
          </>
        ) : (
          <p className="text-sm text-fg-muted">{live ? "Not fetched yet." : "Nothing from MCA yet. Paste the master data below."}</p>
        )}
      </Card>

      {d.plan.notes.length > 0 && (
        <Card className="p-5 space-y-2">
          <h3 className="section-title">Worth a look</h3>
          <ul className="space-y-2">
            {d.plan.notes.map((n, i) => (
              <li key={i} className="flex gap-2 text-sm text-fg-secondary">
                {n.level === "warning" ? <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-due" aria-hidden /> : <Info className="h-4 w-4 mt-0.5 shrink-0 text-fg-muted" aria-hidden />}
                <span className="min-w-0">{n.text}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {d.canWrite && d.plan.changes.length > 0 && (
        <Card className="p-5 space-y-3">
          <div>
            <h3 className="section-title">Update the registers</h3>
            <p className="text-sm text-fg-muted">These go into the client&rsquo;s secretarial desk, and its DIR-12, CHG-1, CHG-4 and KYC dates follow. Untick anything you don&rsquo;t want.</p>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {d.plan.changes.map((ch) => (
              <li key={ch.key}>
                <label className="flex gap-3 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0 accent-brand"
                    checked={ticked.has(ch.key)}
                    onChange={(e) => {
                      const next = new Set(ticked);
                      if (e.target.checked) next.add(ch.key);
                      else next.delete(ch.key);
                      setTicked(next);
                    }}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm text-fg">{ch.title}</span>
                    <span className="block text-xs text-fg-muted break-words">{ch.detail}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => run("apply", { action: "apply", keys: [...ticked] })} disabled={ticked.size === 0 || Boolean(busy)}>
              Apply {ticked.size} change{ticked.size === 1 ? "" : "s"}
            </Button>
            <Link href={`/filings/${d.client.slug}`} className="text-sm text-fg-secondary hover:text-fg underline underline-offset-2">Open the secretarial desk</Link>
          </div>
        </Card>
      )}
      {d.applied && d.applied.length > 0 && (
        <p className="flex items-center gap-2 text-sm text-pos" role="status">
          <Check className="h-4 w-4" aria-hidden /> Applied {d.applied.length} change{d.applied.length === 1 ? "" : "s"}.
          {d.failed && d.failed.length > 0 ? ` ${d.failed.length} couldn't be saved: ${d.failed[0]!.error}` : ""}
        </p>
      )}

      <Card className="p-5 space-y-3">
        <div>
          <h3 className="section-title">Directors and charges from the MCA V3 portal</h3>
          <p className="text-sm text-fg-muted max-w-2xl">
            MCA&rsquo;s open data has no directors or charges. Sign in at{" "}
            <a href="https://www.mca.gov.in/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">mca.gov.in</a>, open Master data, View company or LLP master data, search this CIN, select the whole page (Ctrl+A), copy and paste it here. We read the text you give us; we never sign in to MCA for you.
          </p>
        </div>
        <Field label="Pasted master data" hint={d.pasted ? `Read ${d.pasted.fields} field${d.pasted.fields === 1 ? "" : "s"}, ${d.pasted.directors} director${d.pasted.directors === 1 ? "" : "s"} and ${d.pasted.charges} charge${d.pasted.charges === 1 ? "" : "s"}.` : "PANs in the copied text are not kept."}>
          <Textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Company Name   …&#10;Director/Signatory Details …" className="font-mono text-xs" />
        </Field>
        <Button variant="secondary" onClick={() => run("paste", { action: "paste", text: paste })} disabled={paste.trim().length < 20 || Boolean(busy)}>
          Read pasted data
        </Button>
      </Card>
    </div>
  );
}
