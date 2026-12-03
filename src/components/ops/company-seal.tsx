"use client";

import { useId } from "react";
import type { SealStyle } from "@/lib/letterhead/design";

export interface CompanySealProps {
  companyName: string;
  city: string;
  regNo?: string;
  logoDataUrl?: string | null;
  showLogo?: boolean;
  color: string;
  style: SealStyle;
  size?: number;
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

function hexToRgb01(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

function shortName(name: string, max: number): string {
  const upper = name.toUpperCase().replace(/\s+/g, " ").trim();
  if (upper.length <= max) return upper;
  return upper.replace(/PRIVATE LIMITED$/, "PVT. LTD.").replace(/LIMITED$/, "LTD.").slice(0, max);
}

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
  realistic = false,
  className = "",
}: CompanySealProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [r, g, b] = hexToRgb01(color);
  // Re-ink: colour = seal ink; alpha = strong where the logo is dark or saturated, clear where it is white.
  const inkMatrix = `0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${b}  -0.255 -0.858 -0.087 1.3 0`;
  const logo = showLogo && logoDataUrl;
  const cityText = (city || "INDIA").toUpperCase().slice(0, 18);
  const texture = realistic ? `url(#${uid}-grain)` : undefined;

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

  if (style === "stamp") {
    const name = shortName(companyName, 40);
    const fs = name.length > 30 ? 8.6 : 10;
    return (
      <svg
        viewBox="0 0 220 110"
        width={size * 1.6}
        height={size * 0.8}
        className={className}
        style={realistic ? { transform: "rotate(-4deg)" } : undefined}
        aria-label={`Seal of ${companyName}`}
        role="img"
      >
        {defs}
        <g filter={texture} fill={color} stroke={color}>
          <rect x="3" y="3" width="214" height="104" rx="10" fill="none" strokeWidth="2.4" />
          <rect x="8.5" y="8.5" width="203" height="93" rx="7" fill="none" strokeWidth="0.9" />
          {logo && <image href={logoDataUrl!} x="16" y="17" width="20" height="20" filter={`url(#${uid}-ink)`} preserveAspectRatio="xMidYMid meet" />}
          <text x={logo ? 122 : 110} y="31" textAnchor="middle" fontSize={fs} fontWeight="700" stroke="none" fontFamily="Arial, Helvetica, sans-serif" letterSpacing="0.3">
            For {name}
          </text>
          <line x1="40" y1="78" x2="180" y2="78" strokeWidth="0.6" strokeDasharray="2 2" />
          <text x="110" y="94" textAnchor="middle" fontSize="8.4" fontWeight="700" stroke="none" fontFamily="Arial, Helvetica, sans-serif" letterSpacing="1.2">
            AUTHORISED SIGNATORY
          </text>
        </g>
      </svg>
    );
  }

  const name = shortName(companyName, style === "emboss" ? 38 : 44);
  // Arc length is ~198 units; size the text so the whole name fits.
  const ringFs = Math.min(9.6, 198 / (name.length * 0.78 + 1));
  const inner = logo ? 25 : 27;

  // Serrated rosette edge for the embossed style.
  const teeth = 48;
  const rosette = Array.from({ length: teeth * 2 }, (_, i) => {
    const a = (Math.PI * i) / teeth;
    const rad = i % 2 === 0 ? 59 : 55.5;
    return `${(60 + rad * Math.cos(a)).toFixed(2)},${(60 + rad * Math.sin(a)).toFixed(2)}`;
  }).join(" ");

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={className}
      style={realistic ? { transform: "rotate(-10deg)" } : undefined}
      aria-label={`Seal of ${companyName}`}
      role="img"
    >
      {defs}
      {/* The name runs 270° around the ring, from bottom-left over the top to bottom-right. */}
      <path id={`${uid}-top`} d="M 30.31,89.69 A 42,42 0 1,1 89.69,89.69" fill="none" />
      <path id={`${uid}-bottom`} d="M 60,60 m -45.5,0 a 45.5,45.5 0 0,0 91,0" fill="none" />
      <g filter={texture}>
        {style === "emboss" ? (
          <>
            <polygon points={rosette} fill={color} />
            <circle cx="60" cy="60" r="52" fill="none" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="0.8" />
            <circle cx="60" cy="60" r={inner + 5} fill="none" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="0.8" />
          </>
        ) : (
          <>
            <circle cx="60" cy="60" r="57" fill="none" stroke={color} strokeWidth="2.6" />
            <circle cx="60" cy="60" r="53" fill="none" stroke={color} strokeWidth="0.8" />
            <circle cx="60" cy="60" r={inner + 5} fill="none" stroke={color} strokeWidth="1" />
          </>
        )}
        <text fontSize={ringFs} fontWeight="700" fill={style === "emboss" ? "#ffffff" : color} letterSpacing="0.9" fontFamily="Arial, Helvetica, sans-serif">
          <textPath href={`#${uid}-top`} startOffset="50%" textAnchor="middle">
            {name}
          </textPath>
        </text>
        <text fontSize="6.6" fontWeight="700" fill={style === "emboss" ? "#ffffff" : color} letterSpacing="1.2" fontFamily="Arial, Helvetica, sans-serif">
          <textPath href={`#${uid}-bottom`} startOffset="50%" textAnchor="middle">
            {cityText.length > 10 ? cityText : `★ ${cityText} ★`}
          </textPath>
        </text>
        {logo ? (
          <>
            {style === "emboss" && <circle cx="60" cy="60" r={inner} fill="#ffffff" />}
            <image
              href={logoDataUrl!}
              x={60 - inner * 0.72}
              y={60 - inner * 0.72}
              width={inner * 1.44}
              height={inner * 1.44}
              preserveAspectRatio="xMidYMid meet"
              filter={`url(#${uid}-ink)`}
            />
          </>
        ) : (
          <>
            <text x="60" y="58" textAnchor="middle" fontSize="7" fontWeight="700" fill={style === "emboss" ? "#ffffff" : color} fontFamily="Arial, Helvetica, sans-serif" letterSpacing="0.8">
              COMMON
            </text>
            <text x="60" y="67" textAnchor="middle" fontSize="7" fontWeight="700" fill={style === "emboss" ? "#ffffff" : color} fontFamily="Arial, Helvetica, sans-serif" letterSpacing="0.8">
              SEAL
            </text>
          </>
        )}
        {regNo && style !== "emboss" && (
          <text x="60" y={logo ? 60 + inner * 0.72 + 5.5 : 78} textAnchor="middle" fontSize="3.6" fill={color} fontFamily="Arial, Helvetica, sans-serif" letterSpacing="0.3">
            {regNo}
          </text>
        )}
      </g>
    </svg>
  );
}
