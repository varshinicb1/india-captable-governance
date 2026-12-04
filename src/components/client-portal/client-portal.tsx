"use client";

import { InstallAppButton } from "@/components/pwa/install-app-button";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, Eye, FileText, LogOut, Search, Upload } from "lucide-react";
import { Button, Card, Field, Input } from "@/components/ui/primitives";
import { ACCEPT_ATTRIBUTE } from "@/lib/files/policy";
import { FOLDER_LABELS, formatBytes, PORTAL_FOLDERS, type PortalFolder } from "@/lib/client-portal/rules";

interface PortalFile {
  id: string;
  name: string;
  folder: PortalFolder;
  fy: string;
  note: string;
  mime: string;
  sizeBytes: number;
  uploadedVia: "firm" | "client";
  createdAt: string;
}
type State =
  | { phase: "loading" }
  | { phase: "signin"; signIn: { email: boolean; sms: boolean; google: boolean } }
  | { phase: "in"; firm: { name: string }; client: { name: string; kind: string }; files: PortalFile[]; canUpload: boolean };

async function call<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { credentials: "same-origin", ...init, headers: init?.body instanceof FormData ? undefined : { "content-type": "application/json" } });
  return { ok: res.ok, status: res.status, body: (await res.json().catch(() => ({}))) as T & { error?: string } };
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default function ClientPortal({ firm, client }: { firm: string; client: string }) {
  const base = `/api/client-portal/${encodeURIComponent(firm)}/${encodeURIComponent(client)}`;
  const [state, setState] = useState<State>({ phase: "loading" });

  const load = useCallback(async () => {
    const r = await call<Record<string, unknown>>(base);
    if (r.ok && r.body.signedIn) setState({ phase: "in", ...(r.body as unknown as Omit<Extract<State, { phase: "in" }>, "phase">) });
    else setState({ phase: "signin", signIn: (r.body.signIn as { email: boolean; sms: boolean; google: boolean }) ?? { email: true, sms: false, google: false } });
  }, [base]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="ledger-paper min-h-screen bg-canvas text-fg">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:py-12">
        {state.phase === "loading" && <div className="skeleton h-72 rounded-2xl" aria-busy />}
        {state.phase === "signin" && <SignIn base={base} firm={firm} client={client} methods={state.signIn} done={load} />}
        {state.phase === "in" && <Documents base={base} state={state} reload={load} />}
        <p className="mt-10 text-center text-xs text-fg-muted">
          Private client portal on{" "}
          <Link href="/" className="underline">
            Stakethread
          </Link>
          . Every visit and download is logged for your firm.
        </p>
        <p className="mt-4 flex justify-center">
          <InstallAppButton variant="link" />
        </p>
      </div>
    </div>
  );
}

function SignIn({ base, firm, client, methods, done }: { base: string; firm: string; client: string; methods: { email: boolean; sms: boolean; google: boolean }; done: () => Promise<void> }) {
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const denied = new URLSearchParams(window.location.search).get("denied");
    return denied === "google"
      ? "That Google account isn't on this portal's list. Use the email or mobile number your CA/CS firm has for you."
      : denied === "google-off"
        ? "Google sign-in isn't switched on yet. Use a code instead."
        : null;
  });

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await call<{ sentTo: string }>(base, { method: "POST", body: JSON.stringify({ action: "code", identifier }) });
    setBusy(false);
    if (!r.ok) return setMsg(r.body.error ?? "Couldn't send a code.");
    setSentTo(r.body.sentTo);
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await call(base, { method: "POST", body: JSON.stringify({ action: "verify", identifier, code }) });
    setBusy(false);
    if (!r.ok) return setMsg(r.body.error ?? "That code didn't work.");
    try {
      window.history.replaceState(null, "", window.location.pathname);
    } catch {
      /* ignore */
    }
    await done();
  };

  return (
    <div className="mx-auto max-w-[400px]">
      <div className="flex flex-col items-center text-center mb-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/mascot/dhaagu3d/hello.webp" alt="" width={96} height={96} className="h-24 w-24" />
        <h1 className="page-title text-fg mt-2">Your documents</h1>
        <p className="text-sm text-fg-muted mt-1.5">
          This page is private. Sign in with the email or mobile number your CA/CS firm has on file.
        </p>
        <p className="text-xs text-fg-faint mt-1">Dhaagu: &ldquo;Pehle code, phir kaagaz.&rdquo;</p>
      </div>
      <Card className="p-6 space-y-4">
        {!sentTo ? (
          <form onSubmit={send} className="space-y-4">
            <Field label={methods.sms ? "Email or mobile number" : "Email address"}>
              <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoComplete={methods.sms ? "username" : "email"} inputMode={methods.sms ? "text" : "email"} placeholder={methods.sms ? "you@example.com or 98xxxxxx10" : "you@example.com"} />
            </Field>
            <Button type="submit" className="w-full" disabled={busy || identifier.trim().length < 3}>
              {busy ? "Sending…" : "Send me a code"}
            </Button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <p className="text-sm text-fg-secondary">If {sentTo} can open this portal, a 6-digit code is on its way. It works for 10 minutes.</p>
            <Field label="Code">
              <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))} required autoComplete="one-time-code" inputMode="numeric" className="font-num tracking-[0.3em]" />
            </Field>
            <Button type="submit" className="w-full" disabled={busy || code.length < 4}>
              {busy ? "Checking…" : "Open my documents"}
            </Button>
            <button type="button" className="text-xs text-fg-muted underline cursor-pointer" onClick={() => { setSentTo(null); setCode(""); }}>
              Use another email or number
            </button>
          </form>
        )}
        {msg && (
          <p role="alert" className="text-sm text-due">
            {msg}
          </p>
        )}
        {methods.google && !sentTo && (
          <a href={`/api/client-portal/google?firm=${encodeURIComponent(firm)}&client=${encodeURIComponent(client)}`} className="block text-center text-sm underline text-fg-secondary">
            Continue with Google instead
          </a>
        )}
      </Card>
    </div>
  );
}

function Documents({ base, state, reload }: { base: string; state: Extract<State, { phase: "in" }>; reload: () => Promise<void> }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const files = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? state.files.filter((f) => `${f.name} ${f.fy} ${FOLDER_LABELS[f.folder]}`.toLowerCase().includes(s)) : state.files;
  }, [q, state.files]);
  const grouped = useMemo(() => {
    const m = new Map<PortalFolder, PortalFile[]>();
    for (const f of files) m.set(f.folder, [...(m.get(f.folder) ?? []), f]);
    return PORTAL_FOLDERS.filter((k) => m.has(k)).map((k) => [k, m.get(k)!] as const);
  }, [files]);

  const open = async (f: PortalFile, inline: boolean) => {
    const r = await call<{ url: string }>(`${base}/files`, { method: "POST", body: JSON.stringify({ fileId: f.id, inline }) });
    if (!r.ok) {
      if (r.status === 401) return reload();
      return setNote(r.body.error ?? "Couldn't open the file.");
    }
    if (inline) window.open(r.body.url, "_blank", "noopener");
    else window.location.assign(r.body.url);
  };
  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setNote(null);
    let ok = 0;
    for (const file of Array.from(list)) {
      const fd = new FormData();
      fd.set("file", file);
      const r = await call(`${base}/files`, { method: "PUT", body: fd });
      if (r.ok) ok++;
      else setNote(`${file.name}: ${r.body.error ?? "upload failed"}`);
    }
    setBusy(false);
    if (ok) setNote(`Sent ${ok} file${ok === 1 ? "" : "s"} to ${state.firm.name}.`);
    await reload();
  };
  const signOut = async () => {
    await call(base, { method: "POST", body: JSON.stringify({ action: "logout" }) });
    await reload();
  };

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{state.firm.name}</p>
          <h1 className="page-title text-fg truncate">{state.client.name}</h1>
          <p className="text-sm text-fg-muted">
            {state.files.length} document{state.files.length === 1 ? "" : "s"}, kept by your CA/CS firm.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void signOut()}>
          <LogOut className="h-4 w-4" aria-hidden /> Sign out
        </Button>
      </header>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search documents" aria-label="Search documents" className="pl-9" />
        </div>
        {state.canUpload && (
          <label className={`btn btn-primary ${busy ? "opacity-60 pointer-events-none" : ""}`}>
            <Upload className="h-4 w-4" aria-hidden /> {busy ? "Sending…" : "Send a document"}
            <input type="file" multiple className="sr-only" accept={ACCEPT_ATTRIBUTE} onChange={(e) => void upload(e.target.files)} />
          </label>
        )}
      </div>
      {note && (
        <p role="status" className="text-sm text-fg-secondary">
          {note}
        </p>
      )}

      {state.files.length === 0 && (
        <Card className="p-6 flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mascot/dhaagu3d/sleepy.webp" alt="" width={64} height={64} className="h-16 w-16 shrink-0" />
          <p className="text-sm text-fg-secondary">Nothing here yet. Your firm&rsquo;s documents will show up here as soon as they share them.</p>
        </Card>
      )}
      {state.files.length > 0 && grouped.length === 0 && <p className="text-sm text-fg-muted">No documents match &ldquo;{q}&rdquo;.</p>}

      {grouped.map(([key, list]) => (
        <Card key={key} className="overflow-hidden">
          <h2 className="px-4 pt-3 pb-1 section-title text-fg">{FOLDER_LABELS[key]}</h2>
          <ul className="divide-y divide-line">
            {list.map((f) => (
              <li key={f.id} className="px-4 py-2.5 flex items-center gap-3">
                <FileText className="h-4 w-4 text-fg-muted shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-fg truncate">{f.name}</span>
                  <span className="block text-xs text-fg-muted">
                    {f.fy ? `${f.fy} · ` : ""}
                    {formatBytes(f.sizeBytes)} · {fmtDate(f.createdAt)}
                    {f.note ? ` · ${f.note}` : ""}
                  </span>
                </span>
                {(f.mime === "application/pdf" || f.mime.startsWith("image/")) && (
                  <button type="button" aria-label={`View ${f.name}`} className="btn btn-ghost btn-icon btn-sm" onClick={() => void open(f, true)}>
                    <Eye className="h-4 w-4" aria-hidden />
                  </button>
                )}
                <button type="button" aria-label={`Download ${f.name}`} className="btn btn-ghost btn-icon btn-sm" onClick={() => void open(f, false)}>
                  <Download className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
