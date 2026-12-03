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
  "crest",
  "banner",
  "ledger",
  "rail",
  "duotone",
  "formal",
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
  { id: "crest", name: "Crest", desc: "Large centred logo over the name, framed by fine rules", category: "Legal & CS", font: "classic" },
  { id: "banner", name: "Banner", desc: "Full-width colour banner with the name, details under it", category: "Startup", font: "geometric" },
  { id: "ledger", name: "Ledger", desc: "Ruled header with a margin line, like a bound register", category: "Legal & CS", font: "corporate" },
  { id: "rail", name: "Right rail", desc: "Details in a tinted column on the right edge", category: "Creative", font: "modern" },
  { id: "duotone", name: "Duotone", desc: "Two-colour bar on top, details split left and right", category: "Corporate", font: "corporate" },
  { id: "formal", name: "Formal", desc: "Centred capital name, Regd. Office and CIN lines, double rule", category: "Legal & CS", font: "classic" },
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
  /** Size of this person's signature on the page, in percent (50 to 200). */
  scale: number;
}

/** Where a seal or office stamp sits: nudged from its normal spot, resized and turned. */
export interface Placement {
  /** Sideways nudge in points of the page (-220 to 220; positive moves right). */
  x: number;
  /** Up/down nudge (-160 to 160; positive moves down). */
  y: number;
  /** Size in percent (50 to 180). */
  scale: number;
  /** Turn in degrees (-45 to 45). */
  rotate: number;
}

export const DEFAULT_PLACEMENT: Placement = { x: 0, y: 0, scale: 100, rotate: 0 };
export const PLACEMENT_LIMITS = { x: 220, y: 160, scaleMin: 50, scaleMax: 180, rotate: 45 } as const;

export const SIGN_ALIGNS = ["left", "spread", "right"] as const;
export type SignAlign = (typeof SIGN_ALIGNS)[number];
/** Most signature blocks that fit across one A4 line without crowding. */
export const MAX_SIGN_BLOCKS = 4;

export const NAME_WEIGHTS = [0, 400, 500, 600, 700, 800, 900] as const;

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
  /** Company seal position, size and turn. */
  sealPlace: Placement;
  /** Office stamp position, size and turn. */
  markPlace: Placement;
  /** Who signs, in order. Empty means just the default signatory. */
  signerIds: string[];
  signAlign: SignAlign;
  /** Print a "Date:" line under each signature block. */
  signShowDate: boolean;
  /** Print a "Place:" line under each signature block. */
  signShowPlace: boolean;
  /** Place printed on the "Place:" line. Empty means the city of the registered office. */
  signPlace: string;
  /** Company name colour, or "" for the layout's own colour. */
  nameColor: string;
  /** Company name size in percent of the layout's size (60 to 160). */
  nameScale: number;
  /** Company name weight (400 to 900), or 0 for the layout's own weight. */
  nameWeight: number;
  /** Extra letter spacing for the company name, in hundredths of an em (-5 to 40). */
  nameTracking: number;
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
    sealPlace: { ...DEFAULT_PLACEMENT },
    markPlace: { ...DEFAULT_PLACEMENT },
    signerIds: [],
    signAlign: "left",
    signShowDate: false,
    signShowPlace: false,
    signPlace: "",
    nameColor: "",
    nameScale: 100,
    nameWeight: 0,
    nameTracking: 0,
  };
}

const clampNum = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : fallback;

export function sanitizePlacement(v: unknown): Placement {
  const p = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    x: clampNum(p.x, -PLACEMENT_LIMITS.x, PLACEMENT_LIMITS.x, 0),
    y: clampNum(p.y, -PLACEMENT_LIMITS.y, PLACEMENT_LIMITS.y, 0),
    scale: clampNum(p.scale, PLACEMENT_LIMITS.scaleMin, PLACEMENT_LIMITS.scaleMax, 100),
    rotate: clampNum(p.rotate, -PLACEMENT_LIMITS.rotate, PLACEMENT_LIMITS.rotate, 0),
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
          scale: clampNum(x.scale, 50, 200, 100),
        }))
        .filter((x) => x.name || x.signatureDataUrl)
    : [];
  const defaultSignatoryId =
    typeof d.defaultSignatoryId === "string" && signatories.some((x) => x.id === d.defaultSignatoryId)
      ? d.defaultSignatoryId
      : signatories[0]?.id ?? null;
  const signerIds = Array.isArray(d.signerIds)
    ? [...new Set(d.signerIds.filter((x): x is string => typeof x === "string" && signatories.some((s) => s.id === x)))].slice(0, MAX_SIGN_BLOCKS)
    : [];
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
    sealPlace: sanitizePlacement(d.sealPlace),
    markPlace: sanitizePlacement(d.markPlace),
    signerIds,
    signAlign: oneOf(d.signAlign, SIGN_ALIGNS, "left"),
    signShowDate: d.signShowDate === true,
    signShowPlace: d.signShowPlace === true,
    signPlace: str(d.signPlace, 40),
    nameColor: typeof d.nameColor === "string" && isHex(d.nameColor) ? normalizeHex(d.nameColor) : "",
    nameScale: clampNum(d.nameScale, 60, 160, 100),
    nameWeight: (NAME_WEIGHTS as readonly number[]).includes(d.nameWeight as number) ? (d.nameWeight as number) : 0,
    nameTracking: clampNum(d.nameTracking, -5, 40, 0),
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
  return { id: "default", name: fallback.signatoryName, title: fallback.signatoryTitle, signatureDataUrl: design.signatureDataUrl, scale: 100 };
}

/**
 * Everyone who signs the trailing signature block, in order. A document that names one signatory gets just that
 * person; otherwise the letterhead's chosen signers (or the default signatory).
 */
export function resolveSigners(
  design: LetterheadDesign,
  fallback: { signatoryName: string; signatoryTitle: string },
  signatoryId?: string | null,
): Signatory[] {
  if (signatoryId) return [resolveSignatory(design, fallback, signatoryId)];
  const list = design.signatories ?? [];
  const chosen = (design.signerIds ?? []).map((id) => list.find((s) => s.id === id)).filter((s): s is Signatory => Boolean(s));
  return chosen.length ? chosen.slice(0, MAX_SIGN_BLOCKS) : [resolveSignatory(design, fallback)];
}

/** "14th Main, HSR Layout, Bengaluru, Karnataka 560102" -> "Bengaluru" (for the "Place:" line). */
export function placeFromAddress(address: string): string {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  const pinIdx = parts.findIndex((p) => /\b\d{5,6}\b/.test(p));
  if (pinIdx > 0) return parts[pinIdx - 1]!.replace(/\b\d{5,6}\b/, "").trim();
  return parts.length >= 3 ? parts[parts.length - 3]! : parts[0] ?? "";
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
