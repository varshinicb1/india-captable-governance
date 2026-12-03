"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Drawer } from "vaul";
import { toast } from "sonner";
import { CheckCircle2, ChevronRight, FileSignature, NotebookPen, PenLine } from "lucide-react";
import { cn } from "@/components/ui/primitives";

export interface ApprovalItem {
  id: string;
  kind: "document" | "minutes";
  recordId: string;
  title: string;
  subtitle: string;
  when: string;
  urgent: boolean;
  /** The text the signer reads before signing. */
  preview: string;
  truncated: boolean;
  /** Full record on the desktop screen. */
  href: string;
}

const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/^(cs|ca|cpa|dr|mr|ms|mrs|adv)\.?\s+/, "")
    .replace(/[^a-z\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Typed name must match the account name (ignoring case, titles and punctuation). */
export function nameMatches(typed: string, account: string): boolean {
  const t = normalise(typed);
  const a = normalise(account);
  return t.length >= 2 && (t === a || (a.split(" ").length > 1 && t === a.split(" ").slice(0, 1).concat(a.split(" ").slice(-1)).join(" ")));
}

async function sign(item: ApprovalItem): Promise<void> {
  const [url, body] =
    item.kind === "document"
      ? ["/api/ops/documents", { id: item.recordId, status: "signed" }]
      : ["/api/ops/boardroom", { id: item.recordId, status: "minutes_signed" }];
  const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || "That didn't go through. Try again.");
  }
}

export function ApprovalInbox({
  items,
  draftCount,
  signerName,
  studioHref,
}: {
  items: ApprovalItem[];
  draftCount: number;
  signerName: string;
  studioHref: string;
}) {
  const router = useRouter();
  const [done, setDone] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);

  const pending = useMemo(() => items.filter((i) => !done.has(i.id)), [items, done]);
  const current = items.find((i) => i.id === openId) ?? null;
  const canSign = Boolean(current) && agreed && nameMatches(typed, signerName) && !busy;

  const open = (id: string) => {
    setOpenId(id);
    setTyped("");
    setAgreed(false);
  };

  const confirm = async () => {
    if (!current || !canSign) return;
    setBusy(true);
    try {
      await sign(current);
      setDone((d) => new Set(d).add(current.id));
      setOpenId(null);
      navigator.vibrate?.(12);
      toast.success(current.kind === "document" ? "Signed and saved to the vault" : "Minutes signed");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That didn't go through. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page py-6 sm:py-10 px-4 sm:px-8">
      <div className="mx-auto max-w-xl">
        <p className="eyebrow">Approvals</p>
        <h1 className="page-title mt-1">{pending.length === 0 ? "Nothing to sign" : `${pending.length} waiting for you`}</h1>
        <p className="mt-2 text-[15px] text-fg-secondary">Read, type your name, sign. Every signature goes into the audit log with the time.</p>

        {pending.length === 0 ? (
          <div className="surface-card mt-6 flex flex-col items-center gap-3 p-8 text-center">
            <CheckCircle2 className="h-10 w-10 text-pos" aria-hidden />
            <p className="section-title">You are all caught up.</p>
            {draftCount > 0 && (
              <p className="text-sm text-fg-muted">
                {draftCount} draft{draftCount === 1 ? " is" : "s are"} still being written.{" "}
                <Link href={studioHref} className="font-semibold text-fg hover:underline">
                  Open documents
                </Link>
              </p>
            )}
          </div>
        ) : (
          <ul className="mt-6 grid grid-cols-1 gap-3">
            {pending.map((item) => {
              const Icon = item.kind === "document" ? FileSignature : NotebookPen;
              return (
                <li key={item.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => open(item.id)}
                    className="surface-card flex w-full items-center gap-3 p-4 text-left cursor-pointer min-h-[72px]"
                  >
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-subtle">
                      <Icon className="h-5 w-5 text-fg-secondary" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-fg">{item.title}</span>
                      <span className="block truncate text-sm text-fg-muted">{item.subtitle}</span>
                    </span>
                    <span className={cn("chip shrink-0", item.urgent ? "bg-due-soft text-due border-due/25" : "bg-surface-subtle text-fg-secondary border-line")}>{item.when}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-fg-faint" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Drawer.Root open={Boolean(current)} onOpenChange={(o) => !o && setOpenId(null)}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <Drawer.Content
            aria-describedby={undefined}
            className="glass-solid fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92vh] max-w-2xl flex-col rounded-t-[32px] outline-none"
            style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          >
            <div className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-line-strong" />
            {current && (
              <>
                <div className="px-5 pt-3 pb-2">
                  <Drawer.Title className="text-[17px] font-semibold tracking-[-0.02em] text-fg">{current.title}</Drawer.Title>
                  <p className="text-sm text-fg-muted">{current.subtitle}</p>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5">
                  <div className="rounded-2xl border border-line bg-surface-subtle p-4 text-[14px] leading-relaxed text-fg-secondary whitespace-pre-wrap break-words">
                    {current.preview || "No text was saved with this record. Open the full record to read it before signing."}
                  </div>
                  {current.truncated && (
                    <Link href={current.href} className="mt-2 inline-flex text-sm font-semibold text-fg hover:underline">
                      Read the full document
                    </Link>
                  )}
                </div>
                <div className="border-t border-line px-5 pt-4 pb-5 space-y-3">
                  <label className="flex items-start gap-3 text-sm text-fg">
                    <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand)]" />
                    <span>I have read this and I am authorised to sign it.</span>
                  </label>
                  <label className="block">
                    <span className="text-sm font-medium text-fg">Type your full name to sign</span>
                    <input
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      autoComplete="name"
                      autoCapitalize="words"
                      placeholder={signerName}
                      className="field mt-1.5 w-full text-[16px] font-[cursive]"
                      onKeyDown={(e) => e.key === "Enter" && void confirm()}
                    />
                    {typed.length > 2 && !nameMatches(typed, signerName) && (
                      <span className="mt-1 block text-xs text-fg-muted">Type the name on your account: {signerName}</span>
                    )}
                  </label>
                  <button type="button" disabled={!canSign} onClick={() => void confirm()} className="btn btn-primary btn-lg w-full">
                    <PenLine className="h-4 w-4" aria-hidden />
                    {busy ? "Signing…" : current.kind === "document" ? "Sign" : "Sign minutes"}
                  </button>
                </div>
              </>
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
}
