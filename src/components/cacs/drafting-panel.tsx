"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import {
  fieldVisible,
  parseTemplateFile,
  renderTemplate,
  resolveDefault,
  todayIso,
  type RenderContext,
  type TemplateDef,
  type TemplateIndexEntry,
} from "@/lib/templates/engine";
import { api } from "@/components/firm/shared";
import { logGeneratedDocument } from "@/lib/audit/client";

interface LookupCompany {
  cin: string;
  name: string;
  address: string;
  city: string;
  email: string;
  status?: string;
  asOf?: string;
  incorporatedOn?: string;
  directors: Array<{ name: string; din: string; designation: string; email: string }>;
}
interface Lookup {
  source: "client" | "mca" | "none";
  startupId: string | null;
  company?: LookupCompany;
  connected?: boolean;
  message?: string;
  decoded?: { state: string; year: number; type: string; listed: boolean } | null;
}

const blankCompany: LookupCompany = { cin: "", name: "", address: "", city: "", email: "", directors: [] };

/** Board-resolution templates from the shared template library (fetched, never bundled). */
const RESOLUTION_SHELVES = new Set(["board", "meetings", "directors", "shareholders"]);

/** Turns the library's markup into plain text for e-signing and sharing. */
function plain(text: string): string {
  return text
    .replace(/\[\[sign:([^|\]]*)\|?([^\]]*)\]\]/g, (_m, n: string, t: string) => `\n\n______________________\n${n.trim()}${t.trim() ? `\n${t.trim()}` : ""}`)
    .replace(/\[\[blank:([^\]]+)\]\]/g, "[$1]")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export default function DraftingPanel({ clients }: { clients: Array<{ id: string; name: string; cin: string }> }) {
  const [cin, setCin] = useState("");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [company, setCompany] = useState<LookupCompany>(blankCompany);
  const [startupId, setStartupId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [index, setIndex] = useState<TemplateIndexEntry[]>([]);
  const [mode, setMode] = useState<"template" | "ai">("template");
  const [tplId, setTplId] = useState("");
  const [tpl, setTpl] = useState<TemplateDef | null>(null);
  const [instruction, setInstruction] = useState("");

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [signers, setSigners] = useState<Array<{ name: string; email: string; role: string }>>([]);
  const [circular, setCircular] = useState(false);
  const [links, setLinks] = useState<Array<{ name: string; url: string | null; emailed: boolean }> | null>(null);

  useEffect(() => {
    fetch("/doc-templates/index.json")
      .then((r) => r.json())
      .then((j: { templates: TemplateIndexEntry[] }) => setIndex(j.templates.filter((t) => RESOLUTION_SHELVES.has(t.shelf) || /resolution/i.test(t.title))))
      .catch(() => setIndex([]));
  }, []);

  useEffect(() => {
    if (!tplId) return;
    let live = true;
    fetch(`/doc-templates/t/${encodeURIComponent(tplId)}.md`)
      .then((r) => r.text())
      .then((raw) => {
        if (!live) return;
        const def = parseTemplateFile(raw);
        setTpl(def);
        setTitle(def.title);
      })
      .catch(() => toast.error("Couldn't open that template."));
    return () => {
      live = false;
    };
  }, [tplId]);

  const ctx: RenderContext = useMemo(() => {
    const dirs = company.directors;
    const first = dirs[0];
    return {
      company: { name: company.name, cin: company.cin, address: company.address, city: company.city, email: company.email, jurisdiction: "IN" },
      signatory: { name: first?.name ?? "", title: first ? "Director" : "", din: first?.din ?? "", email: first?.email ?? "" },
      directors: dirs.map((d) => `${d.name}${d.din ? ` (DIN ${d.din})` : ""}`).join("\n"),
      directorCount: String(dirs.length || ""),
      today: todayIso(),
    };
  }, [company]);

  // Only the user's edits are stored; defaults that read the company ("=company.name") follow the company.
  const [edits, setValues] = useState<Record<string, string>>({});
  const values = useMemo(() => {
    const out: Record<string, string> = {};
    for (const f of tpl?.fields ?? []) out[f.key] = edits[f.key] ?? resolveDefault(f, ctx);
    return out;
  }, [tpl, ctx, edits]);

  const preview = useMemo(() => (tpl ? plain(renderTemplate(tpl.body, { ...ctx, ...values }).text) : ""), [tpl, ctx, values]);

  const runLookup = async () => {
    setBusy("cin");
    setLinks(null);
    try {
      const r = await api<Lookup>(`/api/cacs?view=cin&cin=${encodeURIComponent(cin)}`);
      setLookup(r);
      setStartupId(r.startupId);
      if (r.company) {
        setCompany({ ...blankCompany, ...r.company, cin: r.company.cin || cin.toUpperCase() });
        setSigners(r.company.directors.slice(0, 6).map((d) => ({ name: d.name, email: d.email, role: "Director" })));
      } else {
        setCompany({ ...blankCompany, cin: cin.toUpperCase() });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Lookup failed.");
    } finally {
      setBusy(null);
    }
  };

  const aiDraft = async () => {
    setBusy("ai");
    try {
      const facts = [
        company.name && `Name: ${company.name}`,
        company.cin && `CIN: ${company.cin}`,
        company.address && `Registered office: ${company.address}`,
        company.directors.length ? `Directors: ${company.directors.map((d) => `${d.name}${d.din ? ` (DIN ${d.din})` : ""}`).join("; ")}` : "",
      ]
        .filter(Boolean)
        .join(". ");
      const r = await api<{ body: string }>("/api/cacs", { method: "POST", body: JSON.stringify({ action: "ai_draft", instruction, facts }) });
      setBody(r.body);
      if (!title) setTitle(instruction.slice(0, 80));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "AI drafting failed.");
    } finally {
      setBusy(null);
    }
  };

  const polish = async () => {
    setBusy("polish");
    try {
      const r = await api<{ body: string; generator: string }>("/api/cacs", { method: "POST", body: JSON.stringify({ action: "polish", body }) });
      setBody(r.body);
      toast.success(r.generator.startsWith("local") ? "AI isn't available right now; nothing changed." : "Wording tidied. Check every line.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't polish.");
    } finally {
      setBusy(null);
    }
  };

  const send = async (kind: "send_sign" | "share") => {
    if (!startupId) return;
    setBusy(kind);
    try {
      if (kind === "share") {
        await api("/api/cacs", { method: "POST", body: JSON.stringify({ action: "share", startupId, title, body }) });
        toast.success(`Shared with ${company.name}. It's in their documents.`);
      } else {
        const r = await api<{ delivery: Array<{ name: string; url: string | null; emailed: boolean }> }>("/api/cacs", {
          method: "POST",
          body: JSON.stringify({ action: "send_sign", startupId, title, body, signers: signers.filter((s) => s.name && s.email), kind: circular ? "circular_resolution" : "document" }),
        });
        setLinks(r.delivery);
        toast.success(r.delivery.every((d) => d.emailed) ? "Sent for signature." : "Ready to sign. Send each person their link below.");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send.");
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
    try {
      await logGeneratedDocument({ kind: "resolution_draft", title: title || "Resolution", format: "txt", content: blob });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download stopped.");
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(title || "resolution").replace(/[^\w.-]+/g, "-").slice(0, 60)}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const fields = tpl?.fields.filter((f) => fieldVisible(f, values) && !f.advanced) ?? [];
  const validSigners = signers.filter((s) => s.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim()));

  return (
    <div className="space-y-4">
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="section-title">Company</h2>
          <p className="text-xs text-fg-muted">Type a CIN. A client&apos;s details come from your records; any other company&apos;s from MCA.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <Select
            aria-label="Pick a client"
            value=""
            onChange={(e) => {
              const c = clients.find((x) => x.id === e.target.value);
              if (c?.cin) setCin(c.cin);
            }}
            className="sm:w-56"
          >
            <option value="">Pick a client…</option>
            {clients.filter((c) => c.cin).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input value={cin} onChange={(e) => setCin(e.target.value.toUpperCase())} placeholder="U72900KA2021PTC123456" className="font-mono sm:flex-1" aria-label="CIN" maxLength={25} />
          <Button variant="secondary" onClick={() => void runLookup()} disabled={cin.trim().length < 8 || busy === "cin"}>
            {busy === "cin" ? "Looking up…" : "Fetch details"}
          </Button>
        </div>
        {lookup?.source === "none" && (
          <p className="text-sm text-fg-secondary">
            {lookup.message}
            {lookup.decoded && ` From the CIN itself: ${lookup.decoded.type}, ${lookup.decoded.state}, incorporated ${lookup.decoded.year}.`}
          </p>
        )}
        {lookup?.source === "mca" && <p className="text-xs text-fg-muted">From MCA master data{lookup.company?.asOf ? `, as of ${lookup.company.asOf}` : ""}{company.status ? ` · ${company.status}` : ""}. Directors are not in MCA&rsquo;s open data, so add them by hand. Check before use.</p>}
        {lookup && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Company name">
              <Input value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} />
            </Field>
            <Field label="City">
              <Input value={company.city} onChange={(e) => setCompany({ ...company, city: e.target.value })} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Registered office">
                <Input value={company.address} onChange={(e) => setCompany({ ...company, address: e.target.value })} />
              </Field>
            </div>
          </div>
        )}
      </Card>

      {lookup && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="section-title">Draft</h2>
            <div className="inline-flex rounded-full p-0.5 bg-surface-subtle border border-line text-xs" role="tablist">
              {(
                [
                  ["template", "From a template"],
                  ["ai", "With AI"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={mode === id}
                  onClick={() => setMode(id)}
                  className={`rounded-full px-3 py-1.5 font-semibold cursor-pointer ${mode === id ? "bg-surface-solid text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {mode === "template" ? (
            <>
              <Field label="Template">
                <Select value={tplId} onChange={(e) => setTplId(e.target.value)}>
                  <option value="">Choose a resolution…</option>
                  {index.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </Select>
              </Field>
              {tpl && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {fields.map((f) => (
                    <Field key={f.key} label={f.label} hint={f.help}>
                      {f.type === "select" ? (
                        <Select value={values[f.key] ?? ""} onChange={(e) => setValues({ ...edits, [f.key]: e.target.value })}>
                          {(f.options ?? []).map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </Select>
                      ) : f.type === "textarea" ? (
                        <Textarea rows={3} value={values[f.key] ?? ""} onChange={(e) => setValues({ ...edits, [f.key]: e.target.value })} placeholder={f.placeholder} />
                      ) : (
                        <Input
                          type={f.type === "date" ? "date" : "text"}
                          value={values[f.key] ?? ""}
                          onChange={(e) => setValues({ ...edits, [f.key]: e.target.value })}
                          placeholder={f.placeholder}
                        />
                      )}
                    </Field>
                  ))}
                </div>
              )}
              {tpl && (
                <div className="flex justify-end">
                  <Button variant="secondary" onClick={() => setBody(preview)}>
                    Use this draft
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <Field label="What should the resolution do?" hint="AI writes a first draft and leaves [brackets] for anything it wasn't told. Check every line.">
                <Textarea rows={3} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Approve opening a current account with HDFC Bank, Koramangala, operated jointly by any two directors." maxLength={1500} />
              </Field>
              <div className="flex justify-end">
                <Button variant="secondary" onClick={() => void aiDraft()} disabled={instruction.trim().length < 10 || busy === "ai"}>
                  {busy === "ai" ? "Drafting…" : "Draft with AI"}
                </Button>
              </div>
            </>
          )}
        </Card>
      )}

      {body && (
        <Card className="p-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field label="Title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
            </Field>
            <button type="button" onClick={() => void polish()} disabled={busy === "polish"} className="text-sm underline underline-offset-4 text-fg cursor-pointer sm:mb-2.5">
              {busy === "polish" ? "Polishing…" : "Tidy wording with AI"}
            </button>
          </div>
          <Textarea rows={16} value={body} onChange={(e) => setBody(e.target.value)} className="font-mono text-[13px] leading-relaxed" aria-label="Resolution text" />

          {startupId ? (
            <div className="space-y-3 border-t border-line pt-4">
              <h3 className="text-sm font-semibold text-fg">Send for signature</h3>
              {signers.map((s, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_8rem_auto] items-center">
                  <Input value={s.name} onChange={(e) => setSigners(signers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Name" aria-label="Signer name" />
                  <Input type="email" value={s.email} onChange={(e) => setSigners(signers.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} placeholder="Email" aria-label="Signer email" />
                  <Input value={s.role} onChange={(e) => setSigners(signers.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} placeholder="Director" aria-label="Signer role" />
                  <button type="button" aria-label={`Remove ${s.name || "signer"}`} onClick={() => setSigners(signers.filter((_, j) => j !== i))} className="btn btn-ghost btn-icon btn-sm">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex flex-wrap items-center gap-4 text-sm">
                  <button type="button" onClick={() => setSigners([...signers, { name: "", email: "", role: "Director" }])} className="inline-flex items-center gap-1 underline underline-offset-4 text-fg cursor-pointer">
                    <Plus className="h-4 w-4" aria-hidden /> Add a signer
                  </button>
                  <label className="inline-flex items-center gap-2 text-fg-secondary">
                    <input type="checkbox" checked={circular} onChange={(e) => setCircular(e.target.checked)} className="accent-[var(--brand)]" />
                    Circular resolution (section 175)
                  </label>
                </span>
                <Button onClick={() => void send("send_sign")} disabled={validSigners.length === 0 || validSigners.length !== signers.length || !title.trim() || busy === "send_sign"}>
                  {busy === "send_sign" ? "Sending…" : "Send for signature"}
                </Button>
              </div>
              <p className="text-xs text-fg-muted">
                Or{" "}
                <button type="button" onClick={() => void send("share")} className="underline underline-offset-4 text-fg cursor-pointer" disabled={busy === "share"}>
                  share it straight with {company.name || "the company"}
                </button>{" "}
                as a document, or{" "}
                <button type="button" onClick={download} className="underline underline-offset-4 text-fg cursor-pointer">
                  download it
                </button>
                .
              </p>
              {links && links.some((l) => l.url) && (
                <ul className="text-xs space-y-1">
                  {links.filter((l) => l.url).map((l) => (
                    <li key={l.url!} className="flex flex-col sm:flex-row sm:gap-2">
                      <span className="text-fg-secondary">{l.name}:</span>
                      <span className="font-mono break-all text-fg">{l.url}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="text-sm text-fg-secondary border-t border-line pt-4">
              This company isn&apos;t your client yet, so you can{" "}
              <button type="button" onClick={download} className="underline underline-offset-4 text-fg cursor-pointer">
                download the draft
              </button>
              . Add it on the Add clients tab to send it for signature or share it with them here.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
