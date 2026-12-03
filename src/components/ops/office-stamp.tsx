"use client";

import { useId } from "react";
import type { MarkShape } from "@/lib/letterhead/design";
import { splitLines } from "./company-seal";

export interface OfficeStampProps {
  label: string;
  sub?: string;
  shape: MarkShape;
  color: string;
  companyName: string;
  /** Date printed on dated stamps, or empty for a blank line to write on. */
  date?: string;
  /** Role on the "certified true copy" stamp. */
  role?: string;
  /** Height in pixels; the width follows the stamp's shape. */
  height?: number;
  realistic?: boolean;
  className?: string;
}

const FONT = "Arial, Helvetica, sans-serif";

/** Rubber-stamp marks such as CONFIDENTIAL, PAID or CERTIFIED TRUE COPY, drawn in SVG so they print sharp. */
export function OfficeStamp({ label, sub, shape, color, companyName, date, role, height = 64, realistic = false, className = "" }: OfficeStampProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const texture = realistic ? `url(#${uid}-grain)` : undefined;
  const defs = (
    <defs>
      <filter id={`${uid}-grain`} colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" result="noise" />
        <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.65" result="mask" />
        <feComposite in="SourceGraphic" in2="mask" operator="in" />
      </filter>
    </defs>
  );
  const text = label.toUpperCase();
  const subText = (sub ?? "").toUpperCase();
  const aria = subText ? `${text} ${subText} stamp` : `${text} stamp`;

  if (shape === "word") {
    const fs = 24;
    const charW = fs * 0.72 + 2.2;
    const textW = Math.max(text.length * charW, subText.length * (13 * 0.72 + 1.6));
    const w = Math.round(textW + 44);
    const h = subText ? 80 : 60;
    return (
      <svg
        viewBox={`0 0 ${w} ${h}`}
        height={height}
        width={(height * w) / h}
        className={className}
        style={realistic ? { transform: "rotate(-7deg)" } : undefined}
        aria-label={aria}
        role="img"
      >
        {defs}
        <g filter={texture} fill={color} stroke={color}>
          <rect x="2.5" y="2.5" width={w - 5} height={h - 5} rx="8" fill="none" strokeWidth="3.2" />
          <rect x="8" y="8" width={w - 16} height={h - 16} rx="4" fill="none" strokeWidth="1" />
          <text x={w / 2} y={subText ? 39 : 39} textAnchor="middle" fontSize={fs} fontWeight="800" stroke="none" fontFamily={FONT} letterSpacing="2.2">
            {text}
          </text>
          {subText && (
            <text x={w / 2} y="62" textAnchor="middle" fontSize="13" fontWeight="700" stroke="none" fontFamily={FONT} letterSpacing="1.6">
              {subText}
            </text>
          )}
        </g>
      </svg>
    );
  }

  const company = companyName.toUpperCase();

  if (shape === "certify") {
    const w = 240;
    const h = 128;
    const titleFs = Math.min(15, 212 / (text.length * 0.78 + 1));
    const lines = splitLines(`FOR ${company}`, 34);
    const forFs = Math.min(9, 212 / (Math.max(...lines.map((l) => l.length)) * 0.68 + 1));
    const roleText = (role || "Director / Company Secretary").toUpperCase();
    return (
      <svg
        viewBox={`0 0 ${w} ${h}`}
        height={height}
        width={(height * w) / h}
        className={className}
        style={realistic ? { transform: "rotate(-3deg)" } : undefined}
        aria-label={aria}
        role="img"
      >
        {defs}
        <g filter={texture} fill={color} stroke={color}>
          <rect x="2.5" y="2.5" width={w - 5} height={h - 5} rx="6" fill="none" strokeWidth="2.6" />
          <text x={w / 2} y="27" textAnchor="middle" fontSize={titleFs} fontWeight="800" stroke="none" fontFamily={FONT} letterSpacing="1.4">
            {text}
          </text>
          <line x1="16" y1="36" x2={w - 16} y2="36" strokeWidth="0.8" />
          {lines.map((l, i) => (
            <text key={i} x={w / 2} y={50 + i * (forFs + 2)} textAnchor="middle" fontSize={forFs} fontWeight="700" stroke="none" fontFamily={FONT} letterSpacing="0.4">
              {l}
            </text>
          ))}
          <line x1="40" y1="98" x2={w - 40} y2="98" strokeWidth="0.6" strokeDasharray="2 2" />
          <text x={w / 2} y="113" textAnchor="middle" fontSize={Math.min(8, 200 / (roleText.length * 0.75 + 1))} fontWeight="700" stroke="none" fontFamily={FONT} letterSpacing="1">
            {roleText}
          </text>
        </g>
      </svg>
    );
  }

  // Dated stamp: PAID, RECEIVED, APPROVED and the like.
  const w = 220;
  const h = 120;
  const titleFs = Math.min(24, 196 / (text.length * 0.78 + 1));
  const companyFs = Math.min(7.4, 196 / (company.length * 0.7 + 1));
  const top = subText ? 32 : 37;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      height={height}
      width={(height * w) / h}
      className={className}
      style={realistic ? { transform: "rotate(-6deg)" } : undefined}
      aria-label={aria}
      role="img"
    >
      {defs}
      <g filter={texture} fill={color} stroke={color}>
        <rect x="2.5" y="2.5" width={w - 5} height={h - 5} rx="9" fill="none" strokeWidth="3" />
        <rect x="8" y="8" width={w - 16} height={h - 16} rx="5" fill="none" strokeWidth="0.9" />
        <text x={w / 2} y={top} textAnchor="middle" fontSize={titleFs} fontWeight="800" stroke="none" fontFamily={FONT} letterSpacing="2">
          {text}
        </text>
        {subText && (
          <text x={w / 2} y="47" textAnchor="middle" fontSize="9" fontWeight="700" stroke="none" fontFamily={FONT} letterSpacing="1.4">
            {subText}
          </text>
        )}
        <text x="22" y="71" fontSize="10.5" fontWeight="700" stroke="none" fontFamily={FONT}>
          DATE
        </text>
        {date ? (
          <text x="60" y="71.5" fontSize="13.5" fontWeight="700" stroke="none" fontFamily={FONT} letterSpacing="0.6">
            {date.toUpperCase()}
          </text>
        ) : (
          <line x1="60" y1="72" x2={w - 22} y2="71" strokeWidth="0.7" strokeDasharray="2 2" />
        )}
        <text x="22" y="90" fontSize="10.5" fontWeight="700" stroke="none" fontFamily={FONT}>
          SIGN
        </text>
        <line x1="60" y1="91" x2={w - 22} y2="90" strokeWidth="0.7" strokeDasharray="2 2" />
        <text x={w / 2} y="106" textAnchor="middle" fontSize={companyFs} fontWeight="700" stroke="none" fontFamily={FONT} letterSpacing="0.6">
          {company}
        </text>
      </g>
    </svg>
  );
}
