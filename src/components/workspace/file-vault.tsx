"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArchiveRestore,
  Download,
  FileUp,
  History,
  Link2,
  Lock,
  LockOpen,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { EmptyState } from "@/components/brand/RiveAsset";
import { Badge, Button, Card, Field, Input, Modal, Select } from "@/components/ui/primitives";
import { ACCEPT_ATTRIBUTE, CATEGORY_LABELS, FILE_CATEGORIES, formatBytes, type FileCategory } from "@/lib/files/policy";

interface FileItem {
  id: string;
  name: string;
  category: FileCategory;
  categoryLabel: string;
  description: string | null;
  currentVersion: number;
  sizeBytes: number;
  sha256: string;
  legalHold: boolean;
  retentionUntil: string | null;
  createdBy: string;
  updatedAt: string;
  deletedAt: string | null;
  purgeAfter: string | null;
}

interface VersionItem {
  id: string;
  version: number;
  originalName: string;
  sizeBytes: number;
  sha256: string;
  scan: string;
  uploadedBy: string;
  createdAt: string;
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

async function readError(res: Response, fallback: string) {
  try {
    const j = (await res.json()) as { error?: string };
    return j.error ?? fallback;
  } catch {
    return fallback;
  }
}

export function FileVault({ slug }: { slug: string }) {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [view, setView] = useState<"active" | "deleted">("active");
  const [loading, setLoading] = useState(true);
  const [canManage, setCanManage] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [maxBytes, setMaxBytes] = useState(25 * 1024 * 1024);
  const [category, setCategory] = useState<FileCategory>("board");
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [versionTarget, setVersionTarget] = useState<FileItem | null>(null);
  const [history, setHistory] = useState<{ file: FileItem; versions: VersionItem[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(async () => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/startups/${slug}/files${view === "deleted" ? "?deleted=1" : ""}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(await readError(res, "Could not load files."));
        return (await res.json()) as { files: FileItem[]; maxUploadBytes: number; permissions: { write: boolean; delete: boolean } };
      })
      .then((json) => {
        if (cancelled) return;
        setFiles(json.files);
        setCanManage(json.permissions.write);
        setCanDelete(json.permissions.delete);
        setMaxBytes(json.maxUploadBytes);
      })
      .catch((err: unknown) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : "Could not load files.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, view, reloadKey]);

  const upload = async (list: FileList | File[], target: FileItem | null) => {
    const picked = Array.from(list);
    if (picked.length === 0) return;
    setUploading(true);
    let ok = 0;
    for (const file of picked) {
      if (file.size > maxBytes) {
        toast.error(`${file.name} is larger than ${formatBytes(maxBytes)}.`);
        continue;
      }
      const form = new FormData();
      form.set("file", file);
      if (target) form.set("fileId", target.id);
      else form.set("category", category);
      const res = await fetch(`/api/startups/${slug}/files`, { method: "POST", body: form });
      if (!res.ok) {
        if (res.status === 403) setCanManage(false);
        toast.error(`${file.name}: ${await readError(res, "Upload failed.")}`);
        continue;
      }
      const json = (await res.json()) as { warnings?: string[] };
      if (json.warnings?.length) toast.warning(`${file.name}: ${json.warnings.join(" ")}`);
      ok++;
    }
    setUploading(false);
    setVersionTarget(null);
    if (ok) {
      toast.success(target ? `Uploaded version ${target.currentVersion + 1} of ${target.name}.` : `Uploaded ${ok} file${ok > 1 ? "s" : ""}.`);
      await load();
    }
  };

  const act = async (file: FileItem, action: "delete" | "restore" | "hold" | "release") => {
    setBusy(file.id);
    try {
      const res =
        action === "delete"
          ? await fetch(`/api/files/${file.id}`, { method: "DELETE" })
          : await fetch(`/api/files/${file.id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(action === "restore" ? { restore: true } : { legalHold: action === "hold" }),
            });
      if (!res.ok) throw new Error(await readError(res, "That action failed."));
      toast.success(
        {
          delete: `${file.name} moved to Deleted. You can restore it until it is purged.`,
          restore: `${file.name} restored.`,
          hold: `Legal hold placed on ${file.name}.`,
          release: `Legal hold released on ${file.name}.`,
        }[action],
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That action failed.");
    } finally {
      setBusy(null);
    }
  };

  const copyLink = async (file: FileItem) => {
    setBusy(file.id);
    try {
      const res = await fetch(`/api/files/${file.id}/link`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ttlMinutes: 60 }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not create a link."));
      const { url } = (await res.json()) as { url: string };
      await navigator.clipboard.writeText(`${window.location.origin}${url}`);
      toast.success("Download link copied. It works for 60 minutes.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create a link.");
    } finally {
      setBusy(null);
    }
  };

  const openHistory = async (file: FileItem) => {
    const res = await fetch(`/api/files/${file.id}`, { cache: "no-store" });
    if (!res.ok) return toast.error(await readError(res, "Could not load version history."));
    const json = (await res.json()) as { versions: VersionItem[] };
    setHistory({ file, versions: json.versions });
  };

  return (
    <Card className="overflow-hidden">
      <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent" />
            Files
          </h2>
          <p className="text-xs text-fg-muted mt-0.5">
            Encrypted at rest, checked for malware and active content, versioned, and logged on every download.
          </p>
        </div>
        {canManage && (
          <div className="flex gap-1.5">
            {(["active", "deleted"] as const).map((v) => (
              <Button
                key={v}
                size="sm"
                variant={view === v ? "secondary" : "ghost"}
                onClick={() => {
                  if (v === view) return;
                  setLoading(true);
                  setView(v);
                }}
              >
                {v === "active" ? "Current" : "Deleted"}
              </Button>
            ))}
          </div>
        )}
      </div>

      {view === "active" && canManage && (
        <div className="px-6 py-4 border-b border-line grid gap-3 sm:grid-cols-[minmax(0,200px)_1fr] items-end">
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value as FileCategory)}>
              {FILE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void upload(e.dataTransfer.files, null);
            }}
            className={`flex h-[38px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed text-xs font-medium transition ${
              dragOver ? "border-accent bg-accent/5 text-fg" : "border-line-strong text-fg-secondary hover:bg-surface-subtle"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            {uploading ? "Uploading…" : `Drop files or choose (PDF, Office, CSV, images; up to ${formatBytes(maxBytes)})`}
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPT_ATTRIBUTE}
              className="sr-only"
              disabled={uploading}
              onChange={(e) => {
                if (e.target.files) void upload(e.target.files, null);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      )}

      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
        {loading ? (
          <p className="px-6 py-8 text-xs text-fg-muted">Loading files…</p>
        ) : files.length === 0 ? (
          <EmptyState compact kind="documents" title={view === "deleted" ? "Nothing in Deleted" : "No files yet"}>
            {view === "deleted"
              ? "Deleted files appear here until they are purged."
              : "Upload incorporation papers, board packs, agreements and filings to keep them in one place."}
          </EmptyState>
        ) : (
          files.map((f) => (
            <div key={f.id} className="px-6 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-fg truncate max-w-[22rem]">{f.name}</span>
                  <Badge tone="neutral">{f.categoryLabel}</Badge>
                  {f.currentVersion > 1 && <Badge tone="blue">v{f.currentVersion}</Badge>}
                  {f.legalHold && (
                    <Badge tone="amber">
                      <Lock className="h-3 w-3" /> Legal hold
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-fg-muted">
                  {formatBytes(f.sizeBytes)} · Updated {fmtDate(f.updatedAt)} · {f.createdBy.replace(/\s*<.*>$/, "")}
                  {f.retentionUntil && !f.deletedAt ? ` · Kept until ${fmtDate(f.retentionUntil)}` : ""}
                  {f.deletedAt && f.purgeAfter ? ` · Purged after ${fmtDate(f.purgeAfter)}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {view === "active" ? (
                  <>
                    <a className="btn btn-secondary btn-sm" href={`/api/files/${f.id}/download`}>
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                    <Button variant="ghost" size="sm" onClick={() => openHistory(f)} aria-label={`Version history for ${f.name}`}>
                      <History className="h-3.5 w-3.5" />
                    </Button>
                    {canManage && (
                      <>
                        <Button variant="ghost" size="sm" onClick={() => setVersionTarget(f)} aria-label={`Upload new version of ${f.name}`}>
                          <FileUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="sm" disabled={busy === f.id} onClick={() => copyLink(f)} aria-label={`Copy download link for ${f.name}`}>
                          <Link2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                    {canDelete && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy === f.id}
                          onClick={() => act(f, f.legalHold ? "release" : "hold")}
                          aria-label={f.legalHold ? `Release legal hold on ${f.name}` : `Place legal hold on ${f.name}`}
                        >
                          {f.legalHold ? <LockOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy === f.id || f.legalHold}
                          onClick={() => act(f, "delete")}
                          aria-label={`Delete ${f.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-fg-muted hover:text-rose-500" />
                        </Button>
                      </>
                    )}
                  </>
                ) : (
                  canDelete && <Button variant="secondary" size="sm" disabled={busy === f.id} onClick={() => act(f, "restore")}>
                    <ArchiveRestore className="h-3.5 w-3.5" />
                    Restore
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <Modal open={Boolean(versionTarget)} onOpenChange={(o) => !o && setVersionTarget(null)} title={`New version of ${versionTarget?.name ?? ""}`}>
        <div className="space-y-3">
          <p className="text-xs text-fg-muted">
            The current version stays in the history and can still be downloaded. The new file must be the same type of document.
          </p>
          <Input
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            disabled={uploading}
            onChange={(e) => {
              if (e.target.files && versionTarget) void upload(e.target.files, versionTarget);
            }}
          />
        </div>
      </Modal>

      <Modal open={Boolean(history)} onOpenChange={(o) => !o && setHistory(null)} title={`Version history: ${history?.file.name ?? ""}`}>
        <div className="divide-y divide-line">
          {history?.versions.map((v) => (
            <div key={v.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-fg">
                  Version {v.version} · {formatBytes(v.sizeBytes)}
                </p>
                <p className="text-xs text-fg-muted truncate">
                  {fmtDate(v.createdAt)} · {v.uploadedBy.replace(/\s*<.*>$/, "")} · {v.scan}
                </p>
                <p className="text-[11px] font-num text-fg-faint truncate" title={v.sha256}>
                  SHA-256 {v.sha256.slice(0, 16)}…
                </p>
              </div>
              <a className="btn btn-secondary btn-sm" href={`/api/files/${history.file.id}/download?version=${v.version}`}>
                <Download className="h-3.5 w-3.5" />
              </a>
            </div>
          ))}
        </div>
      </Modal>
    </Card>
  );
}
