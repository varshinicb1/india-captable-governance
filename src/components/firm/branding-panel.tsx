"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Copy, ImageUp, Send } from "lucide-react";
import { Button, Card, Field, Input } from "@/components/ui/primitives";
import { api, fmtDate, type Branding, type Overview } from "./shared";

export function BrandingPanel({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  return (
    <div className="grid lg:grid-cols-2 gap-4 items-start">
      <BrandCard data={data} reload={reload} />
      <ReferralCard data={data} reload={reload} />
    </div>
  );
}

function BrandCard({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  const [b, setB] = useState<Omit<Branding, "referralCode">>({
    displayName: data.branding.displayName || data.firm.name,
    logoDataUrl: data.branding.logoDataUrl,
    brandColor: data.branding.brandColor || "#0f766e",
    tagline: data.branding.tagline,
    supportEmail: data.branding.supportEmail,
  });
  const [saving, setSaving] = useState(false);
  const can = data.can.branding;

  const onLogo = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return toast.error("Use a PNG, JPEG or WebP logo.");
    if (file.size > 150_000) return toast.error("Use a logo under 150 KB.");
    const reader = new FileReader();
    reader.onload = () => setB((s) => ({ ...s, logoDataUrl: String(reader.result) }));
    reader.readAsDataURL(file);
  };

  const save = async () => {
    setSaving(true);
    try {
      await api("/api/firm", { method: "POST", body: JSON.stringify({ action: "branding", ...b }) });
      toast.success("Branding saved. Your clients see it on their Document requests page.");
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="section-title">Your firm’s brand for clients</h2>
        <p className="text-sm text-fg-muted">Clients see your name, logo and colour when they open what you’ve asked them for.</p>
      </div>
      <BrandPreview b={b} />
      <fieldset disabled={!can} className="grid sm:grid-cols-2 gap-4">
        <Field label="Name clients see">
          <Input value={b.displayName} onChange={(e) => setB((s) => ({ ...s, displayName: e.target.value }))} maxLength={120} />
        </Field>
        <Field label="Brand colour">
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={b.brandColor || "#0f766e"}
              onChange={(e) => setB((s) => ({ ...s, brandColor: e.target.value }))}
              className="h-10 w-12 rounded-lg border border-line bg-transparent cursor-pointer"
              aria-label="Brand colour"
            />
            <Input value={b.brandColor} onChange={(e) => setB((s) => ({ ...s, brandColor: e.target.value }))} maxLength={7} className="font-num" />
          </div>
        </Field>
        <Field label="Tagline (optional)">
          <Input value={b.tagline} onChange={(e) => setB((s) => ({ ...s, tagline: e.target.value }))} maxLength={140} placeholder="Chartered Accountants · Hyderabad" />
        </Field>
        <Field label="Support email (optional)">
          <Input type="email" value={b.supportEmail} onChange={(e) => setB((s) => ({ ...s, supportEmail: e.target.value }))} maxLength={200} />
        </Field>
        <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
          <label className="btn btn-secondary btn-sm cursor-pointer">
            <ImageUp className="h-4 w-4" /> {b.logoDataUrl ? "Change logo" : "Upload logo"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => onLogo(e.target.files?.[0])} />
          </label>
          {b.logoDataUrl && (
            <Button size="sm" variant="ghost" onClick={() => setB((s) => ({ ...s, logoDataUrl: "" }))}>
              Remove logo
            </Button>
          )}
          <Button className="ml-auto" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save branding"}
          </Button>
        </div>
      </fieldset>
      {!can && <p className="text-xs text-fg-muted">Only the firm’s owner or an admin can change this.</p>}
    </Card>
  );
}

export function BrandPreview({ b }: { b: Pick<Branding, "displayName" | "logoDataUrl" | "brandColor" | "tagline"> }) {
  const color = /^#[0-9a-fA-F]{6}$/.test(b.brandColor) ? b.brandColor : "var(--brand)";
  return (
    <div className="rounded-2xl border border-line overflow-hidden">
      <div className="h-1.5" style={{ background: color }} />
      <div className="flex items-center gap-3 p-4">
        {b.logoDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={b.logoDataUrl} alt="" className="h-10 w-10 rounded-lg object-contain bg-white" />
        ) : (
          <span className="h-10 w-10 rounded-lg grid place-items-center text-white font-semibold" style={{ background: color }}>
            {(b.displayName || "F").slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="min-w-0">
          <span className="block text-xs text-fg-muted">Your CA/CS</span>
          <span className="block font-semibold text-fg truncate">{b.displayName || "Your firm"}</span>
          {b.tagline && <span className="block text-xs text-fg-muted truncate">{b.tagline}</span>}
        </span>
      </div>
    </div>
  );
}

function ReferralCard({ data, reload }: { data: Overview; reload: () => Promise<void> }) {
  const [code, setCode] = useState(data.branding.referralCode);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const link = code && typeof window !== "undefined" ? `${window.location.origin}/auth?mode=register&ref=${code}` : "";

  if (!data.can.refer) {
    return (
      <Card className="p-5">
        <h2 className="section-title">Refer a firm or a founder</h2>
        <p className="text-sm text-fg-muted">Ask your firm’s owner or an admin for the referral link.</p>
      </Card>
    );
  }

  const getCode = async () => {
    try {
      setCode((await api<{ code: string }>("/api/firm", { method: "POST", body: JSON.stringify({ action: "referral-code" }) })).code);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't create a link.");
    }
  };
  const add = async () => {
    setBusy(true);
    try {
      const res = await api<{ code: string }>("/api/firm", { method: "POST", body: JSON.stringify({ action: "referral", email, name }) });
      setCode(res.code);
      setEmail("");
      setName("");
      toast.success("Added. Send them your link; they'll show as joined once they sign up.");
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't add.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="section-title">Refer a firm or a founder</h2>
        <p className="text-sm text-fg-muted">Share your link with other CA/CS firms or founders and track who has joined.</p>
      </div>
      {code ? (
        <div className="flex items-center gap-2">
          <Input readOnly value={link} className="font-num text-[13px]" aria-label="Referral link" />
          <Button
            variant="secondary"
            onClick={() => {
              void navigator.clipboard?.writeText(link);
              toast.success("Link copied.");
            }}
          >
            <Copy className="h-4 w-4" /> Copy
          </Button>
        </div>
      ) : (
        <Button variant="secondary" onClick={getCode}>
          Create my referral link
        </Button>
      )}
      <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
        <Field label="Their email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Name (optional)">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </Field>
        <Button onClick={add} disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)}>
          <Send className="h-4 w-4" /> Track
        </Button>
      </div>
      {data.referrals.length > 0 && (
        <ul className="divide-y divide-line border border-line rounded-xl">
          {data.referrals.map((r) => (
            <li key={r.id} className="px-3 py-2.5 flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {r.name ? `${r.name} · ` : ""}
                {r.email}
              </span>
              <span className="text-xs text-fg-muted">{fmtDate(r.createdAt)}</span>
              {r.joined ? <span className="chip bg-pos-soft text-pos border-pos/25">Joined</span> : <span className="chip bg-surface-subtle text-fg-muted border-line">Invited</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
