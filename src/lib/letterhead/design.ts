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
];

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

export const SEAL_STYLES = ["round", "stamp", "emboss"] as const;
export type SealStyle = (typeof SEAL_STYLES)[number];
export const SEAL_INKS = ["brand", "blue", "red", "black"] as const;
export type SealInk = (typeof SEAL_INKS)[number];

export const MAX_SIGNATORIES = 10;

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
  showSignatory: boolean;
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
    showSignatory: true,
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
    showSignatory: d.showSignatory !== false,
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
