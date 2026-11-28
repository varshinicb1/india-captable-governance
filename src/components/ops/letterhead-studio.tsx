"use client";

import { useState, type ChangeEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  Printer,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { CompanyLetterhead, LetterheadStyle } from "@/lib/ops/store";
import { LetterheadSheet } from "./letterhead-sheet";
import { CompanySwitcher } from "./company-switcher";

const STYLE_OPTIONS: Array<{ id: LetterheadStyle; name: string; desc: string }> = [
  { id: "executive", name: "Executive Editorial", desc: "Private-banking serif masthead with emerald rule" },
  { id: "minimal", name: "Minimal Swiss", desc: "Clean hairline grid with monochrome precision" },
  { id: "classic", name: "Classic Boardroom", desc: "Centered statutory crest for CS & MCA filings" },
  { id: "modern", name: "Modern Obsidian", desc: "High-contrast dark header band for SaaS brands" },
];

const ACCENT_SWATCHES = [
  { name: "Forest Emerald", hex: "#047857" },
  { name: "Obsidian Ink", hex: "#0f1b16" },
  { name: "Royal Navy", hex: "#1e3a8a" },
  { name: "Burgundy Seal", hex: "#881337" },
  { name: "Slate Steel", hex: "#334155" },
  { name: "Amber Gold", hex: "#b45309" },
];

const SAMPLE_BODY = `Date: ${new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })}

TO WHOMSOEVER IT MAY CONCERN

This sample preview demonstrates how your saved corporate letterhead will automatically wrap every Offer Letter, Monthly Salary Slip, Board Resolution (PAS-3 / ESOP / Bank), Mutual NDA, MoU, and Legal Agreement generated inside SutraLedger OS.

Once you finalize and save this letterhead, your HR, Company Secretary, and Legal agents will use this exact brand identity, statutory CIN/GSTIN metadata, and authorized signatory block across the entire workspace.`;

export function LetterheadStudio({
  initial,
  companies,
}: {
  initial: CompanyLetterhead;
  companies: CompanyLetterhead[];
}) {
  const [form, setForm] = useState<CompanyLetterhead>(initial);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string>(initial.updatedAt);
  const isUs = form.jurisdiction === "US";

  const update = <K extends keyof CompanyLetterhead>(key: K, value: CompanyLetterhead[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 300_000) {
      toast.error("Logo file must be under 300 KB (PNG, JPG, WebP, or SVG).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        update("logoDataUrl", reader.result);
        toast.success("Logo loaded into live letterhead preview.");
      }
    };
    reader.readAsDataURL(file);
  };

  const applyDesignIdea = (preset: "fintech" | "legal" | "saas") => {
    if (preset === "fintech") {
      setForm((prev) => ({ ...prev, templateStyle: "executive", accentColor: "#047857" }));
      toast.success("Applied Executive Fintech style.");
    } else if (preset === "legal") {
      setForm((prev) => ({ ...prev, templateStyle: "classic", accentColor: "#1e3a8a" }));
      toast.success("Applied Classic Boardroom & CS style.");
    } else {
      setForm((prev) => ({ ...prev, templateStyle: "modern", accentColor: "#0f1b16" }));
      toast.success("Applied Modern SaaS Obsidian style.");
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/ops/letterhead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json()) as { letterhead?: CompanyLetterhead; error?: string };
      if (!res.ok || !data.letterhead) {
        throw new Error(data.error || "Could not save letterhead.");
      }
      setForm(data.letterhead);
      setLastSavedAt(data.letterhead.updatedAt);
      toast.success("Official company letterhead finalized & synced across HR, CS & Legal Studio.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save letterhead.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8 py-8 space-y-6">
      <CompanySwitcher companies={companies} activeCompany={form} />

      {/* Page Header */}
      <div className="no-print flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#047857] dark:text-[#10b981]">
            Company OS · Brand Identity Agent
          </p>
          <h1
            className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#0f1b16] dark:text-[#fafafa] mt-1"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            Official Corporate Letterhead Studio
          </h1>
          <p className="text-sm text-[#47524d] dark:text-[#a1a1aa] mt-1 max-w-2xl">
            No designer needed. Drop your logo, statutory CIN/GSTIN, and design direction — SutraLedger saves your finalized letterhead and stamps it onto every HR, Company Secretary, and Legal document automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3.5 py-2 text-xs font-medium text-[#0f1b16] dark:text-[#fafafa] hover:bg-black/[0.03] dark:hover:bg-white/[0.06] transition cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Test Print / PDF</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#047857] hover:bg-[#065f46] disabled:opacity-60 text-white px-4 py-2 text-xs font-semibold shadow-2xs transition cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{saving ? "Saving…" : "Finalize & Save Letterhead"}</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <section className="no-print xl:col-span-5 surface-card rounded-2xl p-5 sm:p-6 space-y-6">
          {/* Quick Design Direction Presets */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <label className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#047857]" />
                Quick Brand Direction
              </label>
              <span className="text-[10.5px] font-mono text-[#6f7a74]">
                Synced {new Date(lastSavedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => applyDesignIdea("fintech")}
                className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#f8f7f4] dark:bg-white/[0.03] px-2.5 py-2 text-[11.5px] font-medium text-[#0f1b16] dark:text-[#fafafa] hover:border-[#047857] transition cursor-pointer"
              >
                Mercury Editorial
              </button>
              <button
                type="button"
                onClick={() => applyDesignIdea("legal")}
                className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#f8f7f4] dark:bg-white/[0.03] px-2.5 py-2 text-[11.5px] font-medium text-[#0f1b16] dark:text-[#fafafa] hover:border-[#047857] transition cursor-pointer"
              >
                Boardroom CS
              </button>
              <button
                type="button"
                onClick={() => applyDesignIdea("saas")}
                className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#f8f7f4] dark:bg-white/[0.03] px-2.5 py-2 text-[11.5px] font-medium text-[#0f1b16] dark:text-[#fafafa] hover:border-[#047857] transition cursor-pointer"
              >
                Modern Obsidian
              </button>
            </div>
          </div>

          {/* Logo Upload */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">
              Company Logo (PNG, JPG, or SVG)
            </label>
            <div className="flex items-center gap-3">
              <label className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-dashed border-black/[0.18] dark:border-white/[0.18] bg-[#f8f7f4] dark:bg-white/[0.02] px-4 py-2.5 text-xs font-medium text-[#47524d] dark:text-[#a1a1aa] hover:border-[#047857] hover:text-[#0f1b16] dark:hover:text-white transition cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <span>{form.logoDataUrl ? "Replace Logo Image" : "Upload Logo (max 300 KB)"}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleLogoUpload} className="hidden" />
              </label>
              {form.logoDataUrl && (
                <button
                  type="button"
                  onClick={() => update("logoDataUrl", null)}
                  title="Remove logo"
                  className="rounded-xl border border-black/[0.08] dark:border-white/[0.1] p-2.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Template Style */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">
              Letterhead Architecture
            </label>
            <div className="grid grid-cols-2 gap-2">
              {STYLE_OPTIONS.map((opt) => {
                const active = form.templateStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update("templateStyle", opt.id)}
                    className={`text-left rounded-xl p-3 border transition cursor-pointer ${
                      active
                        ? "border-[#047857] bg-[#047857]/[0.06] dark:bg-[#10b981]/[0.12]"
                        : "border-black/[0.08] dark:border-white/[0.08] hover:border-black/20 dark:hover:border-white/20"
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">{opt.name}</p>
                    <p className="text-[10.5px] text-[#6f7a74] mt-0.5 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Color */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">
              Brand Accent Color
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_SWATCHES.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  onClick={() => update("accentColor", sw.hex)}
                  title={sw.name}
                  className={`h-7 w-7 rounded-full border-2 transition cursor-pointer ${
                    form.accentColor.toLowerCase() === sw.hex.toLowerCase()
                      ? "border-[#0f1b16] dark:border-white scale-110"
                      : "border-transparent"
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              ))}
              <input
                type="color"
                aria-label="Custom brand color"
                value={form.accentColor}
                onChange={(e) => update("accentColor", e.target.value)}
                className="h-7 w-9 rounded-lg border border-black/[0.12] bg-transparent cursor-pointer"
              />
            </div>
          </div>

          {/* Logo Watermark Controls */}
          <div className="space-y-3 pt-2 border-t border-black/[0.07] dark:border-white/[0.07]">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#0f1b16] dark:text-[#fafafa]">
                Logo &amp; Brand Watermark
              </label>
              <button
                type="button"
                onClick={() => update("watermarkEnabled", !form.watermarkEnabled)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  form.watermarkEnabled
                    ? "bg-[#047857]/12 text-[#047857] dark:text-[#10b981]"
                    : "bg-black/[0.06] text-[#6f7a74]"
                }`}
              >
                {form.watermarkEnabled ? "Watermark ON" : "Watermark OFF"}
              </button>
            </div>
            {form.watermarkEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    Watermark Label
                  </label>
                  <input
                    type="text"
                    value={form.watermarkText}
                    onChange={(e) => update("watermarkText", e.target.value)}
                    placeholder="CONFIDENTIAL / COMPANY NAME"
                    className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                    Opacity ({Math.round((form.watermarkOpacity ?? 0.06) * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={3}
                    max={16}
                    value={Math.round((form.watermarkOpacity ?? 0.06) * 100)}
                    onChange={(e) => update("watermarkOpacity", Number(e.target.value) / 100)}
                    className="w-full accent-[#047857] mt-1.5 cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Legal Entity Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-black/[0.07] dark:border-white/[0.07]">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                Registered Company Legal Name
              </label>
              <input
                type="text"
                value={form.companyName}
                onChange={(e) => update("companyName", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                Tagline / Subtitle
              </label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => update("tagline", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                {isUs ? "Delaware File #" : "CIN (Companies Act)"}
              </label>
              <input
                type="text"
                value={form.cin}
                onChange={(e) => update("cin", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-mono text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                {isUs ? "Federal EIN" : "GSTIN"}
              </label>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => update("gstin", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs font-mono text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                Registered Office Address
              </label>
              <input
                type="text"
                value={form.registeredAddress}
                onChange={(e) => update("registeredAddress", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                Official Email
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                Phone
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => update("phone", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                Authorized Signatory
              </label>
              <input
                type="text"
                value={form.signatoryName}
                onChange={(e) => update("signatoryName", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                Signatory Title
              </label>
              <input
                type="text"
                value={form.signatoryTitle}
                onChange={(e) => update("signatoryTitle", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#47524d] dark:text-[#a1a1aa] mb-1">
                Footer Note
              </label>
              <input
                type="text"
                value={form.footerNote}
                onChange={(e) => update("footerNote", e.target.value)}
                className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#18181b] px-3 py-2 text-xs text-[#0f1b16] dark:text-[#fafafa]"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between">
            <Link
              href={`/studio?company=${encodeURIComponent(form.id)}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#047857] dark:text-[#10b981] hover:underline"
            >
              <span>Use in HR · CS · Legal Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="rounded-xl bg-[#0f1b16] dark:bg-white text-white dark:text-[#0f1b16] px-4 py-2 text-xs font-semibold hover:opacity-90 transition cursor-pointer"
            >
              {saving ? "Saving…" : "Save Letterhead"}
            </button>
          </div>
        </section>

        {/* Right Live A4 Preview */}
        <section className="xl:col-span-7 space-y-3">
          <div className="no-print flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6f7a74]">
              Live A4 Print Preview
            </span>
            <span className="text-[11px] text-[#6f7a74]">
              Auto-applied to all HR, CS &amp; Legal exports
            </span>
          </div>
          <LetterheadSheet
            letterhead={form}
            documentTitle="Official Corporate Letterhead Specimen"
            documentSubtitle={`STYLE: ${form.templateStyle.toUpperCase()}`}
            bodyText={SAMPLE_BODY}
          />
        </section>
      </div>
    </div>
  );
}
