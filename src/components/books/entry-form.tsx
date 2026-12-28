"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { CheckedForm } from "@/components/ui/checked-form";
import type { Refusal } from "@/components/ui/field-errors";
import { Field, Input, Select, Textarea } from "@/components/ui/primitives";
import type { Preview } from "@/lib/books/change";
import { readUpload } from "@/lib/books/files";
import { buildArgs, emptyLine, fieldsNow, formOf, UNITS, type ChangeName, type FormField, type Line } from "@/lib/books/forms";
import type { Entry } from "@/lib/books/entry";
import { CheckAndPost, Problem, send } from "./check-and-post";
import { textLink } from "./daily-parts";

/** Every change to the books: fill in, see what MyCA will post, confirm. Nothing is worked out in the browser. */
export function EntryForm({ slug, name, entry, backHref, backLabel, againHref }: {
  slug: string;
  name: ChangeName;
  entry: Entry;
  backHref: string;
  backLabel: string;
  againHref?: string;
}) {
  const form = formOf(name);
  const [values, setValues] = useState(entry.values);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [file, setFile] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<{ file: File; sha256: string } | null>(null);
  /** The last photo taken here. The file button above only names files chosen with it. */
  const [photo, setPhoto] = useState<File | null>(null);
  const [checked, setChecked] = useState<{ args: Record<string, unknown>; key: string; preview: Preview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [note, setNote] = useState("");
  const api = `/api/startups/${slug}/books`;

  const set = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));
  const setLine = (i: number, key: keyof Line, value: string) => setLines((all) => all.map((l, n) => (n === i ? { ...l, [key]: value } : l)));

  const asked = fieldsNow(form, values, entry.fixed);
  /** What the row decides, and what a chosen answer brings with it, such as the invoice's customer. */
  const fixed = Object.assign({ ...entry.fixed }, ...asked.map((f) => entry.choices[f.name]?.find((c) => c.value === values[f.name])?.also));

  /** Sends the file once, and gives back its mark. */
  const upload = async (picked: File): Promise<{ sha256: string } | Refusal> => {
    if (uploaded?.file === picked) return uploaded;
    const read = await readUpload(picked, Boolean(form.file?.papers));
    if ("error" in read) return { error: read.error, details: { file: [read.error] } };
    const r = await send<{ sha256: string }>(`${api}/upload`, { name: picked.name, content: read.content });
    if (!r.ok) return { error: r.error };
    setUploaded({ file: picked, sha256: r.data.sha256 });
    return r.data;
  };

  const check = async (): Promise<Refusal | void> => {
    // Look for gaps before the file is sent anywhere.
    const build = (mark?: string) => buildArgs(name, file ? { ...values, fileName: file.name } : values, form.lines ? lines : [], { ...fixed, ...(mark ? { documentSha256: mark } : {}) }, entry.values);
    const dry = build(file ? "x" : undefined);
    if (!dry.ok) return { error: dry.error, ...(dry.field ? { details: { [dry.field]: [dry.error] } } : {}) };
    setBusy(true);
    try {
      const sent = file ? await upload(file) : null;
      if (sent && !("sha256" in sent)) return sent;
      const built = build(sent?.sha256);
      if (!built.ok) return { error: built.error };
      const r = await send<Preview>(`${api}/preview`, { page: form.page, name, args: built.args });
      if (!r.ok) return { error: r.error };
      setError(null);
      setChecked({ args: built.args, key: crypto.randomUUID(), preview: r.data });
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!checked) return;
    setBusy(true);
    setError(null);
    const sources = file && uploaded ? [{ sha256: uploaded.sha256, label: file.name.slice(0, 160) }] : [];
    const r = await send(`${api}/drafts`, { page: form.page, name, args: checked.args, note, key: checked.key, sources });
    setBusy(false);
    if (r.ok) setSaved(true);
    else setError(r.error);
  };

  if (saved) {
    return (
      <section className="surface-card max-w-2xl space-y-4 p-5 sm:p-6" role="status">
        <h2 className="section-title">Saved for later</h2>
        <p className="text-[15px] text-fg-secondary">Nothing in the books has changed. It waits under Needs you until someone checks and posts it.</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href={backHref} className="btn btn-primary">{backLabel}</Link>
          <Link href={`/books/${slug}/needs-you`} className={textLink}>See what needs you</Link>
        </div>
      </section>
    );
  }

  if (checked) {
    return (
      <div className="space-y-4">
        <CheckAndPost
          slug={slug}
          confirmLabel={form.confirm}
          preview={checked.preview}
          onPreview={(preview) => setChecked({ ...checked, preview })}
          onCheckAgain={() => void check().then((refused) => refused && setError(refused.error ?? null))}
          backHref={backHref}
          backLabel={backLabel}
          againHref={againHref}
        >
          <button type="button" className={textLink} onClick={() => { setChecked(null); setSaving(false); setError(null); }}>Change it</button>
          {!saving && <button type="button" className={textLink} onClick={() => setSaving(true)}>Save for later</button>}
        </CheckAndPost>
        {error && !saving && <Problem>{error}</Problem>}
        {saving && (
          <form onSubmit={save} className="surface-card max-w-2xl space-y-4 p-5 sm:p-6">
            <Field label="Note for whoever checks it (optional)">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} />
            </Field>
            {error && <Problem>{error}</Problem>}
            <button type="submit" className="btn btn-secondary" disabled={busy}>{busy ? "Saving…" : "Save as a draft"}</button>
          </form>
        )}
      </div>
    );
  }

  const input = (f: FormField) => {
    const common = { value: values[f.name] ?? "", required: !f.optional };
    const choices = entry.choices[f.name] ?? f.choices ?? [];
    if (f.kind === "choice") {
      return (
        <Select {...common} onChange={(e) => set(f.name, e.target.value)}>
          <option value="" disabled>Choose</option>
          {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </Select>
      );
    }
    if (f.kind === "long") return <Textarea {...common} rows={3} maxLength={f.max} onChange={(e) => set(f.name, e.target.value)} />;
    const number = f.kind === "money" || f.kind === "number" ? "decimal" : f.kind === "pin" ? "numeric" : undefined;
    return <Input {...common} type={f.kind === "date" ? "date" : "text"} inputMode={number} maxLength={f.max} autoComplete="off" onChange={(e) => set(f.name, e.target.value)} />;
  };

  return (
    <CheckedForm onSend={check} className="max-w-2xl space-y-4">
      <section className="surface-card space-y-5 p-5 sm:p-6">
        {entry.about && <p className="break-words text-[15px] font-medium text-fg">{entry.about}</p>}
        {entry.detail && <p className="break-words text-[14px] text-fg-secondary">{entry.detail}</p>}
        {form.file && (
          <Field label={form.file.label} name="file">
            <input type="file" accept={form.file.papers ? "application/pdf,image/jpeg,image/png" : ".csv,.txt,text/csv,text/plain"} required={!form.file.optional && !file} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full min-w-0 text-[14px] text-fg-secondary file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border file:border-line-strong file:bg-surface-solid file:px-4 file:text-[14px] file:font-medium file:text-fg" />
            <span className="mt-1.5 block text-[13px] font-normal text-fg-muted">{form.file.hint}</span>
          </Field>
        )}
        {form.file?.papers && (
          <label className={`${textLink} hidden cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 pointer-coarse:inline-flex`}>
            {photo && photo === file ? "Photo added. Take it again" : "Take a photo of it"}
            <input type="file" accept="image/jpeg,image/png" capture="environment" className="sr-only" onChange={(e) => { const shot = e.target.files?.[0]; if (shot) { setFile(shot); setPhoto(shot); } }} />
          </label>
        )}
        {asked.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {asked.map((f) => (
              <div key={f.name} className={f.kind === "long" ? "sm:col-span-2" : undefined}>
                <Field label={f.label} name={f.name}>
                  {input(f)}
                  {f.hint && <span className="mt-1.5 block text-[13px] font-normal text-fg-muted">{f.hint}</span>}
                </Field>
              </div>
            ))}
          </div>
        )}
        {!form.lines && <CheckButton busy={busy} />}
      </section>
      {form.lines && (
        <section className="surface-card space-y-5 p-5 sm:p-6">
          <h2 className="section-title">What it is for</h2>
          {lines.map((l, i) => (
            <fieldset key={i} className="space-y-3 border-t border-line pt-4 first-of-type:border-0 first-of-type:pt-0">
              <legend className="sr-only">Line {i + 1}</legend>
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1"><Field label="Description"><Input required value={l.description} maxLength={200} onChange={(e) => setLine(i, "description", e.target.value)} /></Field></div>
                {lines.length > 1 && <button type="button" className="btn btn-ghost btn-icon shrink-0" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((all) => all.filter((_, n) => n !== i))}><X className="h-5 w-5" aria-hidden /></button>}
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Field label="HSN or SAC"><Input value={l.hsn} inputMode="numeric" maxLength={8} onChange={(e) => setLine(i, "hsn", e.target.value)} /></Field>
                <Field label="Quantity"><Input required value={l.qty} inputMode="decimal" onChange={(e) => setLine(i, "qty", e.target.value)} /></Field>
                <Field label="Unit"><Select value={l.unit} onChange={(e) => setLine(i, "unit", e.target.value)}>{UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</Select></Field>
                <Field label="Rate, ₹"><Input required value={l.rate} inputMode="decimal" onChange={(e) => setLine(i, "rate", e.target.value)} /></Field>
                <Field label="GST, %"><Input required value={l.gstRate} inputMode="decimal" onChange={(e) => setLine(i, "gstRate", e.target.value)} /></Field>
              </div>
            </fieldset>
          ))}
          <button type="button" className={`${textLink} gap-1.5`} onClick={() => setLines((all) => [...all, emptyLine()])}><Plus className="h-4 w-4" aria-hidden />Add a line</button>
          <CheckButton busy={busy} />
        </section>
      )}
    </CheckedForm>
  );
}

function CheckButton({ busy }: { busy: boolean }) {
  return (
    <div className="space-y-3">
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Checking…" : "See what will be posted"}</button>
      <p className="text-[13px] text-fg-muted">Nothing is posted until you confirm.</p>
    </div>
  );
}
