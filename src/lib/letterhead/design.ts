import { ensureContrastOnWhite, isHex, normalizeHex } from "./color";
import { analyzeColorCounts, hexesFromSvgDataUrl, paletteFromAccent, type LetterheadPalette } from "./palette";

export const TEMPLATE_IDS = [
  "executive",
  "minimal",
  "classic",
  "modern",
  "sidebar",
  "monogram",
  "ribbon",
  "wave",
  "statutory",
  "split",
  "letterpress",
  "geometric",
  "footerled",
  "corner",
  "emblem",
] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];

export type TemplateCategory = "Corporate" | "Startup" | "Legal & CS" | "Creative";

export interface TemplateMeta {
  id: TemplateId;
  name: string;
  desc: string;
  category: TemplateCategory;
  font: FontPairId;
}

export const TEMPLATES: TemplateMeta[] = [
  { id: "executive", name: "Signature", desc: "Serif name, details on the right, one fine rule", category: "Corporate", font: "editorial" },
  { id: "minimal", name: "Swiss", desc: "Hairline grid, lots of white space", category: "Startup", font: "modern" },
  { id: "classic", name: "Centred", desc: "Centred logo and name for board and CS papers", category: "Legal & CS", font: "classic" },
  { id: "modern", name: "Dark band", desc: "Dark header band for tech brands", category: "Startup", font: "tech" },
  { id: "sidebar", name: "Margin rail", desc: "Colour rail with details in the margin", category: "Creative", font: "geometric" },
  { id: "monogram", name: "Monogram", desc: "Large mark top right, quiet small caps", category: "Corporate", font: "luxe" },
  { id: "ribbon", name: "Ribbon", desc: "Angled brand ribbons in two corners", category: "Creative", font: "geometric" },
  { id: "wave", name: "Tide", desc: "Soft wave header in your two colours", category: "Startup", font: "modern" },
  { id: "statutory", name: "Statutory", desc: "All registration numbers in a ruled strip", category: "Legal & CS", font: "corporate" },
  { id: "split", name: "Split", desc: "Colour panel with logo, details on white", category: "Corporate", font: "corporate" },
  { id: "letterpress", name: "Letterpress", desc: "Double-ruled frame, engraved feel", category: "Legal & CS", font: "luxe" },
  { id: "geometric", name: "Bauhaus", desc: "Circle and square shapes from your logo", category: "Creative", font: "tech" },
  { id: "footerled", name: "Clean top", desc: "Logo only on top, all details in the footer", category: "Startup", font: "modern" },
  { id: "corner", name: "Corner", desc: "Brand corner block and a coloured footer bar", category: "Corporate", font: "geometric" },
  { id: "emblem", name: "Emblem", desc: "Large logo, bold capital name on a brand rule, icon footer", category: "Corporate", font: "geometric" },
];

/** How the watermark sits behind the text: tilted and grey, or upright in the brand colours (like a printed letterhead). */
export const WATERMARK_STYLES = ["diagonal", "centred"] as const;
export type WatermarkStyle = (typeof WATERMARK_STYLES)[number];

export const FONT_PAIR_IDS = ["modern", "editorial", "corporate", "classic", "geometric", "luxe", "tech"] as const;
export type FontPairId = (typeof FONT_PAIR_IDS)[number];

export const FONT_PAIRS: Array<{ id: FontPairId; name: string; heading: string; body: string }> = [
  { id: "modern", name: "Modern", heading: "Inter", body: "Inter" },
  { id: "editorial", name: "Editorial", heading: "Fraunces", body: "Inter" },
  { id: "corporate", name: "Corporate", heading: "IBM Plex Sans", body: "IBM Plex Sans" },
  { id: "classic", name: "Classic", heading: "Source Serif", body: "Source Serif" },
  { id: "geometric", name: "Geometric", heading: "Manrope", body: "Manrope" },
  { id: "luxe", name: "Luxe", heading: "Playfair Display", body: "Source Serif" },
  { id: "tech", name: "Technical", heading: "Space Grotesk", body: "Inter" },
];

export type IdKey = "cin" | "gstin" | "pan" | "tan" | "llpin" | "udyam" | "iec";

export interface Signatory {
  id: string;
  name: string;
  title: string;
  signatureDataUrl: string | null;
}

export const SEAL_STYLES = ["round", "classic", "oval", "stamp", "emboss"] as const;
export type SealStyle = (typeof SEAL_STYLES)[number];
export const SEAL_INKS = ["brand", "blue", "red", "black"] as const;
export type SealInk = (typeof SEAL_INKS)[number];

export const MAX_SIGNATORIES = 10;

/** Role printed on the signatory stamp. Quick picks; the person can also type their own. */
export const SEAL_ROLES = [
  "Authorised Signatory",
  "Director",
  "Managing Director",
  "Whole-time Director",
  "Company Secretary",
  "Chief Financial Officer",
  "Designated Partner",
  "Partner",
  "Proprietor",
] as const;

/* ------------------------------------------------------------------ */
/* Office stamps: the rubber stamps an Indian office keeps on the desk  */
/* ------------------------------------------------------------------ */

export type MarkShape = "word" | "dated" | "certify";
export type MarkInk = "red" | "blue" | "green" | "black" | "brand";
export type MarkGroup = "Confidentiality" | "Copies" | "Accounts" | "Approvals" | "Legal" | "GST invoices";

export interface MarkPreset {
  id: string;
  label: string;
  /** Second line under the main word, if any. */
  sub?: string;
  shape: MarkShape;
  ink: MarkInk;
  group: MarkGroup;
  /** One line on when to use it, shown in the picker. */
  hint: string;
}

export const MARK_PRESETS: MarkPreset[] = [
  { id: "confidential", label: "CONFIDENTIAL", shape: "word", ink: "red", group: "Confidentiality", hint: "Board papers, salary letters, term sheets" },
  { id: "private", label: "STRICTLY PRIVATE", sub: "& CONFIDENTIAL", shape: "word", ink: "red", group: "Confidentiality", hint: "Letters for the addressee's eyes only" },
  { id: "internal", label: "FOR INTERNAL USE", sub: "ONLY", shape: "word", ink: "blue", group: "Confidentiality", hint: "Policies and notes that stay inside the company" },
  { id: "draft", label: "DRAFT", shape: "word", ink: "red", group: "Copies", hint: "Agreements and minutes still being reviewed" },
  { id: "copy", label: "COPY", shape: "word", ink: "blue", group: "Copies", hint: "Office copy of a letter that went out" },
  { id: "original", label: "ORIGINAL", shape: "word", ink: "blue", group: "Copies", hint: "The signed original of a document" },
  { id: "duplicate", label: "DUPLICATE", shape: "word", ink: "blue", group: "Copies", hint: "A re-issued certificate or receipt" },
  { id: "certified", label: "CERTIFIED TRUE COPY", shape: "certify", ink: "blue", group: "Copies", hint: "Board resolutions for banks, ROC and auditors" },
  { id: "paid", label: "PAID", shape: "dated", ink: "green", group: "Accounts", hint: "Vendor bills and invoices that are settled" },
  { id: "received", label: "RECEIVED", shape: "dated", ink: "blue", group: "Accounts", hint: "Inward letters and notices, with the date" },
  { id: "entered", label: "ENTERED", sub: "IN BOOKS", shape: "dated", ink: "blue", group: "Accounts", hint: "Vouchers posted in the books of account" },
  { id: "approved", label: "APPROVED", shape: "dated", ink: "green", group: "Approvals", hint: "Purchase orders, leave and expense claims" },
  { id: "verified", label: "VERIFIED", shape: "dated", ink: "blue", group: "Approvals", hint: "KYC copies and documents checked against originals" },
  { id: "rejected", label: "REJECTED", shape: "dated", ink: "red", group: "Approvals", hint: "Claims or bills sent back" },
  { id: "cancelled", label: "CANCELLED", shape: "word", ink: "red", group: "Approvals", hint: "Invoices, cheques or orders that no longer apply" },
  { id: "without-prejudice", label: "WITHOUT PREJUDICE", shape: "word", ink: "black", group: "Legal", hint: "Settlement offers that can't be used as an admission" },
  { id: "under-protest", label: "PAID UNDER PROTEST", shape: "dated", ink: "red", group: "Legal", hint: "Tax or dues paid while disputing them" },
  { id: "urgent", label: "URGENT", shape: "word", ink: "red", group: "Legal", hint: "Notices that need a reply quickly" },
  { id: "gst-original", label: "ORIGINAL", sub: "FOR RECIPIENT", shape: "word", ink: "black", group: "GST invoices", hint: "First copy of a tax invoice (CGST Rule 48)" },
  { id: "gst-duplicate", label: "DUPLICATE", sub: "FOR TRANSPORTER", shape: "word", ink: "black", group: "GST invoices", hint: "Second copy that travels with the goods" },
  { id: "gst-triplicate", label: "TRIPLICATE", sub: "FOR SUPPLIER", shape: "word", ink: "black", group: "GST invoices", hint: "Third copy kept by the seller" },
];

export const MARK_INK_COLORS: Record<Exclude<MarkInk, "brand">, string> = {
  red: "#b3202e",
  blue: "#27408b",
  green: "#1f7a4a",
  black: "#1d1f22",
};

export interface LetterheadDesign {
  version: 1;
  palette: LetterheadPalette;
  paletteSource: "logo" | "manual";
  font: FontPairId;
  paper: "A4" | "Letter";
  logoSize: "s" | "m" | "l";
  entityType: "company" | "llp";
  pan: string;
  tan: string;
  llpin: string;
  udyam: string;
  iec: string;
  formerName: string;
  corporateAddress: string;
  showIds: Record<IdKey, boolean>;
  /** Signature of the default signatory (kept for older readers). */
  signatureDataUrl: string | null;
  signatories: Signatory[];
  defaultSignatoryId: string | null;
  showSeal: boolean;
  sealStyle: SealStyle;
  sealInk: SealInk;
  sealLogo: boolean;
  /** Logo size inside the seal, in percent (60 to 140). */
  sealLogoScale: number;
  /** Seal wording. Empty means "use the company's own details". */
  sealName: string;
  sealCity: string;
  sealRegLine: string;
  sealShowReg: boolean;
  sealCentre: string;
  sealStampTop: string;
  sealRole: string;
  showSignatory: boolean;
  /** Office stamp printed on documents, or null for none. */
  markId: string | null;
  markLabel: string;
  markSub: string;
  markInk: MarkInk;
  markDate: boolean;
  /** Watermark placement: tilted grey (default) or an upright, full-colour emblem in the middle of the page. */
  watermarkStyle: WatermarkStyle;
  /** Watermark logo width as a share of the page width, in percent (30 to 80). */
  watermarkScale: number;
}

export function defaultDesign(
  accentColor = "#1b2733",
  templateStyle: string = "executive",
  logoDataUrl?: string | null,
): LetterheadDesign {
  const tpl = TEMPLATES.find((t) => t.id === templateStyle);
  // A fresh letterhead takes its colours from the logo when the logo's colours can be read here (SVG).
  const svgHexes = logoDataUrl ? hexesFromSvgDataUrl(logoDataUrl) : [];
  const fromLogo = svgHexes.length ? analyzeColorCounts(svgHexes.map((hex) => ({ hex, count: 1 }))).suggestions[0]?.palette : undefined;
  return {
    version: 1,
    palette: fromLogo ?? paletteFromAccent(isHex(accentColor) ? accentColor : "#1b2733"),
    paletteSource: fromLogo ? "logo" : "manual",
    font: tpl?.font ?? "editorial",
    paper: "A4",
    logoSize: "m",
    entityType: "company",
    pan: "",
    tan: "",
    llpin: "",
    udyam: "",
    iec: "",
    formerName: "",
    corporateAddress: "",
    showIds: { cin: true, gstin: true, pan: false, tan: false, llpin: true, udyam: true, iec: true },
    signatureDataUrl: null,
    signatories: [],
    defaultSignatoryId: null,
    showSeal: false,
    sealStyle: "round",
    sealInk: "brand",
    sealLogo: true,
    sealLogoScale: 100,
    sealName: "",
    sealCity: "",
    sealRegLine: "",
    sealShowReg: true,
    sealCentre: "",
    sealStampTop: "For",
    sealRole: "Authorised Signatory",
    showSignatory: true,
    markId: null,
    markLabel: "",
    markSub: "",
    markInk: "red",
    markDate: true,
    watermarkStyle: templateStyle === "emblem" ? "centred" : "diagonal",
    watermarkScale: 60,
  };
}

const str = (v: unknown, max = 200): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : fallback;
const safeImage = (v: unknown): string | null =>
  typeof v === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(v) && v.length <= 250_000 ? v : null;
const hex = (v: unknown, fallback: string) => (typeof v === "string" && isHex(v) ? normalizeHex(v) : fallback);

/** Accepts anything (stored JSON, request body) and returns a complete, safe design. */
export function sanitizeDesign(
  input: unknown,
  accentColor = "#1b2733",
  templateStyle = "executive",
  logoDataUrl?: string | null,
): LetterheadDesign {
  const base = defaultDesign(accentColor, templateStyle, logoDataUrl);
  if (!input || typeof input !== "object") return base;
  const d = input as Record<string, unknown>;
  const pal = (d.palette && typeof d.palette === "object" ? d.palette : {}) as Record<string, unknown>;
  const ids = (d.showIds && typeof d.showIds === "object" ? d.showIds : {}) as Record<string, unknown>;
  const showIds = { ...base.showIds };
  for (const key of Object.keys(showIds) as IdKey[]) {
    if (typeof ids[key] === "boolean") showIds[key] = ids[key] as boolean;
  }
  const sig = safeImage(d.signatureDataUrl);
  const signatories: Signatory[] = Array.isArray(d.signatories)
    ? d.signatories
        .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
        .slice(0, MAX_SIGNATORIES)
        .map((x, i) => ({
          id: (str(x.id, 40).replace(/[^a-zA-Z0-9_-]/g, "") || `sig${i + 1}`),
          name: str(x.name, 80),
          title: str(x.title, 80),
          signatureDataUrl: safeImage(x.signatureDataUrl),
        }))
        .filter((x) => x.name || x.signatureDataUrl)
    : [];
  const defaultSignatoryId =
    typeof d.defaultSignatoryId === "string" && signatories.some((x) => x.id === d.defaultSignatoryId)
      ? d.defaultSignatoryId
      : signatories[0]?.id ?? null;
  return {
    version: 1,
    palette: {
      primary: hex(pal.primary, base.palette.primary),
      secondary: hex(pal.secondary, base.palette.secondary),
      ink: hex(pal.ink, base.palette.ink),
      tint: hex(pal.tint, base.palette.tint),
    },
    paletteSource: d.paletteSource === "logo" ? "logo" : "manual",
    font: oneOf(d.font, FONT_PAIR_IDS, base.font),
    paper: d.paper === "Letter" ? "Letter" : "A4",
    logoSize: oneOf(d.logoSize, ["s", "m", "l"] as const, "m"),
    entityType: d.entityType === "llp" ? "llp" : "company",
    pan: str(d.pan, 10).toUpperCase(),
    tan: str(d.tan, 10).toUpperCase(),
    llpin: str(d.llpin, 8).toUpperCase(),
    udyam: str(d.udyam, 19).toUpperCase(),
    iec: str(d.iec, 10).toUpperCase(),
    formerName: str(d.formerName, 120),
    corporateAddress: str(d.corporateAddress, 240),
    showIds,
    signatureDataUrl: sig,
    signatories,
    defaultSignatoryId,
    showSeal: d.showSeal === true,
    sealStyle: oneOf(d.sealStyle, SEAL_STYLES, "round"),
    sealInk: d.sealInk === "stamp" ? "blue" : oneOf(d.sealInk, SEAL_INKS, "brand"),
    sealLogo: d.sealLogo !== false,
    sealLogoScale: typeof d.sealLogoScale === "number" && Number.isFinite(d.sealLogoScale) ? Math.round(Math.min(140, Math.max(60, d.sealLogoScale))) : 100,
    sealName: str(d.sealName, 80),
    sealCity: str(d.sealCity, 24),
    sealRegLine: str(d.sealRegLine, 32),
    sealShowReg: d.sealShowReg !== false,
    sealCentre: str(d.sealCentre, 24),
    sealStampTop: typeof d.sealStampTop === "string" ? str(d.sealStampTop, 20) : base.sealStampTop,
    sealRole: str(d.sealRole, 40) || base.sealRole,
    showSignatory: d.showSignatory !== false,
    markId: d.markId === "custom" || MARK_PRESETS.some((m) => m.id === d.markId) ? (d.markId as string) : null,
    markLabel: str(d.markLabel, 28),
    markSub: str(d.markSub, 28),
    markInk: oneOf(d.markInk, ["red", "blue", "green", "black", "brand"] as const, "red"),
    markDate: d.markDate !== false,
    watermarkStyle: oneOf(d.watermarkStyle, WATERMARK_STYLES, base.watermarkStyle),
    watermarkScale:
      typeof d.watermarkScale === "number" && Number.isFinite(d.watermarkScale) ? Math.round(Math.min(80, Math.max(30, d.watermarkScale))) : base.watermarkScale,
  };
}

export function parseDesignJson(
  json: unknown,
  accentColor: string,
  templateStyle: string,
  logoDataUrl?: string | null,
): LetterheadDesign {
  if (typeof json !== "string" || !json) return defaultDesign(accentColor, templateStyle, logoDataUrl);
  try {
    return sanitizeDesign(JSON.parse(json), accentColor, templateStyle, logoDataUrl);
  } catch {
    return defaultDesign(accentColor, templateStyle, logoDataUrl);
  }
}

/** The person who signs: a chosen signatory, the default one, or the legacy single signatory. */
export function resolveSignatory(
  design: LetterheadDesign,
  fallback: { signatoryName: string; signatoryTitle: string },
  signatoryId?: string | null,
): Signatory {
  const list = design.signatories ?? [];
  const pick = (signatoryId && list.find((s) => s.id === signatoryId)) || list.find((s) => s.id === design.defaultSignatoryId) || list[0];
  if (pick) return pick;
  return { id: "default", name: fallback.signatoryName, title: fallback.signatoryTitle, signatureDataUrl: design.signatureDataUrl };
}

export const SEAL_INK_COLORS: Record<Exclude<SealInk, "brand">, string> = {
  blue: "#27408b",
  red: "#a61b29",
  black: "#1d1f22",
};

export function sealColor(design: LetterheadDesign): string {
  return design.sealInk === "brand" ? ensureContrastOnWhite(design.palette.primary, 4.5) : SEAL_INK_COLORS[design.sealInk];
}

/** The office stamp to print, with any edits applied, or null when none is chosen. */
export function resolveMark(design: LetterheadDesign): { label: string; sub: string; shape: MarkShape; color: string } | null {
  if (!design.markId) return null;
  const preset = MARK_PRESETS.find((m) => m.id === design.markId);
  const label = (design.markLabel || preset?.label || "").toUpperCase();
  if (!label) return null;
  const sub = (design.markSub || preset?.sub || "").toUpperCase();
  const color = design.markInk === "brand" ? ensureContrastOnWhite(design.palette.primary, 4.5) : MARK_INK_COLORS[design.markInk];
  return { label, sub, shape: preset?.shape ?? (design.markDate ? "dated" : "word"), color };
}
