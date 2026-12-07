"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Paperclip } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { api, fmtDate, StatusChip, todayIso, type DocRequest } from "./shared";
import { BrandPreview } from "./branding-panel";

interface Company {
  id: string;
  slug: string;
  name: string;
}
interface Payload {
  company: Company;
  requests: DocRequest[];
  branding: { displayName: string; logoDataUrl: string; brandColor: string; tagline: string; supportEmail: string } | null;
  fees?: Array<{ id: string; description: string; amountPaise: number; dueDate: string; payNote: string }>;
}

const inr = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** What the company's CA/CS has asked for, with a place to answer each item. */
export default function ClientRequests({ companies, initialSlug }: { companies: Company[]; initialSlug: string | null }) {
  const [slug, setSlug] = useState(initialSlug && companies.some((c) => c.slug === initialSlug) ? initialSlug : (companies[0]?.slug ?? ""));
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!slug) return;
    try {
      setData(await api<Payload>(`/api/startups/${encodeURIComponent(slug)}/requests`, { method: "GET" }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load requests.");
    }
  }, [slug]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  if (companies.length === 0) {
    return (
      <div className="page">
        <Card className="p-8 text-center space-y-2">
          <p className="section-title">No document requests</p>
          <p className="text-sm text-fg-muted">When your CA or CS asks your company for papers, they show up here.</p>
        </Card>
      </div>
    );
  }

  const open = data?.requests.filter((r) => r.status === "open") ?? [];
  const rest = data?.requests.filter((r) => r.status !== "open") ?? [];
  const color = data?.branding && /^#[0-9a-fA-F]{6}$/.test(data.branding.brandColor) ? data.branding.brandColor : null;

  return (
    <div className="page space-y-6" style={color ? ({ "--brand": color } as React.CSSProperties) : undefined}>
      <header className="flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Document requests</p>
          <h1 className="page-title text-fg">What your CA/CS needs</h1>
        </div>
        {companies.length > 1 && (
          <div className="sm:w-64">
            <Select value={slug} onChange={(e) => setSlug(e.target.value)} aria-label="Company">
              {companies.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </header>

      {data?.branding && (
        <div className="max-w-md">
          <BrandPreview b={data.branding} />
          {data.branding.supportEmail && (
            <p className="mt-2 text-xs text-fg-muted">
              Questions?{" "}
              <a className="underline" href={`mailto:${data.branding.supportEmail}`}>
                {data.branding.supportEmail}
              </a>
            </p>
          )}
        </div>
      )}

      {error && <Card className="p-5 text-sm text-late">{error}</Card>}
      {!data && !error && <div className="skeleton h-40 rounded-2xl" />}

      {data && (
        <>
          <section className="space-y-3">
            <h2 className="section-title">
              Waiting on you {open.length > 0 && <span className="text-fg-muted font-normal">· {open.length}</span>}
            </h2>
            {open.length === 0 ? (
              <Card className="p-5 flex items-center gap-3 text-sm text-fg-secondary">
                <CheckCircle2 className="h-5 w-5 text-pos" /> You’re all caught up.
              </Card>
            ) : (
              open.map((r) => <Answer key={r.id} r={r} slug={data.company.slug} onDone={load} />)
            )}
          </section>
          {data.fees && data.fees.length > 0 && (
            <section className="space-y-3">
              <h2 className="section-title">Fees from your CA/CS</h2>
              <Card className="p-0 overflow-hidden">
                <ul className="divide-y divide-line">
                  {data.fees.map((f) => {
                    const late = f.dueDate < todayIso();
                    return (
                      <li key={f.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-fg break-words">{f.description}</span>
                          {f.payNote && <span className="block text-xs text-fg-muted break-words">{f.payNote}</span>}
                        </span>
                        <span className="font-num font-semibold text-fg">{inr(f.amountPaise)}</span>
                        <span className={`text-xs ${late ? "text-late font-semibold" : "text-fg-muted"}`}>
                          {late ? "Overdue since" : "Due"} {fmtDate(f.dueDate)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
              <p className="text-xs text-fg-muted">Pay your CA/CS directly. They mark it paid here once they receive it.</p>
            </section>
          )}
          <AskCompliance slug={data.company.slug} />
          {rest.length > 0 && (
            <section className="space-y-3">
              <h2 className="section-title">Sent</h2>
              <Card className="p-0 overflow-hidden">
                <ul className="divide-y divide-line">
                  {rest.map((r) => (
                    <li key={r.id} className="p-4 flex flex-wrap items-center gap-2">
                      <StatusChip status={r.status} dueDate={r.dueDate} />
                      <span className="text-sm text-fg">{r.title}</span>
                      <span className="ml-auto text-xs text-fg-muted">{r.respondedAt ? `Sent ${fmtDate(r.respondedAt)}` : ""}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Answer({ r, slug, onDone }: { r: DocRequest; slug: string; onDone: () => Promise<void> }) {
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const late = r.dueDate < todayIso();

  const send = async () => {
    setBusy(true);
    try {
      let fileId: string | null = null;
      if (file) {
        // The file goes into the company's own document vault first; the request just points at it.
        const form = new FormData();
        form.set("file", file);
        form.set("category", "other");
        form.set("description", `Sent for the CA/CS request “${r.title}”`);
        const res = await fetch(`/api/startups/${encodeURIComponent(slug)}/files`, { method: "POST", body: form });
        const body = (await res.json().catch(() => ({}))) as { file?: { id: string }; error?: string };
        if (!res.ok || !body.file?.id) throw new Error(body.error || "Upload failed");
        fileId = body.file.id;
      }
      await api(`/api/startups/${encodeURIComponent(slug)}/requests`, { method: "POST", body: JSON.stringify({ id: r.id, note, fileId }) });
      toast.success("Sent to your CA/CS.");
      await onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip status={r.status} dueDate={r.dueDate} />
        <span className="font-semibold text-fg">{r.title}</span>
        <span className={`ml-auto text-xs ${late ? "text-late font-semibold" : "text-fg-muted"}`}>Due {fmtDate(r.dueDate)}</span>
      </div>
      {r.details && <p className="text-sm text-fg-secondary whitespace-pre-line">{r.details}</p>}
      <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note (optional)" maxLength={2000} aria-label="Note" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn btn-secondary btn-sm cursor-pointer">
          <Paperclip className="h-4 w-4" /> {file ? file.name.slice(0, 32) : "Attach a file"}
          <input type="file" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <Button className="ml-auto" onClick={send} disabled={busy || (!note.trim() && !file)}>
          {busy ? "Sending…" : "Send"}
        </Button>
      </div>
    </Card>
  );
}

/** The company asks its CA/CS firm for a compliance; it lands in the firm's "Client requests" table. */
function AskCompliance({ slug }: { slug: string }) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await api("/api/cacs", { method: "POST", body: JSON.stringify({ action: "client_request", slug, title, dueDate: dueDate || null, note }) });
      toast.success("Sent to your CA/CS.");
      setTitle("");
      setDueDate("");
      setNote("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-3">
      <h2 className="section-title">Ask your CA/CS for a compliance</h2>
      <Card className="p-5 space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
          <Field label="What do you need?">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="File DIR-12 for our new director" maxLength={200} />
          </Field>
          <Field label="Needed by (optional)">
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything they should know (optional)" maxLength={1000} aria-label="Note for your CA/CS" />
        <div className="flex justify-end">
          <Button onClick={() => void send()} disabled={busy || title.trim().length < 3}>
            {busy ? "Sending…" : "Send request"}
          </Button>
        </div>
      </Card>
    </section>
  );
}
