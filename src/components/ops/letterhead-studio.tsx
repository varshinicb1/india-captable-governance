"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Circle,
  CircleCheck,
  Download,
  FileDown,
  FileType,
  Eye,
  EyeOff,
  ImagePlus,
  LayoutTemplate,
  Palette,
  PenLine,
  Plus,
  Printer,
  Stamp,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Upload,
  UserPlus,
  WandSparkles,
} from "lucide-react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import { LetterheadSheet } from "./letterhead-sheet";
import { CompanySwitcher } from "./company-switcher";
import { FONT_STACKS } from "./letterhead-fonts";
import { CompanySeal, sealPropsFromDesign } from "./company-seal";
import { OfficeStamp } from "./office-stamp";
import { downloadSeal, downloadSvgImage, exportDocx, exportPdf, measureSignLayout, safeFileName, svgDataUrl } from "@/lib/letterhead/exporters";
import {
  FONT_PAIRS,
  MARK_INK_COLORS,
  MARK_PRESETS,
  MAX_SIGNATORIES,
  MAX_SIGN_BLOCKS,
  DEFAULT_PLACEMENT,
  PLACEMENT_LIMITS,
  SEAL_ROLES,
  type Placement,
  type SignAlign,
  resolveMark,
  placeFromAddress,
  type MarkGroup,
  type MarkInk,
  SEAL_INK_COLORS,
  TEMPLATES,
  sealColor,
  type SealInk,
  type SealStyle,
  type Signatory,
  type IdKey,
  type LetterheadDesign,
  type TemplateCategory,
  type TemplateId,
} from "@/lib/letterhead/design";
import { buildSuggestions, type LetterheadPalette, type LogoColorAnalysis, type PaletteSuggestion } from "@/lib/letterhead/palette";
import { contrastRatio, describeColor, ensureContrastOnWhite, isHex, normalizeHex } from "@/lib/letterhead/color";
import { extractLogoColors } from "@/lib/letterhead/extract-logo-colors";
import { cleanSignature, prepareLogo } from "@/lib/letterhead/image-tools";
import {
  checkCin,
  checkGstin,
  checkIec,
  checkLlpin,
  checkPan,
  checkTan,
  checkUdyam,
  panFromGstin,
  section12Checklist,
  type IdCheck,
} from "@/lib/letterhead/india-ids";
import { logGeneratedDocument } from "@/lib/audit/client";

/* ------------------------------------------------------------------ */
/* Sample documents for the live preview                               */
/* ------------------------------------------------------------------ */

type SampleId = "blank" | "letter" | "offer" | "resolution";

const today = () => new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });

function sampleBody(id: SampleId, lh: CompanyLetterhead): { title?: string; subtitle?: string; body: string } {
  const name = lh.companyName;
  const us = lh.jurisdiction === "US";
  const bank = us ? "JPMorgan Chase Bank, N.A." : "HDFC Bank Limited";
  switch (id) {
    case "offer":
      return {
        title: "Offer of employment",
        subtitle: "REF HR/2026/014",
        body: `Date: ${today()}

Dear Ananya,

We are delighted to offer you the position of Senior Product Designer at ${name}, reporting to the Head of Product, with effect from 2 January 2027.

${us ? "Your annual base salary will be US$ 165,000, along with 12,000 stock options under the company's 2025 Equity Incentive Plan" : "Your annual cost to company will be ₹ 24,00,000, along with 12,000 employee stock options under the company's ESOP Plan 2025"}, vesting over four years with a one-year cliff.

Please sign and return a copy of this letter to confirm your acceptance by 15 December 2026.

We look forward to building with you.`,
      };
    case "resolution":
      return {
        title: "Certified true copy of board resolution",
        subtitle: "BM 07/2026",
        body: `CERTIFIED TRUE COPY OF THE RESOLUTION PASSED BY THE BOARD OF DIRECTORS OF ${name.toUpperCase()} AT ITS MEETING HELD ON ${today().toUpperCase()} AT THE REGISTERED OFFICE OF THE COMPANY

"RESOLVED THAT pursuant to ${us ? "Section 141 of the Delaware General Corporation Law" : "Section 179 and other applicable provisions of the Companies Act, 2013"}, consent of the Board be and is hereby accorded to open a current account with ${bank}, and that any one Director of the Company be authorised to operate the said account."

"RESOLVED FURTHER THAT any Director of the Company be and is hereby authorised to sign and submit all documents and do all such acts as may be necessary to give effect to this resolution."`,
      };
    case "letter":
      return {
        body: `Date: ${today()}

To,
The Branch Manager
${us ? "JPMorgan Chase Bank, N.A., Market Street Branch\nSan Francisco, CA 94104" : "HDFC Bank Limited, HSR Layout Branch\nBengaluru 560102"}

Subject: Request to update authorised signatories

Dear Sir / Madam,

Further to the board resolution dated ${today()}, we request you to update the list of authorised signatories for our current account. A certified copy of the resolution and KYC documents of the new signatory are enclosed.

Thank you for your support.`,
      };
    default:
      return { body: "" };
  }
}

const SAMPLES: Array<{ id: SampleId; label: string }> = [
  { id: "blank", label: "Blank" },
  { id: "letter", label: "Letter" },
  { id: "offer", label: "Offer" },
  { id: "resolution", label: "Resolution" },
];

const CURATED: Array<{ name: string; palette: LetterheadPalette }> = [
  { name: "Ink & brass", palette: { primary: "#1b2733", secondary: "#b8955a", ink: "#0f161d", tint: "#f7f4ee" } },
  { name: "Peacock", palette: { primary: "#0f5e6e", secondary: "#d9a441", ink: "#0d2328", tint: "#f0f6f6" } },
  { name: "Saffron", palette: { primary: "#d9731f", secondary: "#1f3a5f", ink: "#1d1a17", tint: "#fdf6ee" } },
  { name: "Forest", palette: { primary: "#1f5135", secondary: "#c9a25b", ink: "#13241a", tint: "#f2f6f2" } },
  { name: "Oxblood", palette: { primary: "#7a1f2b", secondary: "#c7a17a", ink: "#21161a", tint: "#faf3f2" } },
  { name: "Indigo", palette: { primary: "#2f3c8f", secondary: "#e3a33b", ink: "#141833", tint: "#f2f3fb" } },
];

const CATEGORIES: Array<"All" | TemplateCategory> = ["All", "Corporate", "Startup", "Legal & CS", "Creative"];

type Tab = "design" | "colour" | "details" | "signoff" | "stamps";

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

/** Renders a sheet at true paper width (96 dpi) and scales it to fit its container. */
function ScaledPage({ paper, children, className = "", printTarget = false }: { paper: "A4" | "Letter"; children: ReactNode; className?: string; printTarget?: boolean }) {
  const pageWidth = paper === "Letter" ? 816 : 794;
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [height, setHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const measure = () => {
      const s = o.clientWidth / pageWidth;
      setScale(s);
      setHeight(i.offsetHeight * s);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [pageWidth]);

  return (
    <div ref={outer} className={`relative w-full ${printTarget ? "lh-print-outer" : ""} ${className}`} style={{ height }}>
      <div
        ref={inner}
        className={`absolute top-0 left-0 origin-top-left ${printTarget ? "lh-print-target" : ""}`}
        style={{ width: pageWidth, transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange, size = "md" }: { value: T; options: Array<{ id: T; label: ReactNode }>; onChange: (v: T) => void; size?: "sm" | "md" }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto [scrollbar-width:none] rounded-full p-0.5 bg-surface-subtle border border-line" role="tablist">
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.id)}
            className={`shrink-0 whitespace-nowrap rounded-full font-semibold transition-colors cursor-pointer ${size === "sm" ? "px-2.5 py-1 text-[11.5px]" : "px-3 sm:px-3.5 py-1.5 text-xs"} ${
              active ? "bg-surface-solid text-fg shadow-[0_1px_2px_rgba(0,0,0,0.08),inset_0_1px_0_var(--glass-edge)]" : "text-fg-muted hover:text-fg"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Section({ title, hint, children, action }: { title: string; hint?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-semibold text-fg">{title}</h3>
          {hint && <p className="text-xs text-fg-muted mt-0.5">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const inputCls =
  "w-full rounded-xl border border-line bg-surface-solid/70 px-3 py-2 text-[13px] text-fg placeholder:text-fg-faint focus:outline-none focus:border-line-strong focus:ring-4 focus:ring-black/[0.04] dark:focus:ring-white/[0.06] transition";

function Field({
  label,
  value,
  onChange,
  placeholder,
  mono,
  check,
  span2,
  type = "text",
  trailing,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
  check?: IdCheck;
  span2?: boolean;
  type?: string;
  trailing?: ReactNode;
}) {
  const tone =
    check?.status === "error" ? "text-late" : check?.status === "warn" ? "text-due" : check?.status === "ok" ? "text-pos" : "text-fg-muted";
  return (
    <label className={`block ${span2 ? "sm:col-span-2" : ""}`}>
      <span className="flex items-center justify-between gap-2 mb-1">
        <span className="text-xs font-medium text-fg-secondary">{label}</span>
        {trailing}
      </span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputCls} ${mono ? "font-mono uppercase tracking-[0.02em]" : ""}`}
        spellCheck={!mono}
      />
      {check && check.status !== "empty" && "note" in check && check.note && (
        <span className={`mt-1 flex items-start gap-1 text-[11.5px] leading-snug ${tone}`}>
          {check.status === "ok" ? <CircleCheck className="h-3.5 w-3.5 mt-px shrink-0" /> : <TriangleAlert className="h-3.5 w-3.5 mt-px shrink-0" />}
          {check.note}
        </span>
      )}
      {check?.status === "ok" && !("note" in check && check.note) && (
        <span className="mt-1 flex items-center gap-1 text-[11.5px] text-pos">
          <CircleCheck className="h-3.5 w-3.5" /> Looks right
        </span>
      )}
    </label>
  );
}

function ShowToggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
        on ? "text-fg-secondary hover:bg-surface-subtle" : "text-fg-faint hover:text-fg-muted"
      }`}
      title={on ? "Shown on letterhead" : "Hidden from letterhead"}
    >
      {on ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
      {on ? "Shown" : "Hidden"}
    </button>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-10 rounded-full transition-colors cursor-pointer shrink-0 ${on ? "bg-pos" : "bg-black/15 dark:bg-white/20"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? "left-[18px]" : "left-0.5"}`} />
    </button>
  );
}

function Swatches({ palette, size = 18 }: { palette: LetterheadPalette; size?: number }) {
  return (
    <span className="inline-flex">
      {[palette.primary, palette.secondary, palette.ink, palette.tint].map((c, i) => (
        <span
          key={`${c}-${i}`}
          className="rounded-full ring-2 ring-[var(--bg-surface-solid)]"
          style={{ backgroundColor: c, width: size, height: size, marginLeft: i ? -size * 0.3 : 0 }}
        />
      ))}
    </span>
  );
}

function ColorInput({ label, value, onChange, note }: { label: string; value: string; onChange: (v: string) => void; note?: ReactNode }) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }
  return (
    <div className="rounded-2xl border border-line bg-surface-solid/60 p-2.5 flex items-center gap-2.5">
      <label className="relative h-10 w-10 rounded-xl overflow-hidden shrink-0 cursor-pointer ring-1 ring-black/10" style={{ backgroundColor: value }}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer" aria-label={`${label} colour`} />
      </label>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-fg">{label}</p>
        <input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (isHex(e.target.value)) onChange(normalizeHex(e.target.value));
          }}
          className="w-full bg-transparent font-mono text-[12px] text-fg-muted uppercase focus:outline-none"
          aria-label={`${label} hex`}
        />
        {note}
      </div>
    </div>
  );
}

/** A labelled slider with a big touch target and fine-step buttons, so it is easy to use on a phone. */
function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
  disabled = false,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  disabled?: boolean;
  format?: (v: number) => string;
}) {
  const clampV = (v: number) => Math.min(max, Math.max(min, v));
  const shown = format ? format(value) : `${value}${unit}`;
  return (
    <div className={disabled ? "opacity-50" : ""}>
      <div className="flex items-center justify-between mb-0.5">
        <span className="text-xs font-medium text-fg-secondary">{label}</span>
        <span className="text-xs font-num tabular-nums text-fg-muted">{shown}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={disabled || value <= min}
          onClick={() => onChange(clampV(value - step))}
          className="h-9 w-9 shrink-0 rounded-full ring-1 ring-line text-fg-secondary hover:text-fg hover:ring-line-strong disabled:opacity-40 cursor-pointer text-base leading-none"
          aria-label={`${label}: less`}
        >
          −
        </button>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-9 w-full min-w-0 accent-[var(--text-primary)] cursor-pointer touch-pan-y"
          aria-label={label}
        />
        <button
          type="button"
          disabled={disabled || value >= max}
          onClick={() => onChange(clampV(value + step))}
          className="h-9 w-9 shrink-0 rounded-full ring-1 ring-line text-fg-secondary hover:text-fg hover:ring-line-strong disabled:opacity-40 cursor-pointer text-base leading-none"
          aria-label={`${label}: more`}
        >
          +
        </button>
      </div>
    </div>
  );
}

/** Left/right, up/down, size and turn for a seal or a stamp, with a reset. */
function PlacementControls({ title, value, onChange }: { title: string; value: Placement; onChange: (p: Placement) => void }) {
  const set = (patch: Partial<Placement>) => onChange({ ...value, ...patch });
  const moved = value.x !== 0 || value.y !== 0 || value.scale !== 100 || value.rotate !== 0;
  return (
    <div className="rounded-2xl ring-1 ring-line p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-fg">{title}</p>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_PLACEMENT })}
          disabled={!moved}
          className="inline-flex items-center gap-1 text-[11.5px] text-fg-muted hover:text-fg disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
        <Slider
          label="Left / right"
          value={value.x}
          min={-PLACEMENT_LIMITS.x}
          max={PLACEMENT_LIMITS.x}
          step={2}
          onChange={(x) => set({ x })}
          format={(v) => (v === 0 ? "Centre" : v < 0 ? `${-v} left` : `${v} right`)}
        />
        <Slider
          label="Up / down"
          value={value.y}
          min={-PLACEMENT_LIMITS.y}
          max={PLACEMENT_LIMITS.y}
          step={2}
          onChange={(y) => set({ y })}
          format={(v) => (v === 0 ? "Level" : v < 0 ? `${-v} up` : `${v} down`)}
        />
        <Slider label="Size" value={value.scale} min={PLACEMENT_LIMITS.scaleMin} max={PLACEMENT_LIMITS.scaleMax} step={5} unit="%" onChange={(scale) => set({ scale })} />
        <Slider
          label="Turn"
          value={value.rotate}
          min={-PLACEMENT_LIMITS.rotate}
          max={PLACEMENT_LIMITS.rotate}
          onChange={(rotate) => set({ rotate })}
          format={(v) => `${v}°`}
        />
      </div>
    </div>
  );
}

const NAME_WEIGHT_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "0", label: "Layout" },
  { id: "400", label: "Regular" },
  { id: "600", label: "Semibold" },
  { id: "700", label: "Bold" },
  { id: "900", label: "Black" },
];
const SIGN_ALIGN_OPTIONS: Array<{ id: SignAlign; label: string }> = [
  { id: "left", label: "Left" },
  { id: "spread", label: "Spread" },
  { id: "right", label: "Right" },
];

/* ------------------------------------------------------------------ */
/* Studio                                                              */
/* ------------------------------------------------------------------ */

const SEAL_OPTIONS: Array<{ id: SealStyle; label: string }> = [
  { id: "round", label: "Round" },
  { id: "classic", label: "Classic" },
  { id: "oval", label: "Oval" },
  { id: "stamp", label: "Stamp" },
  { id: "emboss", label: "Embossed" },
];
const MARK_INK_OPTIONS: Array<{ id: MarkInk; label: string }> = [
  { id: "red", label: "Red" },
  { id: "blue", label: "Blue" },
  { id: "green", label: "Green" },
  { id: "black", label: "Black" },
  { id: "brand", label: "Brand" },
];
const MARK_GROUPS: MarkGroup[] = ["Confidentiality", "Copies", "Accounts", "Approvals", "Legal", "GST invoices"];
const SEAL_INK_OPTIONS: Array<{ id: SealInk; label: string }> = [
  { id: "brand", label: "Brand" },
  { id: "blue", label: "Stamp blue" },
  { id: "red", label: "Red" },
  { id: "black", label: "Black" },
];

export function LetterheadStudio({
  initial,
  companies,
  employees = [],
}: {
  initial: CompanyLetterhead;
  companies: CompanyLetterhead[];
  employees?: Array<{ id: string; fullName: string; designation: string }>;
}) {
  const [form, setForm] = useState<CompanyLetterhead>(initial);
  const [saved, setSaved] = useState<string>(() => JSON.stringify(initial));
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<Tab>("design");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [sample, setSample] = useState<SampleId>("letter");
  const [analysis, setAnalysis] = useState<LogoColorAnalysis | null>(null);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [previewSigner, setPreviewSigner] = useState<string | null>(null);
  const isUs = form.jurisdiction === "US";
  const d = form.design;
  const dirty = useMemo(() => JSON.stringify(form) !== saved, [form, saved]);

  const update = <K extends keyof CompanyLetterhead>(key: K, value: CompanyLetterhead[K]) => setForm((p) => ({ ...p, [key]: value }));
  const updateDesign = <K extends keyof LetterheadDesign>(key: K, value: LetterheadDesign[K]) =>
    setForm((p) => ({ ...p, design: { ...p.design, [key]: value } }));
  const setPalette = (palette: LetterheadPalette, source: "logo" | "manual") =>
    setForm((p) => ({ ...p, accentColor: palette.primary, design: { ...p.design, palette, paletteSource: source } }));

  // Read the current logo's colours once so suggestions are ready.
  useEffect(() => {
    let cancelled = false;
    if (!initial.logoDataUrl) return;
    extractLogoColors(initial.logoDataUrl).then((a) => {
      if (!cancelled) setAnalysis(a);
    });
    return () => {
      cancelled = true;
    };
  }, [initial.logoDataUrl]);

  const suggestions: PaletteSuggestion[] = useMemo(
    () => analysis?.suggestions ?? buildSuggestions(d.palette, false),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [analysis],
  );

  const applyLogo = useCallback(async (file: File) => {
    setReading(true);
    try {
      const dataUrl = await prepareLogo(file);
      const result = await extractLogoColors(dataUrl);
      let previous: CompanyLetterhead | null = null;
      setForm((p) => {
        previous = p;
        const palette = result.suggestions[0]!.palette;
        return { ...p, logoDataUrl: dataUrl, accentColor: palette.primary, design: { ...p.design, palette, paletteSource: "logo" } };
      });
      setAnalysis(result);
      toast.success(result.monochrome ? "Logo added. It's black and white, so we paired it with brass." : "Logo added. Colours matched to your logo.", {
        action: {
          label: "Undo colours",
          onClick: () => previous && setForm((p) => ({ ...p, accentColor: previous!.accentColor, design: { ...p.design, palette: previous!.design.palette, paletteSource: previous!.design.paletteSource } })),
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't read that logo.");
    } finally {
      setReading(false);
    }
  }, []);

  const onLogoInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void applyLogo(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) void applyLogo(file);
  };

  /* ---------- signatories ---------- */
  const signatories: Signatory[] = d.signatories.length
    ? d.signatories
    : [{ id: "sig1", name: form.signatoryName, title: form.signatoryTitle, signatureDataUrl: d.signatureDataUrl, scale: 100 }];
  const defaultSignerId = d.signatories.length ? d.defaultSignatoryId ?? signatories[0]!.id : "sig1";
  const teamToAdd = employees.filter((e) => !signatories.some((s) => s.name.trim().toLowerCase() === e.fullName.toLowerCase()));

  const setSignatories = (list: Signatory[], defaultId?: string | null) =>
    setForm((p) => {
      const def = list.find((x) => x.id === defaultId) ?? list[0];
      return {
        ...p,
        signatoryName: def?.name ?? p.signatoryName,
        signatoryTitle: def?.title ?? p.signatoryTitle,
        design: { ...p.design, signatories: list, defaultSignatoryId: def?.id ?? null, signatureDataUrl: def?.signatureDataUrl ?? null },
      };
    });
  // Who signs letters, in order. Empty means just the default signatory.
  const signerIds = d.signerIds.filter((id) => d.signatories.some((s) => s.id === id));
  const toggleSigner = (id: string) => {
    if (!d.signatories.length) {
      // Promote the legacy single signatory into the list first, so it can be picked.
      setSignatories(signatories, defaultSignerId);
    }
    const next = signerIds.includes(id) ? signerIds.filter((x) => x !== id) : [...(signerIds.length ? signerIds : [defaultSignerId]), id];
    updateDesign("signerIds", [...new Set(next)].slice(0, MAX_SIGN_BLOCKS));
  };
  const moveSigner = (id: string, dir: -1 | 1) => {
    const i = signerIds.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= signerIds.length) return;
    const next = [...signerIds];
    [next[i], next[j]] = [next[j]!, next[i]!];
    updateDesign("signerIds", next);
  };
  const patchSignatory = (id: string, patch: Partial<Signatory>) =>
    setSignatories(signatories.map((x) => (x.id === id ? { ...x, ...patch } : x)), defaultSignerId);
  const addSignatory = (name = "", title = "") => {
    const id = `sig${Date.now().toString(36)}`;
    setSignatories([...signatories, { id, name, title, signatureDataUrl: null, scale: 100 }], defaultSignerId);
  };
  // The last uploaded signature stays editable: ink pickup slider and "use as uploaded".
  const [sigEdit, setSigEdit] = useState<{ id: string; file: File; sensitivity: number; asIs: boolean; mode: string } | null>(null);
  const runSignature = async (id: string, file: File, sensitivity: number, asIs: boolean, announce: boolean) => {
    try {
      const res = await cleanSignature(file, { sensitivity, asIs });
      patchSignatory(id, { signatureDataUrl: res.dataUrl });
      setSigEdit({ id, file, sensitivity, asIs: asIs || res.fellBack, mode: res.fellBack ? "as-is" : res.mode });
      if (!announce) return;
      if (res.fellBack) toast.message("We couldn't separate the ink, so we used the image as uploaded. Move the slider to try again.");
      else if (res.mode === "transparent") toast.success("Signature added as it is. Its background was already transparent.");
      else toast.success("Signature added. Background removed and ink darkened.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't read that signature.");
    }
  };
  const onSignatureFor = async (id: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await runSignature(id, file, 50, false, true);
  };

  /* ---------- seal and exports ---------- */
  const sealRef = useRef<HTMLDivElement>(null);
  const sealProps = sealPropsFromDesign(d, form);
  const markRef = useRef<HTMLDivElement>(null);
  const mark = resolveMark(d);
  const markDateText = d.markDate ? new Date().toLocaleDateString(isUs ? "en-US" : "en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "";
  const markSvg = () => markRef.current?.querySelector("svg") ?? null;
  const pickMark = (id: string | null) =>
    setForm((p) => {
      const preset = MARK_PRESETS.find((m) => m.id === id);
      return { ...p, design: { ...p.design, markId: id, markLabel: "", markSub: "", markInk: preset?.ink ?? p.design.markInk } };
    });
  const handleMarkDownload = async (format: "png" | "svg") => {
    const svg = markSvg();
    if (!svg || !mark) return;
    try {
      await downloadSvgImage(svg, `${form.companyName} ${mark.label} stamp`, format);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't download the stamp.");
    }
  };
  const resetSealWording = () =>
    setForm((p) => ({
      ...p,
      design: { ...p.design, sealName: "", sealCity: "", sealRegLine: "", sealShowReg: true, sealCentre: "", sealStampTop: "For", sealRole: "Authorised Signatory", sealLogoScale: 100 },
    }));
  const sealSvg = () => sealRef.current?.querySelector("svg") ?? null;

  const handleSealDownload = async (format: "png" | "svg") => {
    const svg = sealSvg();
    if (!svg) return;
    try {
      await downloadSeal(svg, form.companyName, format);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't download the seal.");
    }
  };

  const [exporting, setExporting] = useState<null | "pdf" | "docx">(null);
  const handlePdf = async () => {
    const node = document.querySelector<HTMLElement>(".lh-print-target article");
    if (!node) return;
    setExporting("pdf");
    try {
      await logGeneratedDocument({ kind: "letterhead", title: `${form.companyName} ${sample === "blank" ? "letterhead" : sample}`, format: "pdf" });
      await exportPdf(node, d.paper, safeFileName(`${form.companyName} ${sample === "blank" ? "letterhead" : sample}`, "pdf"), {
        runningHead: `${form.companyName} · ${sampleDoc.title || "Letter"} (continued)`,
      });
      toast.success("PDF downloaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the PDF.");
    } finally {
      setExporting(null);
    }
  };
  const handleDocx = async () => {
    setExporting("docx");
    try {
      const svg = d.showSeal ? sealSvg() : null;
      const mSvg = mark ? markSvg() : null;
      const doc = sampleBody(sample, form);
      await logGeneratedDocument({ kind: "letterhead", title: `${form.companyName} ${sample === "blank" ? "letterhead template" : sample}`, format: "docx" });
      await exportDocx(
        form,
        {
          title: sample === "blank" ? undefined : doc.title,
          body: sample === "blank" ? undefined : doc.body,
          signatoryId: previewSigner,
          sealPng: svg ? svgDataUrl(svg) : null,
          markPng: mSvg ? svgDataUrl(mSvg) : null,
          markPlacement: mark?.shape === "word" ? "top" : "signature",
          signLayout: measureSignLayout(document.querySelector<HTMLElement>(".lh-print-target article")),
        },
        safeFileName(`${form.companyName} ${sample === "blank" ? "letterhead template" : sample}`, "docx"),
      );
      toast.success("Word file downloaded. The letterhead sits in the header and footer, so every page keeps it.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the Word file.");
    } finally {
      setExporting(null);
    }
  };

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/ops/letterhead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json()) as { letterhead?: CompanyLetterhead; error?: string };
      if (!res.ok || !data.letterhead) throw new Error(data.error || "Could not save letterhead.");
      setForm(data.letterhead);
      setSaved(JSON.stringify(data.letterhead));
      toast.success("Letterhead saved. Every new document will use it.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save letterhead.");
    } finally {
      setSaving(false);
    }
  }, [form]);

  // ⌘S / Ctrl+S saves; warn before leaving with unsaved changes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!saving) void handleSave();
      }
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [dirty, handleSave, saving]);

  const handlePrint = () => {
    const styleTag = document.createElement("style");
    styleTag.textContent = `@page { size: ${d.paper === "Letter" ? "letter" : "A4"}; margin: 0; }`;
    document.head.appendChild(styleTag);
    document.body.classList.add("print-letterhead");
    const cleanup = () => {
      document.body.classList.remove("print-letterhead");
      styleTag.remove();
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
  };

  /* ---------- checks ---------- */
  const checks: Record<IdKey, IdCheck> = {
    cin: checkCin(form.cin),
    gstin: checkGstin(form.gstin),
    pan: checkPan(d.pan),
    tan: checkTan(d.tan),
    llpin: checkLlpin(d.llpin),
    udyam: checkUdyam(d.udyam),
    iec: checkIec(d.iec),
  };
  const s12 = section12Checklist({ ...form, llpin: d.llpin, isLlp: d.entityType === "llp" });
  const s12Done = s12.filter((i) => i.done).length;
  const textContrast = contrastRatio(ensureContrastOnWhite(d.palette.primary), "#ffffff");
  const rawContrast = contrastRatio(d.palette.primary, "#ffffff");
  const derivedPan = panFromGstin(form.gstin);

  const sampleDoc = sampleBody(sample, form);
  // Suggested company-name colours: the letterhead palette first, then the colours found in the logo.
  const nameColorChoices = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ hex: string; label: string }> = [];
    const add = (hex: string, label: string) => {
      const h = normalizeHex(hex);
      if (!isHex(h) || seen.has(h)) return;
      seen.add(h);
      out.push({ hex: h, label });
    };
    add(ensureContrastOnWhite(d.palette.primary, 4.5), "brand colour");
    add(d.palette.secondary, "second colour");
    add(d.palette.ink, "ink");
    for (const c of analysis?.swatches ?? []) add(c, describeColor(c));
    add("#111418", "black");
    add("#ffffff", "white (for dark bands)");
    return out.slice(0, 9);
  }, [analysis, d.palette]);
  const visibleTemplates = TEMPLATES.filter((t) => category === "All" || t.category === category);
  const thumbBody = "";

  return (
    <div className="page space-y-8">
      <CompanySwitcher companies={companies} activeCompany={form} />

      {/* Header */}
      <div className="no-print flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-fg-muted">Brand · Letterhead</p>
          <h1 className="page-title text-fg mt-1">Letterhead</h1>
          <p className="text-sm text-fg-secondary mt-1 max-w-2xl">
            Design it once. Every offer letter, resolution, invoice and notice uses it automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex rounded-full">
            <button type="button" onClick={() => void handlePdf()} disabled={exporting !== null} className="btn btn-secondary btn-sm rounded-r-none border-r-0">
              <FileDown className="h-3.5 w-3.5" />
              {exporting === "pdf" ? "Making PDF…" : "PDF"}
            </button>
            <button type="button" onClick={() => void handleDocx()} disabled={exporting !== null} className="btn btn-secondary btn-sm rounded-none border-r-0">
              <FileType className="h-3.5 w-3.5" />
              {exporting === "docx" ? "Making Word…" : "Word"}
            </button>
            <button type="button" onClick={handlePrint} className="btn btn-secondary btn-sm rounded-l-none" aria-label="Print">
              <Printer className="h-3.5 w-3.5" />
            </button>
          </div>
          <button type="button" onClick={handleSave} disabled={saving || !dirty} className="btn btn-primary btn-sm">
            <Check className="h-3.5 w-3.5" />
            {saving ? "Saving…" : dirty ? "Save letterhead" : "Saved"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)] gap-6 items-start">
        {/* ---------------- Controls ---------------- */}
        <section className="no-print surface-card p-5 sm:p-6 space-y-6 order-2 xl:order-1">
          <div className="flex items-center justify-between gap-3">
            <Segmented<Tab>
              value={tab}
              onChange={setTab}
              options={[
                { id: "design", label: <span className="inline-flex items-center gap-1.5"><LayoutTemplate className="hidden sm:block xl:hidden 2xl:block h-3.5 w-3.5" />Design</span> },
                { id: "colour", label: <span className="inline-flex items-center gap-1.5"><Palette className="hidden sm:block xl:hidden 2xl:block h-3.5 w-3.5" />Colour</span> },
                { id: "details", label: <span className="inline-flex items-center gap-1.5"><ShieldCheck className="hidden sm:block xl:hidden 2xl:block h-3.5 w-3.5" />Details</span> },
                { id: "signoff", label: <span className="inline-flex items-center gap-1.5"><PenLine className="hidden sm:block xl:hidden 2xl:block h-3.5 w-3.5" />Sign</span> },
                { id: "stamps", label: <span className="inline-flex items-center gap-1.5"><Stamp className="hidden sm:block xl:hidden 2xl:block h-3.5 w-3.5" />Stamps</span> },
              ]}
            />
          </div>

          {tab === "design" && (
            <div className="space-y-7">
              {/* Logo */}
              <Section title="Logo" hint="We read its colours and theme the letterhead to match.">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  className={`rounded-2xl border border-dashed p-4 flex items-center gap-4 transition ${
                    dragging ? "border-fg bg-surface-subtle" : "border-line-strong"
                  }`}
                >
                  <div className="h-16 w-16 rounded-2xl bg-white ring-1 ring-black/[0.06] flex items-center justify-center shrink-0 overflow-hidden">
                    {form.logoDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={form.logoDataUrl} alt="Logo" className="h-12 w-12 object-contain" />
                    ) : (
                      <ImagePlus className="h-5 w-5 text-fg-faint" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <label className="btn btn-secondary btn-sm">
                        <Upload className="h-3.5 w-3.5" />
                        {reading ? "Reading colours…" : form.logoDataUrl ? "Replace" : "Upload logo"}
                        <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={onLogoInput} className="hidden" />
                      </label>
                      {form.logoDataUrl && (
                        <button type="button" onClick={() => update("logoDataUrl", null)} className="btn btn-secondary btn-sm" aria-label="Remove logo">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-[11.5px] text-fg-muted">SVG or PNG works best. Drop a file here; big images are resized for you.</p>
                  </div>
                </div>
                {analysis && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-subtle px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0">
                      <span className="text-xs text-fg-secondary shrink-0">In your logo</span>
                      <span className="flex flex-wrap gap-1">
                        {analysis.swatches.map((c) => (
                          <button
                            key={c}
                            type="button"
                            title={`Use ${describeColor(c)} ${c.toUpperCase()} as main colour`}
                            onClick={() => setPalette({ ...d.palette, primary: c }, "manual")}
                            className="h-5 w-5 rounded-full ring-1 ring-black/10 cursor-pointer hover:scale-110 transition"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPalette(analysis.suggestions[0]!.palette, "logo")}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-fg hover:underline cursor-pointer shrink-0"
                    >
                      <WandSparkles className="h-3.5 w-3.5" />
                      {d.paletteSource === "logo" ? "Matched" : "Match logo"}
                    </button>
                  </div>
                )}
              </Section>

              {/* Templates */}
              <Section title="Layout" hint={`${TEMPLATES.length} layouts, each shown with your details and colours.`}>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategory(c)}
                      className={`rounded-full px-3 py-1 text-xs font-medium border transition cursor-pointer ${
                        category === c ? "bg-fg text-canvas border-transparent" : "border-line text-fg-secondary hover:border-line-strong"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {visibleTemplates.map((t) => {
                    const active = form.templateStyle === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            templateStyle: t.id as TemplateId,
                            // Emblem is made for the big upright logo behind the text, so switch that on with it.
                            ...(t.id === "emblem" && p.templateStyle !== "emblem"
                              ? { watermarkEnabled: true, watermarkOpacity: Math.max(p.watermarkOpacity ?? 0.06, 0.12) }
                              : {}),
                            design: {
                              ...p.design,
                              // Adopt the layout's typeface unless the user picked one deliberately.
                              font: p.design.font === TEMPLATES.find((x) => x.id === p.templateStyle)?.font ? t.font : p.design.font,
                              ...(t.id === "emblem" && p.templateStyle !== "emblem" ? { watermarkStyle: "centred" as const } : {}),
                            },
                          }))
                        }
                        className={`group text-left rounded-2xl p-2 transition cursor-pointer ${
                          active ? "bg-surface-solid ring-2 ring-fg" : "ring-1 ring-line hover:ring-line-strong hover:bg-surface-solid/60"
                        }`}
                      >
                        <div className="rounded-lg overflow-hidden bg-[#e9e7e1] p-1.5">
                          <ScaledPage paper={d.paper}>
                            <LetterheadSheet letterhead={{ ...form, templateStyle: t.id as TemplateId }} bodyText={thumbBody} blank />
                          </ScaledPage>
                        </div>
                        <div className="px-1 pt-2 pb-0.5">
                          <p className="text-xs font-semibold text-fg flex items-center gap-1">
                            {t.name}
                            {active && <Check className="h-3 w-3" />}
                          </p>
                          <p className="text-[11px] text-fg-muted leading-snug mt-0.5">{t.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Section>

              {/* Company name */}
              <Section
                title="Company name"
                hint="Colour, size, weight and spacing of the name at the top. Applies to the PDF and Word file too."
                action={
                  d.nameColor || d.nameScale !== 100 || d.nameWeight || d.nameTracking ? (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, design: { ...p.design, nameColor: "", nameScale: 100, nameWeight: 0, nameTracking: 0 } }))}
                      className="inline-flex items-center gap-1 text-[11.5px] text-fg-muted hover:text-fg cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  ) : undefined
                }
              >
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-medium text-fg-secondary mb-1.5">Colour</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateDesign("nameColor", "")}
                        className={`h-8 rounded-full px-3 text-[11.5px] font-semibold cursor-pointer transition ${!d.nameColor ? "bg-fg text-canvas" : "ring-1 ring-line text-fg-secondary hover:ring-line-strong"}`}
                      >
                        Layout colour
                      </button>
                      {nameColorChoices.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          title={`${c.label} ${c.hex.toUpperCase()}`}
                          aria-label={`Company name in ${c.label}`}
                          onClick={() => updateDesign("nameColor", c.hex)}
                          className={`h-8 w-8 rounded-full cursor-pointer transition ${d.nameColor === c.hex ? "ring-2 ring-offset-2 ring-fg ring-offset-[var(--bg-surface-solid)]" : "ring-1 ring-black/10 dark:ring-white/20"}`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <ColorInput
                    label="Own colour"
                    value={d.nameColor || ensureContrastOnWhite(d.palette.ink)}
                    onChange={(v) => updateDesign("nameColor", v)}
                    note={
                      d.nameColor && contrastRatio(d.nameColor, "#ffffff") < 3 ? (
                        <span className="block text-[11px] text-due mt-0.5">Light on white paper. Fine on a dark band, hard to read elsewhere.</span>
                      ) : undefined
                    }
                  />
                  <Slider label="Size" value={d.nameScale} min={60} max={160} step={5} unit="%" onChange={(v) => updateDesign("nameScale", v)} />
                  <div>
                    <p className="text-xs font-medium text-fg-secondary mb-1.5">Weight</p>
                    <Segmented
                      size="sm"
                      value={String(d.nameWeight)}
                      onChange={(v) => updateDesign("nameWeight", Number(v))}
                      options={NAME_WEIGHT_OPTIONS}
                    />
                  </div>
                  <Slider
                    label="Letter spacing"
                    value={d.nameTracking}
                    min={-5}
                    max={40}
                    onChange={(v) => updateDesign("nameTracking", v)}
                    format={(v) => (v === 0 ? "Layout" : `${v > 0 ? "+" : ""}${(v / 100).toFixed(2)} em`)}
                  />
                </div>
              </Section>

              {/* Typeface */}
              <Section title="Typeface">
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-2 gap-2">
                  {FONT_PAIRS.map((f) => {
                    const active = d.font === f.id;
                    const stack = FONT_STACKS[f.id];
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => updateDesign("font", f.id)}
                        className={`text-left rounded-2xl px-3 py-2.5 transition cursor-pointer ${
                          active ? "bg-surface-solid ring-2 ring-fg" : "ring-1 ring-line hover:ring-line-strong"
                        }`}
                      >
                        <span className="block text-[22px] leading-none text-fg" style={{ fontFamily: stack.heading, fontWeight: stack.headingWeight, letterSpacing: stack.headingTracking }}>
                          Aa
                        </span>
                        <span className="block text-xs font-semibold text-fg mt-2">{f.name}</span>
                        <span className="block text-[11px] text-fg-muted truncate">
                          {f.heading}
                          {f.body !== f.heading ? ` + ${f.body}` : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Section>

              {/* Page options */}
              <Section title="Page">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs font-medium text-fg-secondary mb-1.5">Paper</p>
                    <Segmented size="sm" value={d.paper} onChange={(v) => updateDesign("paper", v)} options={[{ id: "A4", label: "A4" }, { id: "Letter", label: "US Letter" }]} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-fg-secondary mb-1.5">Logo size</p>
                    <Segmented size="sm" value={d.logoSize} onChange={(v) => updateDesign("logoSize", v)} options={[{ id: "s", label: "S" }, { id: "m", label: "M" }, { id: "l", label: "L" }]} />
                  </div>
                </div>
                <div className="rounded-2xl border border-line p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-fg">Watermark</p>
                      <p className="text-[11.5px] text-fg-muted">Faint logo behind the text. Prints cleanly.</p>
                    </div>
                    <Switch on={form.watermarkEnabled} onChange={(v) => update("watermarkEnabled", v)} label="Watermark" />
                  </div>
                  {form.watermarkEnabled && (
                    <Segmented
                      size="sm"
                      value={d.watermarkStyle}
                      onChange={(v) => updateDesign("watermarkStyle", v)}
                      options={[
                        { id: "centred", label: "Upright, in colour" },
                        { id: "diagonal", label: "Tilted, grey" },
                      ]}
                    />
                  )}
                  {form.watermarkEnabled && d.watermarkStyle === "centred" && (
                    <label className="flex items-center gap-2 text-xs text-fg-secondary">
                      <span className="w-16 shrink-0">Size {d.watermarkScale}%</span>
                      <input
                        type="range"
                        min={30}
                        max={80}
                        value={d.watermarkScale}
                        onChange={(e) => updateDesign("watermarkScale", Number(e.target.value))}
                        className="w-full accent-[var(--text-primary)] cursor-pointer"
                        aria-label="Watermark size"
                      />
                    </label>
                  )}
                  {form.watermarkEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        value={form.watermarkText}
                        onChange={(e) => update("watermarkText", e.target.value)}
                        placeholder={d.watermarkStyle === "centred" ? "Text (optional)" : "CONFIDENTIAL"}
                        className={inputCls}
                        aria-label="Watermark text"
                      />
                      <label className="flex items-center gap-2 text-xs text-fg-secondary">
                        <span className="w-16 shrink-0">Strength {Math.round((form.watermarkOpacity ?? 0.06) * 100)}%</span>
                        <input
                          type="range"
                          min={3}
                          max={30}
                          value={Math.round((form.watermarkOpacity ?? 0.06) * 100)}
                          onChange={(e) => update("watermarkOpacity", Number(e.target.value) / 100)}
                          className="w-full accent-[var(--text-primary)] cursor-pointer"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </Section>
            </div>
          )}

          {tab === "colour" && (
            <div className="space-y-7">
              <Section
                title={analysis ? "From your logo" : "Suggested"}
                hint={analysis ? (analysis.monochrome ? "Your logo is black and white, so these add one warm colour." : "Built from the colours we found in your logo.") : "Upload a logo to get palettes matched to it."}
              >
                <div className="space-y-2">
                  {suggestions.map((s) => {
                    const active = JSON.stringify(s.palette) === JSON.stringify(d.palette);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setPalette(s.palette, analysis ? "logo" : "manual")}
                        className={`w-full flex items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left transition cursor-pointer ${
                          active ? "bg-surface-solid ring-2 ring-fg" : "ring-1 ring-line hover:ring-line-strong"
                        }`}
                      >
                        <span>
                          <span className="block text-xs font-semibold text-fg">{s.name}</span>
                          <span className="block text-[11.5px] text-fg-muted">{s.hint}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          <Swatches palette={s.palette} />
                          {active && <Check className="h-4 w-4 text-fg" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Section>

              <Section title="Fine-tune" hint="Click a colour to pick, or type a hex code.">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <ColorInput
                    label="Main"
                    value={d.palette.primary}
                    onChange={(v) => setPalette({ ...d.palette, primary: v }, "manual")}
                    note={
                      <span className={`block text-[11px] mt-0.5 ${rawContrast >= 3 ? "text-pos" : "text-due"}`}>
                        {rawContrast >= 3 ? `Readable on paper · ${rawContrast.toFixed(1)}:1` : `Light on paper; text uses a deeper shade (${textContrast.toFixed(1)}:1)`}
                      </span>
                    }
                  />
                  <ColorInput label="Second" value={d.palette.secondary} onChange={(v) => setPalette({ ...d.palette, secondary: v }, "manual")} />
                  <ColorInput label="Headings" value={d.palette.ink} onChange={(v) => setPalette({ ...d.palette, ink: v }, "manual")} />
                  <ColorInput label="Wash" value={d.palette.tint} onChange={(v) => setPalette({ ...d.palette, tint: v }, "manual")} />
                </div>
              </Section>

              <Section title="Classic palettes">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {CURATED.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => setPalette(c.palette, "manual")}
                      className="rounded-2xl ring-1 ring-line hover:ring-line-strong px-3 py-2.5 text-left transition cursor-pointer"
                    >
                      <Swatches palette={c.palette} size={16} />
                      <span className="block text-xs font-medium text-fg mt-1.5">{c.name}</span>
                    </button>
                  ))}
                </div>
                {analysis && d.paletteSource !== "logo" && (
                  <button type="button" onClick={() => setPalette(analysis.suggestions[0]!.palette, "logo")} className="btn btn-secondary btn-sm">
                    <RotateCcw className="h-3.5 w-3.5" />
                    Back to logo colours
                  </button>
                )}
              </Section>
            </div>
          )}

          {tab === "details" && (
            <div className="space-y-7">
              {!isUs && (
                <div className={`rounded-2xl p-4 ${s12Done === s12.length ? "bg-pos-soft" : "bg-due-soft"}`}>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[13px] font-semibold text-fg">Companies Act, Section 12(3)(c)</p>
                    <span className={`text-xs font-semibold ${s12Done === s12.length ? "text-pos" : "text-due"}`}>
                      {s12Done} of {s12.length}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-fg-secondary mt-0.5">
                    The law requires these on every letterhead. Missing items can attract a penalty of ₹1,000 a day, up to ₹1 lakh.
                  </p>
                  <ul className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1">
                    {s12.map((i) => (
                      <li key={i.label} className={`flex items-center gap-1.5 text-xs ${i.done ? "text-fg-secondary" : "text-late font-medium"}`}>
                        {i.done ? <CircleCheck className="h-3.5 w-3.5 text-pos" /> : <TriangleAlert className="h-3.5 w-3.5" />}
                        {i.label}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <Section title="Company">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {!isUs && (
                    <div className="sm:col-span-2">
                      <Segmented
                        size="sm"
                        value={d.entityType}
                        onChange={(v) => updateDesign("entityType", v)}
                        options={[{ id: "company", label: "Company" }, { id: "llp", label: "LLP" }]}
                      />
                    </div>
                  )}
                  <Field span2 label="Legal name" value={form.companyName} onChange={(v) => update("companyName", v)} />
                  <Field span2 label="Tagline" value={form.tagline} onChange={(v) => update("tagline", v)} placeholder="What you do, in a few words" />
                  {!isUs && <Field span2 label="Formerly known as (optional)" value={d.formerName} onChange={(v) => updateDesign("formerName", v)} placeholder="Needed for 2 years after a name change" />}
                </div>
              </Section>

              <Section title="Registration numbers" hint="Each number is checked as you type. Hide any you don't want printed.">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {isUs ? (
                    <>
                      <Field mono label="Delaware file number" value={form.cin} onChange={(v) => update("cin", v)} trailing={<ShowToggle on={d.showIds.cin} onClick={() => updateDesign("showIds", { ...d.showIds, cin: !d.showIds.cin })} />} />
                      <Field mono label="EIN" value={form.gstin} onChange={(v) => update("gstin", v)} trailing={<ShowToggle on={d.showIds.gstin} onClick={() => updateDesign("showIds", { ...d.showIds, gstin: !d.showIds.gstin })} />} />
                    </>
                  ) : (
                    <>
                      {d.entityType === "llp" ? (
                        <Field mono span2 label="LLPIN" value={d.llpin} onChange={(v) => updateDesign("llpin", v.toUpperCase())} check={checks.llpin} placeholder="AAB-1234" />
                      ) : (
                        <Field mono span2 label="CIN" value={form.cin} onChange={(v) => update("cin", v.toUpperCase())} check={checks.cin} placeholder="U62013KA2026PTC198421" />
                      )}
                      <Field
                        mono
                        span2
                        label="GSTIN"
                        value={form.gstin}
                        onChange={(v) => update("gstin", v.toUpperCase())}
                        check={checks.gstin}
                        placeholder="29AABCM1234F1Z5"
                        trailing={<ShowToggle on={d.showIds.gstin} onClick={() => updateDesign("showIds", { ...d.showIds, gstin: !d.showIds.gstin })} />}
                      />
                      <Field
                        mono
                        label="PAN"
                        value={d.pan}
                        onChange={(v) => updateDesign("pan", v.toUpperCase())}
                        check={checks.pan}
                        trailing={
                          derivedPan && !d.pan ? (
                            <button type="button" onClick={(e) => { e.preventDefault(); updateDesign("pan", derivedPan); }} className="text-[11px] font-semibold text-fg hover:underline cursor-pointer">
                              Fill from GSTIN
                            </button>
                          ) : (
                            <ShowToggle on={d.showIds.pan} onClick={() => updateDesign("showIds", { ...d.showIds, pan: !d.showIds.pan })} />
                          )
                        }
                      />
                      <Field mono label="TAN" value={d.tan} onChange={(v) => updateDesign("tan", v.toUpperCase())} check={checks.tan} trailing={<ShowToggle on={d.showIds.tan} onClick={() => updateDesign("showIds", { ...d.showIds, tan: !d.showIds.tan })} />} />
                      <Field mono label="Udyam (MSME)" value={d.udyam} onChange={(v) => updateDesign("udyam", v.toUpperCase())} check={checks.udyam} placeholder="UDYAM-KA-03-0012345" trailing={<ShowToggle on={d.showIds.udyam} onClick={() => updateDesign("showIds", { ...d.showIds, udyam: !d.showIds.udyam })} />} />
                      <Field mono label="IEC" value={d.iec} onChange={(v) => updateDesign("iec", v.toUpperCase())} check={checks.iec} trailing={<ShowToggle on={d.showIds.iec} onClick={() => updateDesign("showIds", { ...d.showIds, iec: !d.showIds.iec })} />} />
                    </>
                  )}
                </div>
              </Section>

              <Section title="Offices and contact">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field span2 label="Registered office" value={form.registeredAddress} onChange={(v) => update("registeredAddress", v)} />
                  <Field span2 label="Corporate office (optional)" value={d.corporateAddress} onChange={(v) => updateDesign("corporateAddress", v)} />
                  <Field label="Phone" value={form.phone} onChange={(v) => update("phone", v)} type="tel" />
                  <Field label="Email" value={form.email} onChange={(v) => update("email", v)} type="email" />
                  <Field span2 label="Website" value={form.website} onChange={(v) => update("website", v)} />
                  <Field span2 label="Footer note" value={form.footerNote} onChange={(v) => update("footerNote", v)} />
                </div>
              </Section>
            </div>
          )}

          {tab === "signoff" && (
            <div className="space-y-7">
              <Section
                title="Signatories"
                hint="Add everyone who signs: directors, the CS, HR. Each document can pick who signs it."
                action={<Switch on={d.showSignatory} onChange={(v) => updateDesign("showSignatory", v)} label="Show signature block" />}
              >
                <div className="space-y-2.5">
                  {signatories.map((sg) => {
                    const isDefault = sg.id === defaultSignerId;
                    return (
                      <div key={sg.id} className={`rounded-2xl p-3 transition ${isDefault ? "bg-surface-solid ring-2 ring-fg" : "ring-1 ring-line"}`}>
                        <div className="flex items-start gap-3">
                          <label
                            className="relative h-16 w-28 rounded-xl bg-white ring-1 ring-black/[0.06] flex items-center justify-center overflow-hidden shrink-0 cursor-pointer group"
                            title={sg.signatureDataUrl ? "Replace signature" : "Upload a scanned signature"}
                          >
                            {sg.signatureDataUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={sg.signatureDataUrl} alt={`Signature of ${sg.name}`} className="max-h-14 max-w-[100px] object-contain" />
                            ) : (
                              <span className="flex flex-col items-center gap-1 text-fg-faint">
                                <Upload className="h-4 w-4" />
                                <span className="text-[10.5px] font-medium">Signature</span>
                              </span>
                            )}
                            <input type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif" onChange={(e) => onSignatureFor(sg.id, e)} className="hidden" />
                          </label>
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <input
                              value={sg.name}
                              onChange={(e) => patchSignatory(sg.id, { name: e.target.value })}
                              placeholder="Full name"
                              className={`${inputCls} py-1.5`}
                              aria-label="Signatory name"
                            />
                            <input
                              value={sg.title}
                              onChange={(e) => patchSignatory(sg.id, { title: e.target.value })}
                              placeholder="Role, e.g. Director (DIN 01234567)"
                              className={`${inputCls} py-1.5`}
                              aria-label="Signatory role"
                            />
                          </div>
                        </div>
                        {sigEdit?.id === sg.id && sg.signatureDataUrl && (
                          <div className="mt-2.5 rounded-xl bg-surface-solid/70 ring-1 ring-line p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <Segmented
                                size="sm"
                                value={sigEdit.asIs ? "asis" : "clean"}
                                onChange={(v) => runSignature(sg.id, sigEdit.file, sigEdit.sensitivity, v === "asis", false)}
                                options={[
                                  { id: "clean", label: sigEdit.mode === "transparent" ? "Transparent PNG" : "Remove paper" },
                                  { id: "asis", label: "Use as uploaded" },
                                ]}
                              />
                              <button type="button" onClick={() => setSigEdit(null)} className="text-[11.5px] font-semibold text-fg-muted hover:text-fg px-2 py-1 cursor-pointer">
                                Done
                              </button>
                            </div>
                            {!sigEdit.asIs && sigEdit.mode !== "transparent" && (
                              <label className="flex items-center gap-2 text-xs text-fg-secondary">
                                <span className="shrink-0 w-24">Ink pickup {sigEdit.sensitivity}%</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={sigEdit.sensitivity}
                                  onChange={(e) => setSigEdit({ ...sigEdit, sensitivity: Number(e.target.value) })}
                                  onPointerUp={(e) => runSignature(sg.id, sigEdit.file, Number((e.target as HTMLInputElement).value), false, false)}
                                  onKeyUp={(e) => runSignature(sg.id, sigEdit.file, Number((e.target as HTMLInputElement).value), false, false)}
                                  className="w-full accent-[var(--text-primary)] cursor-pointer"
                                  aria-label="Ink pickup"
                                />
                              </label>
                            )}
                            <p className="text-[11px] text-fg-muted">
                              {sigEdit.asIs
                                ? "Using the picture as uploaded. On the page, white paper blends into the letterhead."
                                : "Higher picks up lighter strokes. Lower if paper shadows show up."}
                            </p>
                          </div>
                        )}
                        {sg.signatureDataUrl && (
                          <div className="mt-2.5">
                            <Slider
                              label="Signature size"
                              value={sg.scale ?? 100}
                              min={50}
                              max={200}
                              step={5}
                              unit="%"
                              onChange={(v) => patchSignatory(sg.id, { scale: v })}
                            />
                          </div>
                        )}
                        {signatories.length > 1 && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-subtle px-2.5 py-1.5">
                            <label className="flex items-center gap-2 text-xs text-fg-secondary">
                              <Switch
                                on={signerIds.includes(sg.id) || (!signerIds.length && isDefault)}
                                onChange={() => toggleSigner(sg.id)}
                                label={`${sg.name || "This person"} signs letters`}
                              />
                              {signerIds.includes(sg.id) ? `Signs letters, block ${signerIds.indexOf(sg.id) + 1}` : !signerIds.length && isDefault ? "Signs letters" : "Add a signature block"}
                            </label>
                            {signerIds.length > 1 && signerIds.includes(sg.id) && (
                              <span className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => moveSigner(sg.id, -1)}
                                  disabled={signerIds.indexOf(sg.id) === 0}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-full ring-1 ring-line text-fg-secondary hover:text-fg disabled:opacity-40 cursor-pointer"
                                  aria-label={`Move ${sg.name || "signatory"} earlier`}
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveSigner(sg.id, 1)}
                                  disabled={signerIds.indexOf(sg.id) === signerIds.length - 1}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-full ring-1 ring-line text-fg-secondary hover:text-fg disabled:opacity-40 cursor-pointer"
                                  aria-label={`Move ${sg.name || "signatory"} later`}
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            )}
                          </div>
                        )}
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSignatories(signatories, sg.id)}
                            className={`inline-flex items-center gap-1 text-[11.5px] font-semibold cursor-pointer ${isDefault ? "text-pos" : "text-fg-muted hover:text-fg"}`}
                          >
                            {isDefault ? <CircleCheck className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                            {isDefault ? "Signs by default" : "Make default"}
                          </button>
                          <div className="flex items-center gap-1">
                            {sg.signatureDataUrl && (
                              <button type="button" onClick={() => patchSignatory(sg.id, { signatureDataUrl: null })} className="text-[11.5px] text-fg-muted hover:text-fg px-2 py-1 cursor-pointer">
                                Clear signature
                              </button>
                            )}
                            {signatories.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setSignatories(signatories.filter((x) => x.id !== sg.id), isDefault ? signatories.find((x) => x.id !== sg.id)?.id : defaultSignerId)}
                                className="p-1.5 rounded-full text-fg-muted hover:text-late hover:bg-late-soft cursor-pointer"
                                aria-label={`Remove ${sg.name || "signatory"}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => addSignatory()} disabled={signatories.length >= MAX_SIGNATORIES} className="btn btn-secondary btn-sm">
                    <UserPlus className="h-3.5 w-3.5" />
                    Add signatory
                  </button>
                  {teamToAdd.length > 0 && signatories.length < MAX_SIGNATORIES && (
                    <select
                      value=""
                      onChange={(e) => {
                        const emp = employees.find((x) => x.id === e.target.value);
                        if (emp) addSignatory(emp.fullName, emp.designation);
                      }}
                      className="h-[2.125rem] rounded-full border border-line bg-surface-solid/70 px-3 text-[13px] text-fg cursor-pointer"
                      aria-label="Add from your team"
                    >
                      <option value="">Add from team…</option>
                      {teamToAdd.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.fullName} · {emp.designation}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <p className="text-[11.5px] text-fg-muted">
                  Scan or photograph a signature on white paper. We remove the background, darken the ink and trim it.
                </p>
              </Section>

              <Section
                title="Signature blocks"
                hint={`Turn on "Signs letters" for up to ${MAX_SIGN_BLOCKS} people to print a block for each, in the order shown.`}
              >
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-medium text-fg-secondary mb-1.5">Line up the blocks</p>
                    <Segmented size="sm" value={d.signAlign} onChange={(v) => updateDesign("signAlign", v)} options={SIGN_ALIGN_OPTIONS} />
                  </div>
                  <div className="flex flex-wrap gap-x-6 gap-y-2">
                    <label className="flex items-center gap-2 text-xs text-fg-secondary">
                      <Switch on={d.signShowDate} onChange={(v) => updateDesign("signShowDate", v)} label="Date line" />
                      Date line
                    </label>
                    <label className="flex items-center gap-2 text-xs text-fg-secondary">
                      <Switch on={d.signShowPlace} onChange={(v) => updateDesign("signShowPlace", v)} label="Place line" />
                      Place line
                    </label>
                  </div>
                  {d.signShowPlace && (
                    <Field label="Place" value={d.signPlace} onChange={(v) => updateDesign("signPlace", v)} placeholder={placeFromAddress(form.registeredAddress) || "City"} />
                  )}
                </div>
              </Section>

              <Section
                title="Company seal"
                hint="Made from your logo, name and city. Print it on documents or download it."
                action={<Switch on={d.showSeal} onChange={(v) => updateDesign("showSeal", v)} label="Show company seal" />}
              >
                <div className="grid grid-cols-3 gap-2">
                  {SEAL_OPTIONS.map((o) => {
                    const active = d.sealStyle === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, design: { ...p.design, sealStyle: o.id, showSeal: true } }))}
                        className={`rounded-2xl p-2.5 flex flex-col items-center gap-1.5 transition cursor-pointer ${active ? "bg-surface-solid ring-2 ring-fg" : "ring-1 ring-line hover:ring-line-strong"}`}
                      >
                        <span className="h-[76px] flex items-center justify-center rounded-xl bg-white w-full">
                          <CompanySeal {...sealProps} style={o.id} size={o.id === "stamp" ? 56 : o.id === "oval" ? 52 : 68} />
                        </span>
                        <span className="text-xs font-semibold text-fg">{o.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-fg-secondary">Ink</span>
                    {SEAL_INK_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        title={o.label}
                        aria-label={`${o.label} ink`}
                        onClick={() => updateDesign("sealInk", o.id)}
                        className={`h-6 w-6 rounded-full cursor-pointer transition ${d.sealInk === o.id ? "ring-2 ring-offset-2 ring-fg ring-offset-[var(--bg-surface-solid)]" : "ring-1 ring-black/10"}`}
                        style={{ backgroundColor: o.id === "brand" ? sealColor({ ...d, sealInk: "brand" }) : SEAL_INK_COLORS[o.id] }}
                      />
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-fg-secondary">
                    Logo in centre
                    <Switch on={d.sealLogo} onChange={(v) => updateDesign("sealLogo", v)} label="Logo in centre" />
                  </label>
                </div>
                <div className="rounded-2xl ring-1 ring-line p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-fg">Edit the seal</p>
                    <button type="button" onClick={resetSealWording} className="inline-flex items-center gap-1 text-[11.5px] text-fg-muted hover:text-fg cursor-pointer">
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  </div>
                  <label className={`block ${form.logoDataUrl && d.sealLogo ? "" : "opacity-50"}`}>
                    <span className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-fg-secondary">Logo size</span>
                      <span className="text-[11.5px] tabular-nums text-fg-muted">{d.sealLogoScale}%</span>
                    </span>
                    <input
                      type="range"
                      min={60}
                      max={140}
                      step={5}
                      value={d.sealLogoScale}
                      disabled={!form.logoDataUrl || !d.sealLogo}
                      onChange={(e) => updateDesign("sealLogoScale", Number(e.target.value))}
                      className="w-full accent-[var(--fg)] cursor-pointer"
                      aria-label="Logo size inside the seal"
                    />
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Name on seal" value={d.sealName} onChange={(v) => updateDesign("sealName", v)} placeholder={form.companyName} span2 />
                    {d.sealStyle === "stamp" ? (
                      <>
                        <Field label="Word above the name" value={d.sealStampTop} onChange={(v) => updateDesign("sealStampTop", v)} placeholder="For" />
                        <label className="block">
                          <span className="block text-xs font-medium text-fg-secondary mb-1">Role under the line</span>
                          <input
                            list="seal-roles"
                            value={d.sealRole}
                            onChange={(e) => updateDesign("sealRole", e.target.value)}
                            className={inputCls}
                            placeholder="Authorised Signatory"
                          />
                          <datalist id="seal-roles">
                            {SEAL_ROLES.map((r) => (
                              <option key={r} value={r} />
                            ))}
                          </datalist>
                        </label>
                      </>
                    ) : (
                      <>
                        <Field label="City" value={d.sealCity} onChange={(v) => updateDesign("sealCity", v)} placeholder={sealProps.city} />
                        {d.sealStyle !== "emboss" && (
                          <Field
                            label={isUs ? "Number line" : d.entityType === "llp" ? "LLPIN line" : "CIN line"}
                            value={d.sealRegLine}
                            onChange={(v) => updateDesign("sealRegLine", v)}
                            placeholder={(d.entityType === "llp" ? d.llpin : form.cin) || "Optional"}
                            trailing={<ShowToggle on={d.sealShowReg} onClick={() => updateDesign("sealShowReg", !d.sealShowReg)} />}
                          />
                        )}
                        {(!form.logoDataUrl || !d.sealLogo) && (
                          <Field label="Words in the centre" value={d.sealCentre} onChange={(v) => updateDesign("sealCentre", v)} placeholder="COMMON SEAL" />
                        )}
                      </>
                    )}
                  </div>
                </div>
                {d.showSeal && <PlacementControls title="Move the seal" value={d.sealPlace} onChange={(v) => updateDesign("sealPlace", v)} />}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void handleSealDownload("png")} className="btn btn-secondary btn-sm">
                    <Download className="h-3.5 w-3.5" />
                    Seal PNG
                  </button>
                  <button type="button" onClick={() => void handleSealDownload("svg")} className="btn btn-secondary btn-sm">
                    <Download className="h-3.5 w-3.5" />
                    Seal SVG
                  </button>
                </div>
              </Section>

              <Link href={`/studio?company=${encodeURIComponent(form.id)}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg hover:underline">
                Open document studio
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
          {tab === "stamps" && (
            <div className="space-y-7">
              <Section
                title="Office stamps"
                hint="The rubber stamps an office keeps on the desk. Pick one to print it on letters, the PDF and the Word file, or download it."
                action={
                  d.markId ? (
                    <button type="button" onClick={() => pickMark(null)} className="btn btn-secondary btn-sm">
                      Remove
                    </button>
                  ) : undefined
                }
              >
                <div className="space-y-5">
                  {MARK_GROUPS.map((group) => (
                    <div key={group} className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-muted">{group}</p>
                      <div className="grid grid-cols-2 gap-2">
                        {MARK_PRESETS.filter((m) => m.group === group).map((m) => {
                          const active = d.markId === m.id;
                          const color = m.ink === "brand" ? sealProps.color : MARK_INK_COLORS[m.ink];
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => pickMark(active ? null : m.id)}
                              title={m.hint}
                              className={`rounded-2xl p-2.5 text-left flex flex-col gap-2 transition cursor-pointer ${active ? "bg-surface-solid ring-2 ring-fg" : "ring-1 ring-line hover:ring-line-strong"}`}
                            >
                              <span className="h-[58px] flex items-center justify-center rounded-xl bg-white w-full overflow-hidden px-2">
                                <OfficeStamp
                                  label={m.label}
                                  sub={m.sub}
                                  shape={m.shape}
                                  color={color}
                                  companyName={form.companyName}
                                  date={m.shape === "dated" ? markDateText : ""}
                                  height={m.shape === "word" ? (m.sub ? 34 : 28) : 46}
                                  className="max-w-full"
                                />
                              </span>
                              <span className="text-[11.5px] leading-snug text-fg-muted">{m.hint}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, design: { ...p.design, markId: "custom", markLabel: p.design.markLabel || "ATTESTED", markSub: "", markInk: "blue" } }))}
                    className={`w-full rounded-2xl p-3 text-left flex items-center gap-2 transition cursor-pointer ${d.markId === "custom" ? "bg-surface-solid ring-2 ring-fg" : "ring-1 ring-line hover:ring-line-strong"}`}
                  >
                    <Plus className="h-4 w-4 text-fg-muted" />
                    <span className="text-[13px] font-semibold text-fg">Make your own stamp</span>
                  </button>
                </div>
              </Section>

              {mark && (
                <Section title="Edit this stamp" hint="Change the words or ink. It shows on the preview straight away.">
                  <div className="rounded-2xl bg-white p-4 flex items-center justify-center">
                    <OfficeStamp
                      label={mark.label}
                      sub={mark.sub}
                      shape={mark.shape}
                      color={mark.color}
                      companyName={form.companyName}
                      date={markDateText}
                      role={d.sealRole === "Authorised Signatory" ? undefined : d.sealRole}
                      height={mark.shape === "word" ? 64 : 110}
                      className="max-w-full"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field
                      label="Main words"
                      value={d.markLabel || MARK_PRESETS.find((m) => m.id === d.markId)?.label || ""}
                      onChange={(v) => updateDesign("markLabel", v.slice(0, 28))}
                    />
                    <Field
                      label="Second line"
                      value={d.markSub || MARK_PRESETS.find((m) => m.id === d.markId)?.sub || ""}
                      onChange={(v) => updateDesign("markSub", v.slice(0, 28))}
                      placeholder="Optional"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-fg-secondary">Ink</span>
                      {MARK_INK_OPTIONS.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          title={o.label}
                          aria-label={`${o.label} stamp ink`}
                          onClick={() => updateDesign("markInk", o.id)}
                          className={`h-6 w-6 rounded-full cursor-pointer transition ${d.markInk === o.id ? "ring-2 ring-offset-2 ring-fg ring-offset-[var(--bg-surface-solid)]" : "ring-1 ring-black/10"}`}
                          style={{ backgroundColor: o.id === "brand" ? sealProps.color : MARK_INK_COLORS[o.id] }}
                        />
                      ))}
                    </div>
                    {mark.shape === "dated" && (
                      <label className="flex items-center gap-2 text-xs text-fg-secondary">
                        Fill in today&apos;s date
                        <Switch on={d.markDate} onChange={(v) => updateDesign("markDate", v)} label="Fill in today's date" />
                      </label>
                    )}
                  </div>
                  <PlacementControls title="Move the stamp" value={d.markPlace} onChange={(v) => updateDesign("markPlace", v)} />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => void handleMarkDownload("png")} className="btn btn-secondary btn-sm">
                      <Download className="h-3.5 w-3.5" />
                      Stamp PNG
                    </button>
                    <button type="button" onClick={() => void handleMarkDownload("svg")} className="btn btn-secondary btn-sm">
                      <Download className="h-3.5 w-3.5" />
                      Stamp SVG
                    </button>
                  </div>
                </Section>
              )}
            </div>
          )}
        </section>

        {/* ---------------- Preview ---------------- */}
        <section className="xl:sticky xl:top-24 space-y-3 order-1 xl:order-2 min-w-0">
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <Segmented size="sm" value={sample} onChange={setSample} options={SAMPLES} />
            <div className="flex items-center gap-2">
              {!isUs && (
                <button
                  type="button"
                  onClick={() => setTab("details")}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold cursor-pointer ${
                    s12Done === s12.length ? "bg-pos-soft text-pos" : "bg-due-soft text-due"
                  }`}
                >
                  {s12Done === s12.length ? <ShieldCheck className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
                  {s12Done === s12.length ? "Companies Act ready" : `${s12.length - s12Done} required item${s12.length - s12Done === 1 ? "" : "s"} missing`}
                </button>
              )}
              {d.showSignatory && signatories.length > 1 && signerIds.length < 2 && (
                <select
                  value={previewSigner ?? defaultSignerId}
                  onChange={(e) => setPreviewSigner(e.target.value)}
                  className="h-7 rounded-full border border-line bg-surface-solid/70 px-2.5 text-[11.5px] font-semibold text-fg cursor-pointer"
                  aria-label="Signed by"
                >
                  {signatories.map((sg) => (
                    <option key={sg.id} value={sg.id}>
                      Signed by {sg.name || "unnamed"}
                    </option>
                  ))}
                </select>
              )}
              {dirty && <span className="text-[11.5px] text-fg-muted">Unsaved</span>}
            </div>
          </div>
          <div className="rounded-[28px] bg-[#dedbd3] dark:bg-[#2a2b2e] p-4 sm:p-8">
            <ScaledPage paper={d.paper} printTarget>
              <LetterheadSheet
                letterhead={form}
                documentTitle={sampleDoc.title}
                documentSubtitle={sampleDoc.subtitle}
                bodyText={sampleDoc.body}
                blank={sample === "blank"}
                signatoryId={previewSigner}
              />
            </ScaledPage>
            <div ref={sealRef} aria-hidden="true" className="fixed -left-[9999px] top-0">
              <CompanySeal {...sealProps} style={d.sealStyle} size={240} />
            </div>
            <div ref={markRef} aria-hidden="true" className="fixed -left-[9999px] top-0">
              {mark && (
                <OfficeStamp
                  label={mark.label}
                  sub={mark.sub}
                  shape={mark.shape}
                  color={mark.color}
                  companyName={form.companyName}
                  date={markDateText}
                  role={d.sealRole === "Authorised Signatory" ? undefined : d.sealRole}
                  height={200}
                />
              )}
            </div>
          </div>
          <p className="no-print text-[11.5px] text-fg-muted text-center">
            True {d.paper === "Letter" ? "US Letter" : "A4"} proportions. Download as PDF or as a Word template from the top of the page.
          </p>
        </section>
      </div>
    </div>
  );
}
