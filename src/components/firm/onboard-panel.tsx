"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { FileUp, Upload } from "lucide-react";
import { Button, Card, Textarea } from "@/components/ui/primitives";
import { parseOnboardingInput, type OnboardRow } from "@/lib/firm/cin";
import { api, type Overview } from "./shared";

const SAMPLE = `Company name,CIN,City,Authorised shares,Founder,Email
Example Robotics Private Limited,U29100KA2021PTC145678,Bengaluru,1000000,Asha Rao,asha@example.com
Sample Foods Private Limited,U15400MH2019PTC321987,Pune,500000,Vikram Shah,`;

type Result = { line: number; name: string; ok: boolean; note: string };

/** Paste CINs or upload a CSV, check every row, then add the clients one by one with progress. */
export function OnboardPanel({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [invite, setInvite] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const rows = useMemo(() => parseOnboardingInput(text, data.clients.map((c) => c.cin)), [text, data.clients]);
  const ready = rows.filter((r) => r.problems.length === 0 && !r.duplicate);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 512_000) return toast.error("Use a CSV under 500 KB.");
    setText(await file.text());
  };

  const run = async () => {
    const out: Result[] = [];
    for (const [i, r] of ready.entries()) {
      setProgress(`Adding ${i + 1} of ${ready.length}`);
      try {
        const res = await api<{ startup: { id: string } }>("/api/startups", { method: "POST", body: JSON.stringify(toPayload(r)) });
        let note = "Added";
        if (invite && r.email) {
          try {
            await api("/api/org/invitations", { method: "POST", body: JSON.stringify({ email: r.email, role: "client_user", startupId: res.startup.id }) });
            note = `Added, invited ${r.email}`;
          } catch (e) {
            note = `Added; invite not sent (${e instanceof Error ? e.message : "error"})`;
          }
        }
        out.push({ line: r.line, name: r.name, ok: true, note });
      } catch (e) {
        out.push({ line: r.line, name: r.name, ok: false, note: e instanceof Error ? e.message : "Failed" });
        // A plan limit stops everything after it, so don't hammer the server.
        if (/plan|limit|upgrade/i.test(String(e))) break;
      }
    }
    setResults(out);
    setProgress(null);
    const ok = out.filter((x) => x.ok).length;
    toast.success(`Added ${ok} client${ok === 1 ? "" : "s"}.`);
    if (ok > 0) setText("");
    await reload();
  };

  return (
    <div className="space-y-4">
      <Card className="p-5 space-y-3">
        <div>
          <h2 className="section-title">Bring your whole book in</h2>
          <p className="text-sm text-fg-muted">
            Paste one CIN per line (add a comma and the company name), or a CSV with a header row. We read the state, year and company type from the CIN; nothing is
            fetched from MCA.
          </p>
        </div>
        <Textarea
          rows={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"U62099TS2025PTC197309, ML Dynamic Solutions Private Limited\nU72900KA2019PTC123456, Example Labs Private Limited"}
          className="font-num text-[13px]"
          aria-label="CINs or CSV"
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="btn btn-secondary btn-sm cursor-pointer">
            <FileUp className="h-4 w-4" /> Upload CSV
            <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          <Button size="sm" variant="ghost" onClick={() => setText(SAMPLE)}>
            Fill a sample
          </Button>
          <label className="flex items-center gap-2 text-sm text-fg-secondary ml-auto">
            <input type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} className="h-4 w-4 accent-[var(--brand)]" />
            Invite the contact email as a client user
          </label>
        </div>
      </Card>

      {rows.length > 0 && (
        <Card className="p-0 overflow-hidden">
          <div className="px-5 py-3 flex flex-wrap items-center gap-2 border-b border-line">
            <p className="text-sm text-fg">
              <span className="font-semibold">{ready.length}</span> ready
              {rows.length - ready.length > 0 && <span className="text-fg-muted"> · {rows.length - ready.length} need a fix or are already clients</span>}
            </p>
            <Button className="ml-auto" onClick={run} disabled={ready.length === 0 || Boolean(progress)}>
              <Upload className="h-4 w-4" /> {progress ? `${progress}…` : `Add ${ready.length} client${ready.length === 1 ? "" : "s"}`}
            </Button>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-fg-muted border-b border-line">
                <th className="px-4 py-2 font-medium">Line</th>
                <th className="px-3 py-2 font-medium">Company</th>
                <th className="px-3 py-2 font-medium">From the CIN</th>
                <th className="px-4 py-2 font-medium">Check</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.line} className="border-b border-line last:border-0">
                  <td className="px-4 py-2.5 font-num text-fg-muted">{r.line}</td>
                  <td className="px-3 py-2.5">
                    <span className="text-fg">{r.name || "—"}</span>
                    <span className="block text-xs font-num text-fg-muted">{r.cin}</span>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-fg-secondary">{r.problems.length === 0 ? `${r.state} · ${r.incorporationYear} · ${r.stage} · ${r.sector}` : ""}</td>
                  <td className="px-4 py-2.5 text-xs">
                    {r.duplicate ? (
                      <span className="text-fg-muted">Already a client</span>
                    ) : r.problems.length ? (
                      <span className="text-late">{r.problems.join("; ")}</span>
                    ) : (
                      <span className="text-pos">Ready</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {results.length > 0 && (
        <Card className="p-5">
          <h3 className="section-title mb-2">Last import</h3>
          <ul className="space-y-1 text-sm">
            {results.map((r) => (
              <li key={r.line} className={r.ok ? "text-fg-secondary" : "text-late"}>
                {r.name}: {r.note}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function toPayload(r: OnboardRow) {
  return {
    name: r.name,
    cin: r.cin,
    sector: r.sector,
    city: r.city,
    state: r.state,
    stage: r.stage,
    incorporationYear: r.incorporationYear,
    authorisedShares: r.authorisedShares,
    founderName: r.founderName,
  };
}
