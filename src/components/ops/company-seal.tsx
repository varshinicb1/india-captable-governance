"use client";

import { useId } from "react";
import type { LetterheadDesign, SealStyle } from "@/lib/letterhead/design";
import { sealColor } from "@/lib/letterhead/design";

export interface CompanySealProps {
  companyName: string;
  city: string;
  regNo?: string;
  logoDataUrl?: string | null;
  showLogo?: boolean;
  color: string;
  style: SealStyle;
  size?: number;
  /** Logo size inside the seal, in percent (60 to 140). */
  logoScale?: number;
  /** Words in the centre when there is no logo (default "COMMON SEAL"). */
  centreText?: string;
  /** Stamp style only: the small word above the name (default "For"). */
  stampTop?: string;
  /** Stamp style only: the role under the signing line. */
  role?: string;
  /** Slight rotation and ink texture, as if pressed by hand. */
  realistic?: boolean;
  className?: string;
}

/** "14th Main, HSR Layout, Bengaluru, Karnataka 560102, India" -> "Bengaluru" */
export function cityFromAddress(address: string): string {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  const pinIdx = parts.findIndex((p) => /\b\d{5,6}\b/.test(p));
  if (pinIdx > 0) return parts[pinIdx - 1]!.replace(/\b\d{5,6}\b/, "").trim();
  return parts.length >= 3 ? parts[parts.length - 3]! : parts[0] ?? "";
}

/** Everything a seal needs, from the saved design plus the company's own details. Edits in the design win. */
export function sealPropsFromDesign(
  design: LetterheadDesign,
  company: { companyName: string; registeredAddress: string; cin: string; logoDataUrl: string | null; jurisdiction?: string },
): Omit<CompanySealProps, "style" | "size" | "realistic" | "className"> {
  const isUs = company.jurisdiction === "US";
  const reg = design.sealRegLine || (design.entityType === "llp" ? design.llpin : company.cin);
  return {
    companyName: design.sealName || company.companyName,
    city: design.sealCity || cityFromAddress(company.registeredAddress) || (isUs ? "USA" : "INDIA"),
    regNo: design.sealShowReg ? reg : "",
    logoDataUrl: company.logoDataUrl,
    showLogo: design.sealLogo,
    color: sealColor(design),
    logoScale: design.sealLogoScale,
    centreText: design.sealCentre,
    stampTop: design.sealStampTop,
    role: design.sealRole,
  };
}

function hexToRgb01(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

function shortName(name: string, max: number): string {
  const upper = name.toUpperCase().replace(/\s+/g, " ").trim();
  if (upper.length <= max) return upper;
  return upper.replace(/PRIVATE LIMITED$/, "PVT. LTD.").replace(/LIMITED$/, "LTD.").slice(0, max);
}

/** Split a long name into two balanced lines at a word break. */
export function splitLines(name: string, single = 22): string[] {
  if (name.length <= single) return [name];
  const words = name.split(" ");
  let best: string[] = [name];
  let bestWidth = name.length;
  for (let i = 1; i < words.length; i += 1) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const w = Math.max(a.length, b.length);
    if (w < bestWidth) {
      best = [a, b];
      bestWidth = w;
    }
  }
  return best;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const FONT = "Arial, Helvetica, sans-serif";

/**
 * A company seal drawn entirely in SVG from the company's name, city and logo.
 * The logo is re-inked in the seal colour, so any logo works: dark parts print, white disappears.
 */
export function CompanySeal({
  companyName,
  city,
  regNo,
  logoDataUrl,
  showLogo = true,
  color,
  style,
  size = 120,
  logoScale = 100,
  centreText,
  stampTop = "For",
  role = "Authorised Signatory",
  realistic = false,
  className = "",
}: CompanySealProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [r, g, b] = hexToRgb01(color);
  // Re-ink: colour = seal ink; alpha = strong where the logo is dark or saturated, clear where it is white.
  const inkMatrix = `0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${b}  -0.532 -1.788 -0.18 2.5 0`;
  const logo = showLogo && logoDataUrl;
  const cityText = (city || "INDIA").toUpperCase().slice(0, 24);
  const texture = realistic ? `url(#${uid}-grain)` : undefined;
  const scale = clamp(logoScale, 60, 140) / 100;
  const centreLines = splitLines((centreText || "COMMON SEAL").toUpperCase().slice(0, 24), 8);
  const reg = (regNo ?? "").trim();
  const inkFilter = `url(#${uid}-ink)`;

  const defs = (
    <defs>
      <filter id={`${uid}-ink`} colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values={inkMatrix} />
      </filter>
      <filter id={`${uid}-grain`} colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise" />
        <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.4 1.6" result="mask" />
        <feComposite in="SourceGraphic" in2="mask" operator="in" />
      </filter>
    </defs>
  );

  const label = `Seal of ${companyName}`;

  /* ------------------------------ Signatory stamp ------------------------------ */
  if (style === "stamp") {
    const name = shortName(companyName, 60);
    const lines = splitLines(name);
    const logoW = 22 * scale;
    const left = logo ? 18 + logoW : 16;
    const avail = 204 - left;
    const cx = left + avail / 2;
    const longest = Math.max(...lines.map((l) => l.length));
    const fs = Math.min(11, avail / (longest * 0.7 + 1));
    const nameTop = lines.length > 1 ? 37 : 43;
    const roleText = (role || "Authorised Signatory").toUpperCase();
    const roleFs = Math.min(8.4, 190 / (roleText.length * 0.78 + 1));
    return (
      <svg
        viewBox="0 0 220 110"
        width={size * 1.6}
        height={size * 0.8}
        className={className}
        style={realistic ? { transform: "rotate(-4deg)" } : undefined}
        aria-label={label}
        role="img"
      >
        {defs}
        <g filter={texture} fill={color} stroke={color}>
          <rect x="3" y="3" width="214" height="104" rx="10" fill="none" strokeWidth="2.4" />
          <rect x="8.5" y="8.5" width="203" height="93" rx="7" fill="none" strokeWidth="0.9" />
          {logo && (
            <image href={logoDataUrl!} x="14" y={nameTop - 6 - logoW / 2} width={logoW} height={logoW} filter={inkFilter} preserveAspectRatio="xMidYMid meet" />
          )}
          {stampTop.trim() && (
            <text x={cx} y={nameTop - fs - 4} textAnchor="middle" fontSize="6.4" fontWeight="700" stroke="none" fontFamily={FONT} letterSpacing="1.4">
              {stampTop.trim().toUpperCase()}
            </text>
          )}
          {lines.map((line, i) => (
            <text key={i} x={cx} y={nameTop + i * (fs + 2.5)} textAnchor="middle" fontSize={fs} fontWeight="700" stroke="none" fontFamily={FONT} letterSpacing="0.3">
              {line}
            </text>
          ))}
          <line x1="40" y1="78" x2="180" y2="78" strokeWidth="0.6" strokeDasharray="2 2" />
          <text x="110" y="94" textAnchor="middle" fontSize={roleFs} fontWeight="700" stroke="none" fontFamily={FONT} letterSpacing="1.2">
            {roleText}
          </text>
        </g>
      </svg>
    );
  }

  /* ------------------------------ Oval seal ------------------------------ */
  if (style === "oval") {
    const name = shortName(companyName, 44);
    const fs = Math.min(10, 181 / (name.length * 0.78 + 1));
    const box = clamp(30 * scale, 16, reg ? 32 : 44);
    const logoCy = reg ? 56 : 60;
    return (
      <svg
        viewBox="0 0 180 120"
        width={size * 1.5}
        height={size}
        className={className}
        style={realistic ? { transform: "rotate(-6deg)" } : undefined}
        aria-label={label}
        role="img"
      >
        {defs}
        <path id={`${uid}-otop`} d="M 20,60 A 70,42 0 0,1 160,60" fill="none" />
        <path id={`${uid}-obot`} d="M 13,60 A 77,49 0 0,0 167,60" fill="none" />
        <g filter={texture}>
          <ellipse cx="90" cy="60" rx="86" ry="56" fill="none" stroke={color} strokeWidth="2.6" />
          <ellipse cx="90" cy="60" rx="81.5" ry="51.5" fill="none" stroke={color} strokeWidth="0.8" />
          <ellipse cx="90" cy="60" rx="47" ry="30" fill="none" stroke={color} strokeWidth="1" />
          <text fontSize={fs} fontWeight="700" fill={color} letterSpacing="0.9" fontFamily={FONT}>
            <textPath href={`#${uid}-otop`} startOffset="50%" textAnchor="middle">
              {name}
            </textPath>
          </text>
          <text fontSize="6.6" fontWeight="700" fill={color} letterSpacing="1.4" fontFamily={FONT}>
            <textPath href={`#${uid}-obot`} startOffset="50%" textAnchor="middle">
              {`★ ${cityText} ★`}
            </textPath>
          </text>
          {logo ? (
            <image href={logoDataUrl!} x={90 - box / 2} y={logoCy - box / 2} width={box} height={box} filter={inkFilter} preserveAspectRatio="xMidYMid meet" />
          ) : (
            centreLines.map((l, i) => (
              <text
                key={i}
                x="90"
                y={(reg ? 56 : 62) - (centreLines.length - 1) * 4.5 + i * 9}
                textAnchor="middle"
                fontSize="7.4"
                fontWeight="700"
                fill={color}
                fontFamily={FONT}
                letterSpacing="0.8"
              >
                {l}
              </text>
            ))
          )}
          {reg && (
            <text x="90" y="80.5" textAnchor="middle" fontSize={Math.min(4, 64 / (reg.length * 0.72))} fill={color} fontFamily={FONT} letterSpacing="0.2">
              {reg}
            </text>
          )}
        </g>
      </svg>
    );
  }

  /* ------------------------------ Round family: round, classic, emboss ------------------------------ */
  const emboss = style === "emboss";
  const classic = style === "classic";
  const name = shortName(companyName, emboss ? 38 : 44);
  // Arc length is ~198 units; size the text so the whole name fits.
  const ringFs = Math.min(9.6, 198 / (name.length * 0.78 + 1));
  const inner = logo ? 25 : 27;
  const showReg = Boolean(reg) && !emboss;
  // With a registration number under it, the logo sits a little higher so the number fits inside the inner ring.
  const logoBox = showReg ? clamp(31 * scale, 16, 36) : clamp(36 * scale, 16, emboss ? 48 : 46);
  const logoCy = showReg ? 51 : 60;
  // Fit the number to the chord of the inner ring at its baseline (about 50 units wide).
  const regFs = Math.min(3.6, 50 / (Math.max(1, reg.length) * 0.72));
  const fg = emboss ? "#ffffff" : color;

  // Serrated rosette edge for the embossed style.
  const teeth = 48;
  const rosette = Array.from({ length: teeth * 2 }, (_, i) => {
    const a = (Math.PI * i) / teeth;
    const rad = i % 2 === 0 ? 59 : 55.5;
    return `${(60 + rad * Math.cos(a)).toFixed(2)},${(60 + rad * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
  // Beaded edge for the classic style.
  const beads = Array.from({ length: 72 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 72;
    return { cx: (60 + 56.6 * Math.cos(a)).toFixed(2), cy: (60 + 56.6 * Math.sin(a)).toFixed(2) };
  });

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={className}
      style={realistic ? { transform: "rotate(-10deg)" } : undefined}
      aria-label={label}
      role="img"
    >
      {defs}
      {/* The name runs 270° around the ring, from bottom-left over the top to bottom-right. */}
      <path id={`${uid}-top`} d="M 30.31,89.69 A 42,42 0 1,1 89.69,89.69" fill="none" />
      <path id={`${uid}-bottom`} d="M 60,60 m -45.5,0 a 45.5,45.5 0 0,0 91,0" fill="none" />
      <g filter={texture}>
        {emboss ? (
          <>
            <polygon points={rosette} fill={color} />
            <circle cx="60" cy="60" r="52" fill="none" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="0.8" />
            <circle cx="60" cy="60" r={inner + 5} fill="none" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="0.8" />
          </>
        ) : classic ? (
          <>
            {beads.map((p, i) => (
              <circle key={i} cx={p.cx} cy={p.cy} r="1.25" fill={color} />
            ))}
            <circle cx="60" cy="60" r="53.4" fill="none" stroke={color} strokeWidth="1.6" />
            <circle cx="60" cy="60" r={inner + 5} fill="none" stroke={color} strokeWidth="0.7" strokeDasharray="1.4 1.1" />
            <circle cx="60" cy="60" r={inner + 3} fill="none" stroke={color} strokeWidth="0.5" />
          </>
        ) : (
          <>
            <circle cx="60" cy="60" r="57" fill="none" stroke={color} strokeWidth="2.6" />
            <circle cx="60" cy="60" r="53" fill="none" stroke={color} strokeWidth="0.8" />
            <circle cx="60" cy="60" r={inner + 5} fill="none" stroke={color} strokeWidth="1" />
          </>
        )}
        <text fontSize={ringFs} fontWeight="700" fill={fg} letterSpacing="0.9" fontFamily={classic ? "Georgia, 'Times New Roman', serif" : FONT}>
          <textPath href={`#${uid}-top`} startOffset="50%" textAnchor="middle">
            {name}
          </textPath>
        </text>
        <text fontSize="6.6" fontWeight="700" fill={fg} letterSpacing="1.2" fontFamily={FONT}>
          <textPath href={`#${uid}-bottom`} startOffset="50%" textAnchor="middle">
            {cityText.length > 10 ? cityText : `★ ${cityText} ★`}
          </textPath>
        </text>
        {logo ? (
          <>
            {emboss && <circle cx="60" cy="60" r={inner} fill="#ffffff" />}
            <image
              href={logoDataUrl!}
              x={60 - logoBox / 2}
              y={logoCy - logoBox / 2}
              width={logoBox}
              height={logoBox}
              preserveAspectRatio="xMidYMid meet"
              filter={inkFilter}
            />
          </>
        ) : (
          centreLines.map((l, i) => (
            <text
              key={i}
              x="60"
              y={(showReg ? 56 : 61.5) - (centreLines.length - 1) * 4.5 + i * 9}
              textAnchor="middle"
              fontSize="7"
              fontWeight="700"
              fill={fg}
              fontFamily={FONT}
              letterSpacing="0.8"
            >
              {l}
            </text>
          ))
        )}
        {showReg && (
          <text x="60" y={logo ? 74.5 : 76} textAnchor="middle" fontSize={regFs} fill={color} fontFamily={FONT} letterSpacing="0.15">
            {reg}
          </text>
        )}
      </g>
    </svg>
  );
}
