import {
  colorDistance,
  ensureContrastOnWhite,
  hexToHsl,
  hslToHex,
  hueDistance,
  mix,
  normalizeHex,
  rgbToHex,
} from "./color";

/** The four colours every letterhead template draws from. */
export interface LetterheadPalette {
  primary: string; // brand colour: rules, bands, shapes
  secondary: string; // supporting colour: second shape, highlights
  ink: string; // headings and dark bands
  tint: string; // very light wash behind panels and footers
}

export interface PaletteSuggestion {
  id: string;
  name: string;
  hint: string;
  palette: LetterheadPalette;
}

export interface LogoColorAnalysis {
  /** Distinct colours found in the logo, most important first. */
  swatches: string[];
  /** True when the logo is black, white or grey only. */
  monochrome: boolean;
  /** Ready-to-apply palettes derived from the logo. */
  suggestions: PaletteSuggestion[];
}

interface Bucket {
  r: number;
  g: number;
  b: number;
  count: number;
}

interface Candidate {
  hex: string;
  weight: number;
  s: number;
  l: number;
  h: number;
}

/**
 * Analyse raw RGBA pixels (e.g. from a canvas) and return the logo's colours.
 * Transparent pixels are ignored; near-white backgrounds are treated as paper.
 */
export function analyzePixels(data: ArrayLike<number>, extraHexes: string[] = []): LogoColorAnalysis {
  const buckets = new Map<number, Bucket>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const a = data[i + 3]!;
    if (a < 140) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  const raw: Array<{ hex: string; count: number }> = [];
  for (const bucket of buckets.values()) {
    raw.push({
      hex: rgbToHex({ r: bucket.r / bucket.count, g: bucket.g / bucket.count, b: bucket.b / bucket.count }),
      count: bucket.count,
    });
  }
  // Colours named in an SVG's source are strong signals even when they cover few pixels.
  const total = raw.reduce((sum, item) => sum + item.count, 0) || 1;
  for (const hex of extraHexes) raw.push({ hex: normalizeHex(hex), count: total * 0.08 });

  return analyzeColorCounts(raw);
}

/** Core analysis over a weighted list of colours. Exposed for tests and SVG parsing. */
export function analyzeColorCounts(items: Array<{ hex: string; count: number }>): LogoColorAnalysis {
  const total = items.reduce((sum, item) => sum + item.count, 0) || 1;

  // Merge near-identical colours so anti-aliasing doesn't split one brand colour into many.
  const merged: Array<{ hex: string; count: number }> = [];
  for (const item of [...items].sort((a, b) => b.count - a.count)) {
    const near = merged.find((m) => colorDistance(m.hex, item.hex) < 70);
    if (near) {
      const w = item.count / (near.count + item.count);
      near.hex = mix(near.hex, item.hex, w * 0.5);
      near.count += item.count;
    } else {
      merged.push({ ...item });
    }
  }

  const candidates: Candidate[] = merged
    .filter((m) => m.count / total >= 0.004)
    .map((m) => {
      const { h, s, l } = hexToHsl(m.hex);
      return { hex: m.hex, weight: m.count / total, h, s, l };
    });

  const isPaper = (c: Candidate) => c.l > 0.93 || (c.l > 0.85 && c.s < 0.15);
  const isNeutral = (c: Candidate) => c.s < 0.16 || c.l < 0.09;

  const chromatic = candidates
    .filter((c) => !isPaper(c) && !isNeutral(c))
    .map((c) => ({ ...c, score: c.weight * (0.45 + c.s) * (1.15 - Math.abs(c.l - 0.45)) }))
    .sort((a, b) => b.score - a.score);
  const darks = candidates.filter((c) => !isPaper(c) && isNeutral(c) && c.l < 0.4).sort((a, b) => b.weight - a.weight);
  const neutrals = candidates.filter((c) => !isPaper(c) && isNeutral(c)).sort((a, b) => b.weight - a.weight);

  const swatches: string[] = [];
  for (const c of [...chromatic, ...neutrals]) {
    if (swatches.length >= 6) break;
    if (swatches.every((s) => colorDistance(s, c.hex) > 60)) swatches.push(c.hex);
  }

  const monochrome = chromatic.length === 0;
  const fallbackInk = "#1b2733";
  const primary = monochrome ? (darks[0]?.hex ?? neutrals[0]?.hex ?? fallbackInk) : chromatic[0]!.hex;
  const pHsl = hexToHsl(primary);

  const secondFromLogo = chromatic
    .slice(1)
    .find((c) => hueDistance(c.h, pHsl.h) >= 28 || colorDistance(c.hex, primary) > 140);
  const secondary = secondFromLogo
    ? secondFromLogo.hex
    : monochrome
      ? "#b8955a" // a quiet brass that pairs with any black-and-white mark
      : hslToHex({ h: pHsl.h + 32, s: Math.min(0.75, pHsl.s * 0.9), l: Math.min(0.62, Math.max(0.42, pHsl.l + 0.08)) });

  const ink = darks[0] && darks[0].l < 0.28
    ? darks[0].hex
    : hslToHex({ h: pHsl.h, s: Math.min(0.32, pHsl.s * 0.5), l: 0.13 });
  const tint = hslToHex({ h: pHsl.h, s: Math.min(0.45, pHsl.s * 0.6), l: 0.965 });

  const base: LetterheadPalette = { primary, secondary, ink, tint };
  return { swatches: swatches.length ? swatches : [primary], monochrome, suggestions: buildSuggestions(base, Boolean(secondFromLogo)) };
}

/** Five tasteful palettes derived from one base palette. */
export function buildSuggestions(base: LetterheadPalette, secondaryFromLogo = true): PaletteSuggestion[] {
  const p = hexToHsl(base.primary);
  const list: PaletteSuggestion[] = [
    {
      id: "logo",
      name: "Logo match",
      hint: "Your logo's own colours",
      palette: base,
    },
    {
      id: "tonal",
      name: "Tonal",
      hint: "One colour in light and dark",
      palette: {
        primary: base.primary,
        secondary: hslToHex({ h: p.h, s: Math.max(0.2, p.s * 0.7), l: Math.min(0.78, p.l + 0.3) }),
        ink: base.ink,
        tint: base.tint,
      },
    },
    {
      id: "contrast",
      name: "Contrast",
      hint: "Brand colour plus its opposite",
      palette: {
        primary: base.primary,
        secondary: hslToHex({ h: p.h + 180, s: Math.max(0.45, Math.min(0.7, p.s)), l: 0.5 }),
        ink: base.ink,
        tint: base.tint,
      },
    },
    {
      id: "heritage",
      name: "Heritage",
      hint: "Deeper brand colour with brass",
      palette: {
        primary: hslToHex({ h: p.h, s: Math.min(0.55, p.s * 0.75), l: Math.min(0.3, p.l) }),
        secondary: "#b8955a",
        ink: hslToHex({ h: p.h, s: 0.18, l: 0.11 }),
        tint: "#faf7f0",
      },
    },
  ];
  if (secondaryFromLogo) {
    list.push({
      id: "swap",
      name: "Swapped",
      hint: "Lead with the second logo colour",
      palette: { primary: base.secondary, secondary: base.primary, ink: base.ink, tint: hslToHex({ ...hexToHsl(base.secondary), s: 0.4, l: 0.965 }) },
    });
  }
  return list;
}

/** Pull hex colours written in an SVG's markup (fill="#..." / stroke / style). */
export function hexesFromSvgDataUrl(dataUrl: string): string[] {
  if (!dataUrl.startsWith("data:image/svg+xml")) return [];
  let text = "";
  try {
    const comma = dataUrl.indexOf(",");
    const payload = dataUrl.slice(comma + 1);
    text = dataUrl.slice(0, comma).includes(";base64") ? atobSafe(payload) : decodeURIComponent(payload);
  } catch {
    return [];
  }
  const found = text.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? [];
  return [...new Set(found.map((h) => normalizeHex(h)))];
}

function atobSafe(value: string): string {
  if (typeof atob === "function") return atob(value);
  return Buffer.from(value, "base64").toString("utf8");
}

/** A palette built from a single accent colour (for companies with no logo yet). */
export function paletteFromAccent(accent: string): LetterheadPalette {
  const analysis = analyzeColorCounts([{ hex: normalizeHex(accent), count: 1 }]);
  return analysis.suggestions[0]!.palette;
}

/** The accent made safe for small text on white paper. */
export function textAccent(palette: LetterheadPalette): string {
  return ensureContrastOnWhite(palette.primary, 4.5);
}

