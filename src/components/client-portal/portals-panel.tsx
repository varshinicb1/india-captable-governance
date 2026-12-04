"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, Copy, ExternalLink, FileText, Lock, Mail, Phone, Plus, Trash2, Upload, X } from "lucide-react";
import { Button, Card, Field, Input, Modal, Select } from "@/components/ui/primitives";
import { ACCEPT_ATTRIBUTE } from "@/lib/files/policy";
import { CLIENT_KIND_LABELS, CLIENT_KINDS, FOLDER_LABELS, formatBytes, PORTAL_FOLDERS, type ClientKind, type PortalFolder } from "@/lib/client-portal/rules";

interface ClientRow {
  id: string;
  slug: string;
  name: string;
  kind: ClientKind;
  startupId: string | null;
  reference: string;
  status: "active" | "archived";
  contacts: number;
  files: number;
  bytes: number;
  lastVisitAt: string | null;
}
interface Overview {
  firm: { id: string; name: string; slug: string };
  clients: ClientRow[];
  companies: Array<{ id: string; name: string; cin: string }>;
  plan: { enabled: boolean; readOnly: boolean; planName: string; upgradeName: string; quotaBytes: number };
  storage: { usedBytes: number; quotaBytes: number };
  signIn: { email: boolean; sms: boolean; google: boolean };
  can: { manage: boolean; upload: boolean; delete: boolean; revoke: boolean; rename: boolean };
}
interface Contact {
  id: string;
  kind: "email" | "phone";
  value: string;
  masked: string;
  label: string;
}
interface FileRow {
  id: string;
  name: string;
  folder: PortalFolder;
  folderLabel: string;
  fy: string;
  note: string;
  sizeBytes: number;
  uploadedVia: "firm" | "client";
  createdAt: string;
}
interface LogRow {
  at: string;
  actor: string;
  actorKind: string;
  action: string;
  fileName: string | null;
  detail: string;
  ip: string;
  country: string;
}
interface Detail {
  client: ClientRow;
  portalPath: string | null;
  contacts: Contact[];
  files: FileRow[];
  log: LogRow[];
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: init?.body instanceof FormData ? init.headers : { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "Never";

const ACTION_LABELS: Record<string, string> = {
  "signin.ok": "Signed in",
  "signin.failed": "Wrong or expired code",
  "signin.denied": "Refused: not on the list",
  "signin.code_sent": "Code sent",
  "file.downloaded": "Opened",
  "file.uploaded": "Uploaded",
  "file.deleted": "Deleted",
  "contact.added": "Allowed to sign in",
  "contact.removed": "Removed from sign-in",
};

export default function PortalsPanel() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api<Overview>("/api/firm/portal"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load client portals.");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  if (error) return <Card className="p-6 text-sm text-fg-secondary">{error}</Card>;
  if (!data) return <div className="skeleton h-72 rounded-2xl" aria-busy />;
  if (openId) return <ClientDetail id={openId} overview={data} back={() => { setOpenId(null); void load(); }} />;

  const rows = data.clients.filter((c) => (showArchived ? c.status === "archived" : c.status === "active"));
  const pct = data.storage.quotaBytes ? Math.min(100, Math.round((data.storage.usedBytes / data.storage.quotaBytes) * 100)) : 0;

  return (
    <div className="space-y-4">
      <Card className="p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="section-title text-fg">Client portals</h2>
            <p className="text-sm text-fg-muted mt-1">
              Each client gets a private page with all their documents. Only the emails and mobile numbers you list can open it, with a one-time code
              {data.signIn.google ? " or Google" : ""}.
            </p>
          </div>
          {data.can.manage && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" aria-hidden /> Add client
            </Button>
          )}
        </div>
        {!data.plan.enabled && (
          <p className="text-sm text-fg-secondary">
            {data.plan.readOnly
              ? "Your workspace is read-only, so you can open existing portals but not add clients or documents. "
              : `Client portals and document storage come with ${data.plan.upgradeName}. `}
            <Link href="/billing" className="underline font-medium text-fg">
              See plans
            </Link>
          </p>
        )}
        {data.plan.enabled && (
          <div>
            <div className="flex justify-between text-xs text-fg-muted">
              <span>Storage used</span>
              <span className="font-num">
                {formatBytes(data.storage.usedBytes)} of {formatBytes(data.storage.quotaBytes)}
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-surface-subtle overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Storage used">
              <div className={`h-full rounded-full ${pct >= 90 ? "bg-due" : "bg-accent"}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
        <FirmAddress overview={data} reload={load} />
        {!data.signIn.sms && <p className="text-xs text-fg-muted">Codes by text message aren&rsquo;t switched on yet, so clients sign in with email{data.signIn.google ? " or Google" : ""} for now.</p>}
      </Card>

      {rows.length === 0 ? (
        <Card className="p-6 text-sm text-fg-secondary">
          {showArchived ? "No archived clients." : "No client portals yet. Add a client (a company, an individual, a trust or anyone else you work for) to give them one."}
        </Card>
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {rows.map((c, i) => (
            <button key={c.id} type="button" onClick={() => setOpenId(c.id)} className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-surface-subtle cursor-pointer">
              <span className="font-num text-xs text-fg-faint w-6 shrink-0">{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-fg truncate">{c.name}</span>
                <span className="block text-xs text-fg-muted truncate">
                  {CLIENT_KIND_LABELS[c.kind]} · /{data.firm.slug}/{c.slug}
                </span>
              </span>
              <span className="hidden sm:block text-xs text-fg-muted text-right shrink-0">
                <span className="font-num">{c.files}</span> files · <span className="font-num">{c.contacts}</span> {c.contacts === 1 ? "person" : "people"}
                <span className="block">Last visit: {fmt(c.lastVisitAt)}</span>
              </span>
            </button>
          ))}
        </Card>
      )}
      <button type="button" className="text-xs text-fg-muted underline cursor-pointer" onClick={() => setShowArchived((v) => !v)}>
        {showArchived ? "Show active clients" : "Show archived clients"}
      </button>

      {adding && <AddClient overview={data} close={() => setAdding(false)} created={(id) => { setAdding(false); setOpenId(id); }} />}
    </div>
  );
}

function FirmAddress({ overview, reload }: { overview: Overview; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [slug, setSlug] = useState(overview.firm.slug);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  if (!editing) {
    return (
      <p className="text-xs text-fg-muted">
        Portal addresses start with <span className="font-mono text-fg-secondary">{origin.replace(/^https?:\/\//, "")}/{overview.firm.slug}/</span>
        {overview.can.rename && (
          <button type="button" className="ml-2 underline cursor-pointer" onClick={() => setEditing(true)}>
            Change
          </button>
        )}
      </p>
    );
  }
  const save = async () => {
    try {
      await api("/api/firm/portal", { method: "POST", body: JSON.stringify({ action: "set_slug", slug }) });
      toast.success("Address changed. Links you shared before stop working.");
      setEditing(false);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't change it.");
    }
  };
  return (
    <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
      <Field label="Firm address" hint="Lowercase letters, numbers and hyphens. Old links stop working.">
        <Input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} maxLength={48} />
      </Field>
      <Button size="sm" onClick={save}>
        Save address
      </Button>
      <button type="button" className="text-xs underline text-fg-muted cursor-pointer" onClick={() => setEditing(false)}>
        Cancel
      </button>
    </div>
  );
}

function AddClient({ overview, close, created }: { overview: Overview; close: () => void; created: (id: string) => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ClientKind>("individual");
  const [startupId, setStartupId] = useState("");
  const [reference, setReference] = useState("");
  const [emails, setEmails] = useState("");
  const [phones, setPhones] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const split = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
      const res = await api<{ client: { id: string }; problems: string[] }>("/api/firm/portal", {
        method: "POST",
        body: JSON.stringify({ action: "create_client", name, kind, startupId: kind === "company" && startupId ? startupId : null, reference, emails: split(emails), phones: split(phones) }),
      });
      if (res.problems.length) toast.warning(`Client added, but: ${res.problems.join("; ")}`);
      else toast.success("Client added with a private portal.");
      created(res.client.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add the client.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onOpenChange={(o) => !o && close()} title="Add a client" description="Any client: a company, an LLP, a person, an HUF, a trust. They get a private portal.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={160} placeholder="Ravi Kumar" />
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Type">
            <Select value={kind} onChange={(e) => setKind(e.target.value as ClientKind)}>
              {CLIENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {CLIENT_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Your reference" hint="Optional: file number, PAN last digits">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
          </Field>
        </div>
        {kind === "company" && overview.companies.length > 0 && (
          <Field label="Link to a company you manage" hint="Optional. Portal events then show in that company's audit trail.">
            <Select value={startupId} onChange={(e) => setStartupId(e.target.value)}>
              <option value="">Not linked</option>
              {overview.companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Emails that may sign in" hint="Separate with commas. They get a one-time code by email.">
          <Input value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="ravi@example.com" />
        </Field>
        <Field label="Mobile numbers that may sign in" hint={overview.signIn.sms ? "10-digit Indian numbers, or with + and the country code." : "Saved now; text-message codes start once they are switched on."}>
          <Input value={phones} onChange={(e) => setPhones(e.target.value)} placeholder="98xxxxxx10" inputMode="tel" />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" disabled={busy || name.trim().length < 2}>
            {busy ? "Adding…" : "Add client"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ClientDetail({ id, overview, back }: { id: string; overview: Overview; back: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"files" | "access" | "activity">("files");
  const load = useCallback(async () => {
    try {
      setD(await api<Detail>(`/api/firm/portal/${id}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load this client.");
    }
  }, [id]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const post = async (body: Record<string, unknown>) => api<{ url?: string }>(`/api/firm/portal/${id}`, { method: "POST", body: JSON.stringify(body) });

  if (error) return <Card className="p-6 text-sm text-fg-secondary">{error}</Card>;
  if (!d) return <div className="skeleton h-72 rounded-2xl" aria-busy />;
  const url = d.portalPath && typeof window !== "undefined" ? `${window.location.origin}${d.portalPath}` : "";

  return (
    <div className="space-y-4">
      <button type="button" onClick={back} className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg cursor-pointer">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All client portals
      </button>
      <Card className="p-5 space-y-3">
        <div>
          <h2 className="section-title text-fg">{d.client.name}</h2>
          <p className="text-sm text-fg-muted">
            {CLIENT_KIND_LABELS[d.client.kind]}
            {d.client.reference ? ` · ${d.client.reference}` : ""}
            {d.client.status === "archived" ? " · Archived (portal closed)" : ""}
          </p>
        </div>
        {url && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-fg-secondary break-all">{url}</span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(url);
                toast.success("Link copied. Only the people listed below can open it.");
              }}
            >
              <Copy className="h-4 w-4" aria-hidden /> Copy link
            </Button>
          </div>
        )}
        <p className="text-xs text-fg-muted flex items-center gap-1">
          <Lock className="h-3.5 w-3.5" aria-hidden /> Private: the link alone shows nothing. Each visit needs a code sent to a listed email or mobile.
        </p>
      </Card>

      <div className="inline-flex rounded-full p-0.5 bg-surface-subtle border border-line" role="tablist">
        {(
          [
            ["files", `Documents (${d.files.length})`],
            ["access", `Who can sign in (${d.contacts.length})`],
            ["activity", "Activity"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={view === k}
            onClick={() => setView(k)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer ${view === k ? "bg-surface-solid text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "files" && <FilesView d={d} overview={overview} id={id} post={post} reload={load} />}
      {view === "access" && <AccessView d={d} overview={overview} post={post} reload={load} />}
      {view === "activity" && (
        <Card className="divide-y divide-line">
          {d.log.length === 0 && <p className="p-4 text-sm text-fg-muted">Nothing yet.</p>}
          {d.log.map((l, i) => (
            <div key={i} className="px-4 py-2.5 text-sm flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
              <span className="text-xs text-fg-muted w-40 shrink-0">{fmt(l.at)}</span>
              <span className={`min-w-0 flex-1 ${l.action === "signin.denied" || l.action === "signin.failed" ? "text-due" : "text-fg"}`}>
                {ACTION_LABELS[l.action] ?? l.action}
                {l.fileName ? `: ${l.fileName}` : l.detail ? `: ${l.detail}` : ""}
              </span>
              <span className="text-xs text-fg-muted truncate">
                {l.actorKind === "staff" ? l.actor : "Client"} · {l.ip || "IP unknown"}
                {l.country ? ` (${l.country})` : ""}
              </span>
            </div>
          ))}
        </Card>
      )}

      {overview.can.manage && (
        <button
          type="button"
          className="text-xs text-fg-muted underline cursor-pointer"
          onClick={async () => {
            const archive = d.client.status === "active";
            if (archive && !window.confirm("Close this portal? Everyone signed in is signed out. Documents are kept.")) return;
            try {
              await post({ action: "update", status: archive ? "archived" : "active" });
              await load();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Couldn't change it.");
            }
          }}
        >
          {d.client.status === "active" ? "Close this portal (archive the client)" : "Reopen this portal"}
        </button>
      )}
    </div>
  );
}

function FilesView({ d, overview, id, post, reload }: { d: Detail; overview: Overview; id: string; post: (b: Record<string, unknown>) => Promise<{ url?: string }>; reload: () => Promise<void> }) {
  const [folder, setFolder] = useState<PortalFolder>("income_tax");
  const [fy, setFy] = useState("");
  const [busy, setBusy] = useState(false);
  const grouped = useMemo(() => {
    const m = new Map<PortalFolder, FileRow[]>();
    for (const f of d.files) m.set(f.folder, [...(m.get(f.folder) ?? []), f]);
    return PORTAL_FOLDERS.filter((k) => m.has(k)).map((k) => [k, m.get(k)!] as const);
  }, [d.files]);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    let ok = 0;
    for (const file of Array.from(files)) {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("folder", folder);
      fd.set("fy", fy);
      try {
        await api(`/api/firm/portal/${id}`, { method: "PUT", body: fd });
        ok++;
      } catch (e) {
        toast.error(`${file.name}: ${e instanceof Error ? e.message : "upload failed"}`);
      }
    }
    setBusy(false);
    if (ok) toast.success(`${ok} file${ok === 1 ? "" : "s"} shared with ${d.client.name}.`);
    await reload();
  };

  const open = async (f: FileRow) => {
    try {
      const { url } = await post({ action: "link", fileId: f.id, inline: true });
      if (url) window.open(url, "_blank", "noopener");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't open it.");
    }
  };

  return (
    <div className="space-y-3">
      {overview.can.upload && d.client.status === "active" && (
        <Card className="p-4 flex flex-col sm:flex-row gap-3 sm:items-end">
          <Field label="Folder">
            <Select value={folder} onChange={(e) => setFolder(e.target.value as PortalFolder)}>
              {PORTAL_FOLDERS.filter((f) => f !== "from_client").map((f) => (
                <option key={f} value={f}>
                  {FOLDER_LABELS[f]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Year (optional)">
            <Input value={fy} onChange={(e) => setFy(e.target.value)} placeholder="FY 2025-26" maxLength={12} />
          </Field>
          <label className={`btn btn-primary ${busy ? "opacity-60 pointer-events-none" : ""}`}>
            <Upload className="h-4 w-4" aria-hidden /> {busy ? "Uploading…" : "Upload documents"}
            <input type="file" multiple className="sr-only" accept={ACCEPT_ATTRIBUTE} onChange={(e) => void upload(e.target.files)} />
          </label>
        </Card>
      )}
      {grouped.length === 0 && <Card className="p-6 text-sm text-fg-muted">No documents yet.</Card>}
      {grouped.map(([key, files]) => (
        <Card key={key} className="overflow-hidden">
          <h3 className="px-4 pt-3 pb-1 text-sm font-semibold text-fg">{FOLDER_LABELS[key]}</h3>
          <ul className="divide-y divide-line">
            {files.map((f) => (
              <li key={f.id} className="px-4 py-2.5 flex items-center gap-3">
                <FileText className="h-4 w-4 text-fg-muted shrink-0" aria-hidden />
                <button type="button" onClick={() => void open(f)} className="min-w-0 flex-1 text-left cursor-pointer">
                  <span className="block text-sm text-fg truncate hover:underline">{f.name}</span>
                  <span className="block text-xs text-fg-muted">
                    {f.fy ? `${f.fy} · ` : ""}
                    {formatBytes(f.sizeBytes)} · {f.uploadedVia === "client" ? "From client" : "Shared"} {fmt(f.createdAt)}
                  </span>
                </button>
                <button type="button" aria-label={`Open ${f.name}`} onClick={() => void open(f)} className="btn btn-ghost btn-icon btn-sm">
                  <ExternalLink className="h-4 w-4" aria-hidden />
                </button>
                {overview.can.delete && (
                  <button
                    type="button"
                    aria-label={`Delete ${f.name}`}
                    className="btn btn-ghost btn-icon btn-sm"
                    onClick={async () => {
                      if (!window.confirm(`Delete "${f.name}" from the portal? It is removed from storage too.`)) return;
                      try {
                        await post({ action: "delete_file", fileId: f.id });
                        await reload();
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : "Couldn't delete.");
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function AccessView({ d, overview, post, reload }: { d: Detail; overview: Overview; post: (b: Record<string, unknown>) => Promise<unknown>; reload: () => Promise<void> }) {
  const [kind, setKind] = useState<"email" | "phone">("email");
  const [value, setValue] = useState("");
  const [label, setLabel] = useState("");
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await post({ action: "add_contact", kind, value, label });
      setValue("");
      setLabel("");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add.");
    }
  };
  return (
    <div className="space-y-3">
      <Card className="divide-y divide-line">
        {d.contacts.length === 0 && <p className="p-4 text-sm text-fg-muted">Nobody can sign in yet. Add the client&rsquo;s email or mobile number.</p>}
        {d.contacts.map((c) => (
          <div key={c.id} className="px-4 py-2.5 flex items-center gap-3">
            {c.kind === "email" ? <Mail className="h-4 w-4 text-fg-muted" aria-hidden /> : <Phone className="h-4 w-4 text-fg-muted" aria-hidden />}
            <span className="min-w-0 flex-1 text-sm text-fg truncate">
              {c.value}
              {c.label ? <span className="text-fg-muted"> · {c.label}</span> : null}
            </span>
            {overview.can.revoke ? (
              <button
                type="button"
                aria-label={`Remove ${c.value}`}
                className="btn btn-ghost btn-icon btn-sm"
                onClick={async () => {
                  try {
                    await post({ action: "remove_contact", contactId: c.id });
                    toast.success("Removed. Any open session for them has ended.");
                    await reload();
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Couldn't remove.");
                  }
                }}
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
          </div>
        ))}
      </Card>
      {overview.can.manage && (
        <Card className="p-4">
          <form onSubmit={add} className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <Field label="Type">
              <Select value={kind} onChange={(e) => setKind(e.target.value as "email" | "phone")}>
                <option value="email">Email</option>
                <option value="phone">Mobile</option>
              </Select>
            </Field>
            <Field label={kind === "email" ? "Email" : "Mobile number"}>
              <Input value={value} onChange={(e) => setValue(e.target.value)} required inputMode={kind === "phone" ? "tel" : "email"} />
            </Field>
            <Field label="Who is it (optional)">
              <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="Accountant" />
            </Field>
            <Button type="submit" variant="secondary">
              Allow sign-in
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
