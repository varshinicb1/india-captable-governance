"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { CompanyLetterhead } from "@/lib/ops/store";
import { ensureContrastOnWhite, mix, readableOn } from "@/lib/letterhead/color";
import {
  DEFAULT_PLACEMENT,
  placeFromAddress,
  resolveMark,
  resolveSigners,
  sanitizeDesign,
  type IdKey,
  type LetterheadDesign,
  type Placement,
  type Signatory,
} from "@/lib/letterhead/design";
import { CompanySeal, sealPropsFromDesign } from "./company-seal";
import { OfficeStamp } from "./office-stamp";
import { FONT_STACKS, LETTERHEAD_FONT_VARS } from "./letterhead-fonts";
import { contactIconDataUrl, emblemNameSize, type ContactIcon } from "@/lib/letterhead/contact-icons";

interface LetterheadSheetProps {
  letterhead: CompanyLetterhead;
  documentTitle?: string;
  documentSubtitle?: string;
  bodyText: string;
  compact?: boolean;
  executionSeal?: string | null;
  /** Hide the title ribbon and body: shows the bare printed stationery. */
  blank?: boolean;
  /**
   * Render the body yourself. Gets a function that draws the saved signature and seal for any signer,
   * so documents can place signatures inline. When set, the trailing signature block is not added.
   */
  renderBody?: (signatureFor: (name: string, title: string) => ReactNode) => ReactNode;
  className?: string;
  /** Which saved signatory signs this document (defaults to the company's default signatory). */
  signatoryId?: string | null;
  /**
   * Print the company seal on this document or not. Leave it out to follow the letterhead setting.
   * Some papers carry the seal (share certificates, certified true copies), others never should (payslips).
   */
  showSeal?: boolean;
}

/**
 * Keeps the sheet laid out at true paper width and scales it down to fit narrow screens, so the header never
 * squeezes (a 390px phone used to crush the company name into one letter per line). At full width it does nothing.
 */
function FitToWidth({ pageWidth, children }: { pageWidth: number; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ k: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const measure = () => {
      const k = o.clientWidth / pageWidth;
      setFit(k < 0.995 ? { k, h: i.offsetHeight * k } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [pageWidth]);
  return (
    <div ref={outer} className="lh-fit-outer w-full min-w-0" style={fit ? { height: fit.h, overflow: "hidden" } : undefined}>
      <div ref={inner} className="lh-fit-inner origin-top-left" style={fit ? { width: pageWidth, transform: `scale(${fit.k})` } : undefined}>
        {children}
      </div>
    </div>
  );
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\b(private|limited|pvt|ltd|llp|inc|corp|corporation)\b\.?/gi, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const [first, second] = parts;
  if (!first) return "CO";
  if (!second) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
}

function displayHost(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

interface IdRow {
  key: IdKey | "ein" | "defile";
  label: string;
  value: string;
}

function collectIds(lh: CompanyLetterhead, d: LetterheadDesign): IdRow[] {
  if (lh.jurisdiction === "US") {
    return [
      { key: "defile" as const, label: "DE File No.", value: lh.cin },
      { key: "ein" as const, label: "EIN", value: lh.gstin },
    ].filter((r) => r.value && d.showIds[r.key === "defile" ? "cin" : "gstin"]);
  }
  const rows: IdRow[] = [
    d.entityType === "llp"
      ? { key: "llpin", label: "LLPIN", value: d.llpin }
      : { key: "cin", label: "CIN", value: lh.cin },
    { key: "gstin", label: "GSTIN", value: lh.gstin },
    { key: "pan", label: "PAN", value: d.pan },
    { key: "tan", label: "TAN", value: d.tan },
    { key: "udyam", label: "Udyam", value: d.udyam },
    { key: "iec", label: "IEC", value: d.iec },
  ];
  return rows.filter((r) => r.value && d.showIds[r.key as IdKey]);
}

export function LetterheadSheet({
  letterhead,
  documentTitle,
  documentSubtitle,
  bodyText,
  compact = false,
  executionSeal = null,
  blank = false,
  className = "",
  signatoryId = null,
  renderBody,
  showSeal,
}: LetterheadSheetProps) {
  const lh = letterhead;
  const saved = lh.design ?? sanitizeDesign(null, lh.accentColor, lh.templateStyle);
  const design = showSeal === undefined ? saved : { ...saved, showSeal };
  const style = lh.templateStyle || "executive";
  const { primary, secondary, ink, tint } = design.palette;
  const accentText = ensureContrastOnWhite(primary, 4.5);
  const onPrimary = readableOn(primary);
  const onInk = readableOn(ink);
  const fonts = FONT_STACKS[design.font] ?? FONT_STACKS.modern;
  const initials = getInitials(lh.companyName);
  const isUs = lh.jurisdiction === "US";
  const ids = collectIds(lh, design);
  const wmOpacity = Math.max(0.03, Math.min(0.3, lh.watermarkOpacity ?? 0.06));
  const logoPx = { s: 40, m: 52, l: 68 }[design.logoSize] ?? 52;
  const padX = compact ? 32 : 56;
  const web = lh.website ? displayHost(lh.website) : "";

  const vars = {
    "--lh-primary": primary,
    "--lh-secondary": secondary,
    "--lh-ink": ink,
    "--lh-tint": tint,
    "--lh-accent-text": accentText,
    fontFamily: fonts.body,
    // At least one page tall; longer documents grow. This needs overflow: clip on the sheet, not hidden:
    // a scroll container loses aspect-ratio's automatic minimum height and cuts off at one page.
    aspectRatio: design.paper === "Letter" ? "216 / 279" : "210 / 297",
  } as CSSProperties;

  const headingStyle: CSSProperties = {
    fontFamily: fonts.heading,
    fontWeight: fonts.headingWeight,
    letterSpacing: fonts.headingTracking,
    color: ink,
  };

  const renderLogo = ({ size = logoPx, chip = false, tone = "brand" }: { size?: number; chip?: boolean; tone?: "brand" | "light" }) =>
    lh.logoDataUrl ? (
      <span
        className={`inline-flex items-center justify-center shrink-0 ${chip ? "rounded-xl bg-white p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.12)]" : ""}`}
        style={{ width: size + (chip ? 12 : 0), height: size + (chip ? 12 : 0) }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={lh.logoDataUrl} alt={lh.companyName} className="h-full w-full object-contain" />
      </span>
    ) : (
      <span
        className="inline-flex items-center justify-center shrink-0 rounded-[22%] font-semibold"
        style={{
          width: size,
          height: size,
          fontSize: size * 0.36,
          letterSpacing: "-0.02em",
          fontFamily: fonts.heading,
          backgroundColor: tone === "light" ? "#ffffff" : primary,
          color: tone === "light" ? primary : onPrimary,
        }}
      >
        {initials}
      </span>
    );

  // The company name follows the layout, with the person's own colour, size, weight and spacing on top.
  const renderName = ({ size = 22, color, upper = false, weight, className: cn = "" }: { size?: number; color?: string; upper?: boolean; weight?: number; className?: string }) => {
    const baseTracking = upper ? "0.06em" : String(headingStyle.letterSpacing ?? "0em");
    const extra = (design.nameTracking ?? 0) / 100;
    return (
      <h2
        className={`leading-[1.15] ${cn}`}
        data-lh-name=""
        style={{
          ...headingStyle,
          fontSize: Math.round(size * ((design.nameScale ?? 100) / 100) * 10) / 10,
          fontWeight: design.nameWeight || (weight ?? headingStyle.fontWeight),
          color: design.nameColor || color || ink,
          textTransform: upper ? "uppercase" : undefined,
          letterSpacing: extra ? `calc(${baseTracking} + ${extra}em)` : baseTracking,
        }}
      >
        {lh.companyName}
      </h2>
    );
  };

  const renderFormer = ({ color = "#6b7178" }: { color?: string }) =>
    design.formerName ? (
      <p className="text-[9.5px] italic mt-0.5" style={{ color }}>
        (Formerly known as {design.formerName})
      </p>
    ) : null;

  const renderIdsInline = ({ color = "#5b636b", sep = "   ·   ", className: cn = "" }: { color?: string; sep?: string; className?: string }) =>
    ids.length ? (
      <p className={`text-[9.5px] tracking-[0.02em] ${cn}`} style={{ color, fontFamily: "var(--font-mono)" }}>
        {ids.map((r) => `${r.label} ${r.value}`).join(sep)}
      </p>
    ) : null;

  const renderIdsStack = ({ color = "#5b636b", labelColor }: { color?: string; labelColor?: string }) =>
    ids.length ? (
      <dl className="space-y-0.5 text-[9.5px]" style={{ fontFamily: "var(--font-mono)" }}>
        {ids.map((r) => (
          <div key={r.key} className="flex gap-1.5 justify-[inherit]">
            <dt style={{ color: labelColor ?? color, opacity: labelColor ? 1 : 0.7 }}>{r.label}</dt>
            <dd style={{ color }}>{r.value}</dd>
          </div>
        ))}
      </dl>
    ) : null;

  const contactLines = [lh.phone, lh.email, web].filter(Boolean);
  const renderContactStack = ({ color = "#4a525a", align = "left" }: { color?: string; align?: "left" | "right" | "center" }) => (
    <div className="text-[10.5px] leading-[1.6]" style={{ color, textAlign: align }}>
      {contactLines.map((c) => (
        <p key={c}>{c}</p>
      ))}
    </div>
  );

  const renderAddress = ({ color = "#4a525a", className: cn = "", label = false }: { color?: string; className?: string; label?: boolean }) =>
    lh.registeredAddress || design.corporateAddress ? (
      <div className={`text-[10px] leading-[1.55] ${cn}`} style={{ color }}>
        {lh.registeredAddress && (
          <p>
            {label && <span className="font-semibold">Regd. Office: </span>}
            {lh.registeredAddress}
          </p>
        )}
        {design.corporateAddress && (
          <p>
            <span className="font-semibold">Corp. Office: </span>
            {design.corporateAddress}
          </p>
        )}
      </div>
    ) : null;

  const renderTagline = ({ color = accentText, className: cn = "" }: { color?: string; className?: string }) =>
    lh.tagline ? (
      <p className={`text-[11px] ${cn}`} style={{ color }}>
        {lh.tagline}
      </p>
    ) : null;

  /* ------------------------------ Headers ------------------------------ */
  let header: ReactNode;
  let footer: ReactNode;
  let decor: ReactNode = null;
  let contentPadLeft = padX;
  let contentPadRight = padX;

  const plainFooter = (border = "rgba(0,0,0,0.08)") => (
    <div className="flex items-end justify-between gap-6 pt-3 text-[9.5px]" style={{ borderTop: `1px solid ${border}`, color: "#6b7178" }}>
      <p className="max-w-[60%] leading-relaxed">{lh.footerNote || `${lh.companyName}`}</p>
      {web && <p style={{ fontFamily: "var(--font-mono)" }}>{web}</p>}
    </div>
  );

  switch (style) {
    case "minimal":
      header = (
        <header className="grid grid-cols-12 gap-4 pb-5" style={{ borderBottom: "1px solid rgba(0,0,0,0.14)" }}>
          <div className="col-span-7 flex items-start gap-3">
            {renderLogo({ size: Math.round(logoPx * 0.8) })}
            <div className="min-w-0">
              {renderName({ size: 18 })}
              {renderTagline({ color: "#6b7178", className: "mt-0.5" })}
              {renderFormer({})}
            </div>
          </div>
          <div className="col-span-5 text-right">
            {renderContactStack({ align: "right" })}
          </div>
        </header>
      );
      footer = (
        <div className="grid grid-cols-12 gap-4 pt-3 text-[9.5px]" style={{ borderTop: "1px solid rgba(0,0,0,0.14)", color: "#5b636b" }}>
          <div className="col-span-7">
            {renderAddress({})}
          </div>
          <div className="col-span-5 text-right">
            {renderIdsInline({ sep: "  ·  " })}
          </div>
        </div>
      );
      break;

    case "classic":
      header = (
        <header className="text-center pb-4">
          <div className="flex justify-center mb-3">
            {renderLogo({})}
          </div>
          {renderName({ size: 23, upper: true })}
          {renderTagline({ color: "#5b636b", className: "mt-1 uppercase tracking-[0.18em] text-[9.5px]" })}
          {renderFormer({})}
          <div className="mt-4 mx-auto" style={{ height: 3, borderTop: `2px solid ${primary}`, borderBottom: `1px solid ${primary}` }} />
          <p className="mt-2.5 text-[10px] text-[#4a525a]">{[lh.registeredAddress, ...contactLines].filter(Boolean).join("  ·  ")}</p>
          {renderIdsInline({ className: "mt-1" })}
        </header>
      );
      footer = (
        <div className="text-center text-[9.5px] pt-2.5" style={{ color: "#6b7178", borderTop: `1px solid ${mix(primary, "#ffffff", 0.6)}` }}>
          {lh.footerNote || lh.companyName}
        </div>
      );
      break;

    case "modern":
      header = (
        <header
          className="-mx-[var(--pad)] -mt-[var(--padt)] px-[var(--pad)] pt-7 pb-6 flex items-center justify-between gap-6"
          style={{ backgroundColor: ink, color: onInk, boxShadow: `inset 0 -3px 0 ${primary}` }}
        >
          <div className="flex items-center gap-4 min-w-0">
            {renderLogo({ chip: true, tone: "light", size: Math.round(logoPx * 0.85) })}
            <div className="min-w-0">
              {renderName({ size: 20, color: onInk })}
              {renderTagline({ color: mix(onInk, ink, 0.3), className: "mt-0.5" })}
            </div>
          </div>
          <div className="text-right">
            {renderContactStack({ color: mix(onInk, ink, 0.2), align: "right" })}
          </div>
        </header>
      );
      footer = (
        <div className="-mx-[var(--pad)] -mb-[var(--padb)] px-[var(--pad)] py-3.5 flex items-center justify-between gap-6 text-[9.5px]" style={{ backgroundColor: ink, color: mix(onInk, ink, 0.25) }}>
          {renderAddress({ color: mix(onInk, ink, 0.25) })}
          {renderIdsInline({ color: mix(onInk, ink, 0.25), sep: "  ·  ", className: "text-right shrink-0" })}
        </div>
      );
      break;

    case "sidebar":
      contentPadLeft = padX + 150;
      decor = (
        <>
          <div className="absolute inset-y-0 left-0 w-[14px]" style={{ backgroundColor: primary }} />
          <div className="absolute inset-y-0 left-[14px] w-[4px]" style={{ backgroundColor: secondary }} />
          <aside className="absolute left-[38px] w-[150px] text-[9.5px] leading-[1.6] space-y-4" style={{ top: compact ? 120 : 150, color: "#4a525a" }}>
            {lh.registeredAddress && (
              <div>
                <p className="uppercase tracking-[0.14em] text-[8.5px] font-semibold mb-1" style={{ color: accentText }}>Registered office</p>
                <p>{lh.registeredAddress}</p>
              </div>
            )}
            {design.corporateAddress && (
              <div>
                <p className="uppercase tracking-[0.14em] text-[8.5px] font-semibold mb-1" style={{ color: accentText }}>Corporate office</p>
                <p>{design.corporateAddress}</p>
              </div>
            )}
            {contactLines.length > 0 && (
              <div>
                <p className="uppercase tracking-[0.14em] text-[8.5px] font-semibold mb-1" style={{ color: accentText }}>Contact</p>
                {contactLines.map((c) => (
                  <p key={c} className="break-all">{c}</p>
                ))}
              </div>
            )}
            {ids.length > 0 && (
              <div>
                <p className="uppercase tracking-[0.14em] text-[8.5px] font-semibold mb-1" style={{ color: accentText }}>Registration</p>
                {ids.map((r) => (
                  <p key={r.key} style={{ fontFamily: "var(--font-mono)" }}>
                    <span className="opacity-60">{r.label}</span> {r.value}
                  </p>
                ))}
              </div>
            )}
          </aside>
        </>
      );
      header = (
        <header className="flex items-center gap-4 pb-5 -ml-[150px]" style={{ borderBottom: `1px solid ${mix(primary, "#ffffff", 0.75)}` }}>
          {renderLogo({})}
          <div>
            {renderName({ size: 22 })}
            {renderTagline({ className: "mt-0.5" })}
            {renderFormer({})}
          </div>
        </header>
      );
      footer = <div className="text-[9.5px] text-[#6b7178]">{lh.footerNote || lh.companyName}</div>;
      break;

    case "monogram":
      header = (
        <header className="flex items-start justify-between gap-6 pb-6">
          <div className="pt-1">
            {renderName({ size: 15, upper: true })}
            <div className="mt-2.5 h-[2px] w-10" style={{ backgroundColor: primary }} />
            {renderTagline({ color: "#6b7178", className: "mt-2.5 italic" })}
            {renderFormer({})}
          </div>
          {lh.logoDataUrl ? (
            renderLogo({ size: Math.round(logoPx * 1.5) })
          ) : (
            <span className="leading-none" style={{ ...headingStyle, color: primary, fontSize: 64 }}>
              {initials}
            </span>
          )}
        </header>
      );
      footer = (
        <div className="text-center space-y-1 pt-3" style={{ borderTop: `1px solid ${mix(primary, "#ffffff", 0.7)}` }}>
          <p className="text-[9.5px] text-[#4a525a]">{[lh.registeredAddress, ...contactLines].filter(Boolean).join("   ·   ")}</p>
          {renderIdsInline({})}
        </div>
      );
      break;

    case "ribbon":
      decor = (
        <>
          <svg aria-hidden="true" className="absolute top-0 right-0" width="260" height="120" viewBox="0 0 260 120">
            <polygon points="70,0 260,0 260,70" fill={secondary} />
            <polygon points="130,0 260,0 260,120" fill={primary} opacity="0.92" />
          </svg>
          <svg aria-hidden="true" className="absolute bottom-0 left-0" width="220" height="80" viewBox="0 0 220 80">
            <polygon points="0,10 0,80 220,80" fill={primary} />
            <polygon points="0,45 0,80 120,80" fill={secondary} />
          </svg>
        </>
      );
      header = (
        <header className="pb-5 pr-40">
          <div className="flex items-center gap-3.5">
            {renderLogo({})}
            <div>
              {renderName({ size: 22 })}
              {renderTagline({ className: "mt-0.5" })}
              {renderFormer({})}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[10px] text-[#4a525a]">
            {contactLines.map((c) => (
              <span key={c} className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: primary }} />
                {c}
              </span>
            ))}
          </div>
        </header>
      );
      footer = (
        <div className="pl-48 text-right space-y-0.5">
          {renderAddress({ className: "text-right" })}
          {renderIdsInline({})}
        </div>
      );
      break;

    case "wave": {
      const onWave = readableOn(primary);
      decor = (
        <svg aria-hidden="true" className="absolute top-0 left-0 w-full" height="172" viewBox="0 0 800 172" preserveAspectRatio="none">
          <path d="M0,0 H800 V128 C640,172 470,104 300,134 C180,154 80,152 0,138 Z" fill={secondary} opacity="0.55" />
          <path d="M0,0 H800 V110 C650,150 480,92 310,120 C190,140 90,138 0,124 Z" fill={primary} />
        </svg>
      );
      header = (
        <header className="relative pb-12 flex items-start justify-between gap-6" style={{ minHeight: 132 }}>
          <div className="flex items-center gap-3.5 -mt-2">
            {renderLogo({ chip: true, tone: "light", size: Math.round(logoPx * 0.8) })}
            <div>
              {renderName({ size: 20, color: onWave })}
              {renderTagline({ color: mix(onWave, primary, 0.2), className: "mt-0.5" })}
            </div>
          </div>
          <div className="-mt-2">
            {renderContactStack({ color: mix(onWave, primary, 0.12), align: "right" })}
          </div>
        </header>
      );
      footer = (
        <div className="relative">
          <svg
            aria-hidden="true"
            className="absolute"
            style={{ bottom: "calc(-1 * var(--padb))", left: "calc(-1 * var(--pad))", width: "calc(100% + 2 * var(--pad))" }}
            height="46"
            viewBox="0 0 800 46"
            preserveAspectRatio="none"
          >
            <path d="M0,46 V22 C160,0 330,40 500,20 C620,6 720,14 800,24 V46 Z" fill={tint} />
            <path d="M0,46 V34 C180,18 340,46 520,32 C640,22 730,28 800,34 V46 Z" fill={primary} opacity="0.85" />
          </svg>
          <div className="relative flex items-end justify-between gap-6 pb-8">
            {renderAddress({})}
            {renderIdsInline({ className: "text-right", sep: "  ·  " })}
          </div>
        </div>
      );
      break;
    }

    case "statutory":
      header = (
        <header className="pb-4">
          <div className="flex items-center gap-4">
            {renderLogo({})}
            <div className="min-w-0">
              {renderName({ size: 20, upper: true })}
              {renderTagline({ color: "#5b636b", className: "mt-0.5" })}
              {renderFormer({})}
            </div>
          </div>
          {ids.length > 0 && (
            <table className="mt-4 w-full border-collapse text-[9.5px]" style={{ borderTop: `2px solid ${primary}` }}>
              <tbody>
                <tr>
                  {ids.map((r) => (
                    <td key={r.key} className="py-1.5 pr-3 align-top" style={{ borderBottom: "1px solid rgba(0,0,0,0.12)" }}>
                      <span className="block uppercase tracking-[0.12em] text-[8px] font-semibold" style={{ color: accentText }}>
                        {r.label}
                      </span>
                      <span style={{ fontFamily: "var(--font-mono)", color: "#2a3138" }}>{r.value}</span>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          )}
          <div className="mt-2 flex justify-between gap-6">
            {renderAddress({ label: true })}
            {renderContactStack({ align: "right" })}
          </div>
        </header>
      );
      footer = plainFooter(mix(primary, "#ffffff", 0.6));
      break;

    case "split": {
      decor = null;
      header = (
        <header className="-mx-[var(--pad)] -mt-[var(--padt)] grid grid-cols-[38%_1fr] mb-2">
          <div className="px-[var(--pad)] py-7 flex flex-col justify-center gap-3" style={{ backgroundColor: primary, color: onPrimary }}>
            {renderLogo({ chip: true, tone: "light", size: Math.round(logoPx * 0.85) })}
            {renderName({ size: 18, color: onPrimary })}
          </div>
          <div className="px-8 py-7 flex flex-col justify-center gap-2" style={{ backgroundColor: tint }}>
            {renderTagline({ color: accentText, className: "font-medium" })}
            {renderAddress({})}
            <p className="text-[10px] text-[#4a525a]">{contactLines.join("  ·  ")}</p>
            {renderIdsInline({})}
          </div>
        </header>
      );
      footer = (
        <div className="-mx-[var(--pad)] -mb-[var(--padb)] flex">
          <div className="h-2 flex-[38]" style={{ backgroundColor: primary }} />
          <div className="h-2 flex-[62]" style={{ backgroundColor: secondary }} />
        </div>
      );
      break;
    }

    case "letterpress":
      decor = (
        <div className="absolute inset-[18px] pointer-events-none" style={{ border: `1.5px solid ${primary}` }}>
          <div className="absolute inset-[4px]" style={{ border: `0.75px solid ${primary}` }} />
        </div>
      );
      header = (
        <header className="text-center pt-3 pb-5">
          <div className="flex justify-center mb-3">
            {renderLogo({ size: Math.round(logoPx * 0.9) })}
          </div>
          {renderName({ size: 24 })}
          <div className="flex items-center justify-center gap-3 mt-2" style={{ color: primary }}>
            <span className="h-px w-14" style={{ backgroundColor: primary }} />
            <span className="text-[8px]">◆</span>
            <span className="h-px w-14" style={{ backgroundColor: primary }} />
          </div>
          {renderTagline({ color: "#5b636b", className: "mt-2 italic" })}
          {renderFormer({})}
        </header>
      );
      footer = (
        <div className="text-center space-y-1 pb-3">
          <p className="text-[9.5px] text-[#4a525a]">{[lh.registeredAddress, ...contactLines].filter(Boolean).join("   ·   ")}</p>
          {renderIdsInline({})}
        </div>
      );
      break;

    case "geometric":
      decor = (
        <svg aria-hidden="true" className="absolute top-0 right-0" width="240" height="190" viewBox="0 0 240 190">
          <circle cx="190" cy="40" r="105" fill={primary} />
          <rect x="70" y="96" width="62" height="62" fill={secondary} transform="rotate(12 101 127)" />
          <circle cx="58" cy="60" r="9" fill={ink} />
        </svg>
      );
      header = (
        <header className="pb-6 pr-48">
          {renderLogo({})}
          {renderName({ size: 26, className: "mt-4" })}
          {renderTagline({ className: "mt-1" })}
          {renderFormer({})}
        </header>
      );
      footer = (
        <div className="space-y-2.5">
          <div className="flex gap-1.5">
            <span className="h-1.5 w-10" style={{ backgroundColor: primary }} />
            <span className="h-1.5 w-5" style={{ backgroundColor: secondary }} />
            <span className="h-1.5 w-2.5" style={{ backgroundColor: ink }} />
          </div>
          <div className="flex items-end justify-between gap-6">
            <div>
              {renderAddress({})}
              <p className="text-[10px] text-[#4a525a]">{contactLines.join("  ·  ")}</p>
            </div>
            {renderIdsStack({})}
          </div>
        </div>
      );
      break;

    case "footerled":
      header = (
        <header className="flex items-center justify-between gap-6 pb-4">
          <div className="flex items-center gap-3">
            {renderLogo({})}
            {renderName({ size: 17 })}
          </div>
          {renderTagline({ color: "#6b7178", className: "text-right max-w-[45%]" })}
        </header>
      );
      footer = (
        <div className="-mx-[var(--pad)] -mb-[var(--padb)] px-[var(--pad)] pt-4 pb-5 grid grid-cols-3 gap-6 text-[9.5px]" style={{ backgroundColor: tint, borderTop: `3px solid ${primary}`, color: "#4a525a" }}>
          <div>
            <p className="uppercase tracking-[0.14em] text-[8px] font-semibold mb-1" style={{ color: accentText }}>Registered office</p>
            <p className="leading-[1.55]">{lh.registeredAddress}</p>
            {design.corporateAddress && <p className="leading-[1.55] mt-1">Corp.: {design.corporateAddress}</p>}
          </div>
          <div>
            <p className="uppercase tracking-[0.14em] text-[8px] font-semibold mb-1" style={{ color: accentText }}>Contact</p>
            {contactLines.map((c) => (
              <p key={c} className="leading-[1.55]">{c}</p>
            ))}
          </div>
          <div>
            <p className="uppercase tracking-[0.14em] text-[8px] font-semibold mb-1" style={{ color: accentText }}>Registration</p>
            {renderIdsStack({})}
          </div>
        </div>
      );
      break;

    case "corner":
      decor = <div className="absolute top-0 left-0 w-[14px] h-[150px]" style={{ backgroundColor: primary }} />;
      header = (
        <header className="flex items-start justify-between gap-6 pb-5">
          <div className="flex items-center gap-4">
            <span className="rounded-2xl p-2.5" style={{ backgroundColor: tint }}>
              {renderLogo({})}
            </span>
            <div>
              {renderName({ size: 21 })}
              {renderTagline({ className: "mt-0.5" })}
              {renderFormer({})}
            </div>
          </div>
          {renderContactStack({ align: "right" })}
        </header>
      );
      footer = (
        <div className="-mx-[var(--pad)] -mb-[var(--padb)] px-[var(--pad)] py-3 flex items-center justify-between gap-6 text-[9.5px]" style={{ backgroundColor: primary, color: onPrimary }}>
          {renderAddress({ color: onPrimary })}
          {renderIdsInline({ color: onPrimary, sep: "  ·  ", className: "text-right shrink-0 opacity-90" })}
        </div>
      );
      break;

    case "emblem": {
      // Large logo on the left, the name in bold capitals in the brand colour, and a brand rule that runs to the page edge.
      const emblemLogo = Math.round(logoPx * 1.9);
      const emblemAddress = lh.registeredAddress || design.corporateAddress;
      const iconLine = (items: Array<{ icon: ContactIcon; text: string }>) =>
        items.length ? (
          <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            {items.map((it) => (
              <span key={it.icon} className="inline-flex items-center gap-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={contactIconDataUrl(it.icon, accentText)} alt="" className="h-[13px] w-[13px] shrink-0" />
                <span>{it.text}</span>
              </span>
            ))}
          </p>
        ) : null;
      header = (
        <header className="flex items-center gap-4 pb-6">
          {renderLogo({ size: emblemLogo })}
          <div className="min-w-0 flex-1 -mr-[var(--pad)]">
            <div className="pb-2 pr-[var(--pad)]" style={{ borderBottom: `2.5px solid ${primary}` }}>
              {renderName({ size: emblemNameSize(lh.companyName), color: accentText, upper: true, weight: 800 })}
            </div>
            {(lh.tagline || design.formerName) && (
              <div className="pt-1.5 pr-[var(--pad)]">
                {renderTagline({ color: "#5b636b" })}
                {renderFormer({})}
              </div>
            )}
          </div>
        </header>
      );
      footer = (
        <div className="-mx-[var(--pad)] -mb-[calc(var(--padb)-10px)] px-[var(--pad)] pt-2.5 text-[10px] leading-[1.5] font-semibold text-center space-y-1" style={{ borderTop: `2.5px solid ${primary}`, color: "#4a525a" }}>
          {iconLine(emblemAddress ? [{ icon: "address", text: emblemAddress }] : [])}
          {design.corporateAddress && lh.registeredAddress && <p className="font-medium">Corp. Office: {design.corporateAddress}</p>}
          {iconLine([lh.email && { icon: "email" as const, text: lh.email }, web && { icon: "web" as const, text: web }].filter(Boolean) as Array<{ icon: ContactIcon; text: string }>)}
          {iconLine(lh.phone ? [{ icon: "phone", text: lh.phone }] : [])}
          {renderIdsInline({ color: "#6b7178", sep: "  ·  ", className: "font-normal pt-0.5" })}
        </div>
      );
      break;
    }

    case "crest":
      header = (
        <header className="text-center pb-5">
          <div className="flex justify-center mb-3">{renderLogo({ size: Math.round(logoPx * 1.6) })}</div>
          {renderName({ size: 22, upper: true })}
          <div className="flex items-center justify-center gap-3 mt-2.5">
            <span className="h-px w-16" style={{ backgroundColor: primary }} />
            {lh.tagline ? renderTagline({ color: "#5b636b", className: "uppercase tracking-[0.16em] text-[9px]" }) : <span className="h-1.5 w-1.5 rotate-45" style={{ backgroundColor: primary }} />}
            <span className="h-px w-16" style={{ backgroundColor: primary }} />
          </div>
          {renderFormer({})}
        </header>
      );
      footer = (
        <div className="text-center space-y-1 pt-3" style={{ borderTop: `1px solid ${mix(primary, "#ffffff", 0.55)}` }}>
          {renderAddress({ className: "text-center" })}
          <p className="text-[9.5px] text-[#4a525a]">{contactLines.join("   ·   ")}</p>
          {renderIdsInline({ sep: "  ·  " })}
        </div>
      );
      break;

    case "banner": {
      const onBanner = readableOn(primary);
      header = (
        <header className="-mx-[var(--pad)] -mt-[var(--padt)] mb-2">
          <div className="px-[var(--pad)] py-6 flex items-center gap-4" style={{ backgroundColor: primary, color: onBanner }}>
            {renderLogo({ chip: true, tone: "light", size: Math.round(logoPx * 0.85) })}
            <div className="min-w-0">
              {renderName({ size: 22, color: onBanner })}
              {renderTagline({ color: mix(onBanner, primary, 0.2), className: "mt-0.5" })}
              {renderFormer({ color: mix(onBanner, primary, 0.3) })}
            </div>
          </div>
          <div className="px-[var(--pad)] py-2 flex flex-wrap justify-between gap-x-6 gap-y-1 text-[10px]" style={{ backgroundColor: tint, color: "#3a424a" }}>
            {contactLines.map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
        </header>
      );
      footer = (
        <div className="flex items-end justify-between gap-6 pt-3" style={{ borderTop: `2px solid ${primary}` }}>
          {renderAddress({})}
          {renderIdsStack({})}
        </div>
      );
      break;
    }

    case "ledger":
      decor = <div className="absolute inset-y-0 left-[34px] w-px" style={{ backgroundColor: secondary, opacity: 0.8 }} />;
      header = (
        <header className="pb-4">
          <div className="flex items-start justify-between gap-6">
            <div className="flex items-center gap-3.5 min-w-0">
              {renderLogo({})}
              <div className="min-w-0">
                {renderName({ size: 21 })}
                {renderTagline({ className: "mt-0.5" })}
                {renderFormer({})}
              </div>
            </div>
            <div className="text-right shrink-0">{renderIdsStack({})}</div>
          </div>
          <div className="mt-4 space-y-[3px]">
            <div className="h-px" style={{ backgroundColor: primary }} />
            <div className="h-px" style={{ backgroundColor: mix(primary, "#ffffff", 0.6) }} />
          </div>
        </header>
      );
      footer = (
        <div className="grid grid-cols-2 gap-6 text-[9.5px] text-[#4a525a]">
          <div className="pt-2" style={{ borderTop: `1px solid ${mix(primary, "#ffffff", 0.6)}` }}>
            {renderAddress({ label: true })}
          </div>
          <div className="pt-2 text-right" style={{ borderTop: `1px solid ${mix(primary, "#ffffff", 0.6)}` }}>
            {contactLines.map((c) => (
              <p key={c} className="leading-[1.55]">{c}</p>
            ))}
          </div>
          <div className="col-span-2 -mt-3">{renderIdsInline({ color: "#6b7178", sep: "  ·  " })}</div>
        </div>
      );
      break;

    case "rail":
      contentPadRight = padX + 140;
      decor = (
        <aside
          className="absolute inset-y-0 right-0 w-[170px] px-5 text-[9.5px] leading-[1.6] space-y-4"
          style={{ backgroundColor: tint, borderLeft: `3px solid ${primary}`, paddingTop: compact ? 110 : 140, color: "#3a424a" }}
        >
          {contactLines.length > 0 && (
            <div>
              <p className="font-semibold mb-1" style={{ color: accentText }}>Contact</p>
              {contactLines.map((c) => (
                <p key={c} className="break-all">{c}</p>
              ))}
            </div>
          )}
          {lh.registeredAddress && (
            <div>
              <p className="font-semibold mb-1" style={{ color: accentText }}>Registered office</p>
              <p>{lh.registeredAddress}</p>
            </div>
          )}
          {design.corporateAddress && (
            <div>
              <p className="font-semibold mb-1" style={{ color: accentText }}>Corporate office</p>
              <p>{design.corporateAddress}</p>
            </div>
          )}
          {ids.length > 0 && (
            <div>
              <p className="font-semibold mb-1" style={{ color: accentText }}>Registration</p>
              {ids.map((r) => (
                <p key={r.key} className="break-all" style={{ fontFamily: "var(--font-mono)" }}>
                  <span className="opacity-60">{r.label}</span> {r.value}
                </p>
              ))}
            </div>
          )}
        </aside>
      );
      header = (
        <header className="flex items-center gap-4 pb-5" style={{ borderBottom: `1px solid ${mix(primary, "#ffffff", 0.7)}` }}>
          {renderLogo({})}
          <div className="min-w-0">
            {renderName({ size: 22 })}
            {renderTagline({ className: "mt-0.5" })}
            {renderFormer({})}
          </div>
        </header>
      );
      footer = <div className="text-[9.5px] text-[#6b7178]">{lh.footerNote || lh.companyName}</div>;
      break;

    case "duotone":
      decor = (
        <div className="absolute top-0 inset-x-0 flex h-[10px]">
          <span className="flex-[7]" style={{ backgroundColor: primary }} />
          <span className="flex-[3]" style={{ backgroundColor: secondary }} />
        </div>
      );
      header = (
        <header className="grid grid-cols-[1fr_auto] gap-6 pb-5" style={{ borderBottom: `1px solid ${mix(primary, "#ffffff", 0.7)}` }}>
          <div className="flex items-center gap-3.5 min-w-0">
            {renderLogo({})}
            <div className="min-w-0">
              {renderName({ size: 21 })}
              {renderTagline({ className: "mt-0.5" })}
              {renderFormer({})}
            </div>
          </div>
          {renderContactStack({ align: "right" })}
        </header>
      );
      footer = (
        <div className="space-y-2">
          <div className="flex h-[3px]">
            <span className="flex-[7]" style={{ backgroundColor: primary }} />
            <span className="flex-[3]" style={{ backgroundColor: secondary }} />
          </div>
          <div className="flex items-start justify-between gap-6">
            {renderAddress({ label: true })}
            {renderIdsStack({})}
          </div>
        </div>
      );
      break;

    case "formal": {
      const side = Math.round(logoPx * 1.1);
      header = (
        <header className="pb-3">
          <div className="flex items-center gap-4">
            <div className="shrink-0" style={{ width: side }}>{renderLogo({ size: side })}</div>
            <div className="flex-1 min-w-0 text-center">
              {renderName({ size: 22, upper: true, weight: 700 })}
              {renderTagline({ color: "#5b636b", className: "mt-0.5 italic" })}
              {renderFormer({})}
              {lh.registeredAddress && (
                <p className="mt-1.5 text-[10px] text-[#3a424a]">
                  <span className="font-semibold">Regd. Office: </span>
                  {lh.registeredAddress}
                </p>
              )}
              {design.corporateAddress && (
                <p className="text-[10px] text-[#3a424a]">
                  <span className="font-semibold">Corp. Office: </span>
                  {design.corporateAddress}
                </p>
              )}
              {renderIdsInline({ color: "#3a424a", sep: "  |  ", className: "mt-0.5" })}
              {contactLines.length > 0 && <p className="text-[10px] text-[#3a424a] mt-0.5">{contactLines.join("  |  ")}</p>}
            </div>
            <div className="shrink-0" style={{ width: side }} />
          </div>
          <div className="mt-3" style={{ height: 4, borderTop: `2px solid ${primary}`, borderBottom: `1px solid ${primary}` }} />
        </header>
      );
      footer = (
        <div className="text-center text-[9.5px] text-[#4a525a] pt-2 space-y-0.5" style={{ borderTop: `1px solid ${primary}` }}>
          <p>{[lh.registeredAddress, ...contactLines].filter(Boolean).join("   ·   ")}</p>
          {lh.footerNote && <p className="text-[#6b7178]">{lh.footerNote}</p>}
        </div>
      );
      break;
    }

    default:
      /* executive */
      decor = <div className="absolute top-0 inset-x-0 h-[6px]" style={{ backgroundColor: primary }} />;
      header = (
        <header className="flex items-start justify-between gap-6 pb-5" style={{ borderBottom: "1px solid rgba(0,0,0,0.1)" }}>
          <div className="flex items-start gap-3.5 min-w-0">
            {renderLogo({})}
            <div className="min-w-0">
              {renderName({ size: 21 })}
              {renderTagline({ className: "mt-0.5 font-medium" })}
              {renderFormer({})}
              {renderAddress({ className: "mt-1.5 max-w-[340px]" })}
            </div>
          </div>
          <div className="text-right shrink-0">
            {renderContactStack({ align: "right" })}
            {ids.length > 0 && (
              <div className="mt-1.5 pt-1.5 flex justify-end" style={{ borderTop: "1px solid rgba(0,0,0,0.08)" }}>
                <div className="text-right">
                  {renderIdsStack({})}
                </div>
              </div>
            )}
          </div>
        </header>
      );
      footer = plainFooter();
  }

  /* --------------------------- Signature & seal --------------------------- */
  const signers = resolveSigners(design, lh, signatoryId);
  const signer = signers[0]!;
  const sealPlace = design.sealPlace ?? DEFAULT_PLACEMENT;
  const markPlace = design.markPlace ?? DEFAULT_PLACEMENT;
  // Nudge, turn and resize without moving anything else on the page.
  const placed = (p: Placement, node: ReactNode, key?: string) => (
    <div
      key={key}
      className="shrink-0 relative z-20"
      data-lh-placed={key}
      style={{ transform: p.x || p.y || p.rotate ? `translate(${p.x}px, ${p.y}px) rotate(${p.rotate}deg)` : undefined, transformOrigin: "center" }}
    >
      {node}
    </div>
  );
  const sealBase = design.sealStyle === "stamp" ? 78 : design.sealStyle === "oval" ? 84 : 96;
  const seal = (
    <CompanySeal
      {...sealPropsFromDesign(design, lh)}
      style={design.sealStyle}
      size={Math.round((sealBase * sealPlace.scale) / 100)}
      realistic
      className="opacity-[0.88] mix-blend-multiply"
    />
  );
  const mark = resolveMark(design);
  const markDate = design.markDate ? new Date().toLocaleDateString(isUs ? "en-US" : "en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "";
  const markEl = mark ? (
    <OfficeStamp
      label={mark.label}
      sub={mark.sub}
      shape={mark.shape}
      color={mark.color}
      companyName={lh.companyName}
      date={markDate}
      role={design.sealRole === "Authorised Signatory" ? undefined : design.sealRole}
      height={Math.round(((mark.shape === "word" ? 46 : 96) * markPlace.scale) / 100)}
      realistic
      className="opacity-[0.86] mix-blend-multiply"
    />
  ) : null;
  const markInRow = markEl && mark?.shape !== "word";
  const place = design.signPlace || placeFromAddress(lh.registeredAddress);

  // One signature block: "For <company>", the signature image at the person's size, name, role, date and place.
  const signBlock = (signerName: string, signerTitle: string, match: Signatory | null, key?: string) => {
    const k = (match?.scale ?? 100) / 100;
    const imageUrl = match?.signatureDataUrl ?? null;
    return (
      <div key={key} className="relative" data-lh-sign="">
        {design.showSeal && design.sealStyle === "stamp" ? null : <p className="text-[10.5px] text-[#3a424a]">For {lh.companyName}</p>}
        <div className="flex items-end" style={{ height: Math.round(54 * k) }}>
          {imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt={`Signature of ${signerName}`}
              className="object-contain mix-blend-multiply"
              style={{ maxHeight: Math.round(50 * k), maxWidth: Math.round(180 * k) }}
            />
          )}
        </div>
        <div className="w-44 border-t border-black/30 pt-1">
          <p className="text-[11px] font-semibold" style={{ color: ink }}>{signerName || "Authorised Signatory"}</p>
          <p className="text-[10px] text-[#5b636b]">{signerTitle || "Director"}</p>
          {design.signShowDate && <p className="text-[10px] text-[#5b636b] mt-0.5">Date: ____________</p>}
          {design.signShowPlace && <p className="text-[10px] text-[#5b636b]">Place: {place || "____________"}</p>}
        </div>
      </div>
    );
  };
  const justify = { left: "justify-start", spread: "justify-between", right: "justify-end" }[design.signAlign ?? "left"];

  // Draws the saved signature of whichever signatory matches the name (inline signatures in templates).
  const signatureFor = (signerName: string, signerTitle: string) => {
    const key = signerName.trim().toLowerCase();
    const match = (design.signatories ?? []).find((s) => s.name.trim().toLowerCase() === key) ?? (key === signer.name.trim().toLowerCase() ? signer : null);
    return (
      <div className={`flex flex-wrap items-end gap-6 mt-8 ${justify}`}>
        {signBlock(signerName, signerTitle, match)}
        {design.showSeal && placed(sealPlace, <div className="-mb-2">{seal}</div>, "seal")}
        {markInRow && placed(markPlace, <div className="-mb-1">{markEl}</div>, "mark")}
      </div>
    );
  };
  const signature = design.showSignatory ? (
    <div data-lh-signrow="" className={`flex flex-wrap items-end gap-x-8 gap-y-6 mt-8 ${justify}`}>
      {signers.map((sg, i) => signBlock(sg.name, sg.title, sg, `${sg.id}-${i}`))}
      {design.showSeal && placed(sealPlace, <div className="-mb-2">{seal}</div>, "seal")}
      {markInRow && placed(markPlace, <div className="-mb-1">{markEl}</div>, "mark")}
    </div>
  ) : design.showSeal || markInRow ? (
    <div data-lh-signrow="" className={`mt-8 flex flex-wrap items-end gap-6 ${justify}`}>
      {design.showSeal && placed(sealPlace, seal, "seal")}
      {markInRow && placed(markPlace, markEl, "mark")}
    </div>
  ) : null;

  const padT = compact ? 28 : 44;
  const padB = compact ? 22 : 32;

  return (
    <FitToWidth pageWidth={design.paper === "Letter" ? 816 : 794}>
    <article
      className={`print-document letterhead-page relative bg-white text-[#1c2228] overflow-clip flex flex-col rounded-[6px] shadow-[0_1px_2px_rgba(0,0,0,0.06),0_24px_60px_-28px_rgba(15,27,22,0.4)] ${LETTERHEAD_FONT_VARS} ${className}`}
      style={{ ...vars, ["--pad" as string]: `${padX}px`, ["--padt" as string]: `${padT}px`, ["--padb" as string]: `${padB}px` }}
      data-template={style}
    >
      {decor}

      {lh.watermarkEnabled && design.watermarkStyle === "centred" && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex flex-col items-center justify-center z-0 overflow-hidden"
          style={{ opacity: wmOpacity }}
        >
          {lh.logoDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={lh.logoDataUrl} alt="" className="object-contain" style={{ width: `${design.watermarkScale}%`, aspectRatio: "1 / 1" }} />
          ) : (
            <span
              className="rounded-[22%] flex items-center justify-center font-bold"
              style={{ width: `${design.watermarkScale * 0.8}%`, aspectRatio: "1 / 1", fontSize: "clamp(40px, 9vw, 120px)", backgroundColor: primary, color: onPrimary }}
            >
              {initials}
            </span>
          )}
          {lh.watermarkText && (
            <p className="mt-4 text-2xl font-bold uppercase tracking-[0.28em] text-center whitespace-nowrap" style={{ color: primary }}>
              {lh.watermarkText}
            </p>
          )}
        </div>
      )}

      {lh.watermarkEnabled && design.watermarkStyle !== "centred" && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex flex-col items-center justify-center z-0 overflow-hidden"
          style={{ opacity: wmOpacity }}
        >
          <div className="flex flex-col items-center justify-center -rotate-[24deg]">
            {lh.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lh.logoDataUrl} alt="" className="h-52 w-52 object-contain grayscale" />
            ) : (
              <span className="h-44 w-44 rounded-[22%] flex items-center justify-center font-bold text-6xl" style={{ backgroundColor: primary, color: onPrimary }}>
                {initials}
              </span>
            )}
            {(lh.watermarkText || lh.companyName) && (
              <p className="mt-4 text-2xl font-bold uppercase tracking-[0.28em] text-center whitespace-nowrap" style={{ color: primary }}>
                {lh.watermarkText || lh.companyName}
              </p>
            )}
          </div>
        </div>
      )}

      <div
        className="relative z-10 flex-1 flex flex-col"
        style={{ paddingTop: padT, paddingBottom: padB, paddingLeft: contentPadLeft, paddingRight: contentPadRight, ["--pad" as string]: `${contentPadLeft}px` }}
      >
        {header}

        {!blank && (
          <div className="flex-1 relative">
            {markEl && !markInRow && (
              <div className={`absolute right-0 ${documentTitle ? "top-12" : "top-1"} z-10 pointer-events-none`}>
                {placed(markPlace, markEl, "mark")}
              </div>
            )}
            {documentTitle && (
              <div className="mt-6 mb-4 flex flex-wrap items-baseline justify-between gap-2 pb-2" style={{ borderBottom: `1px dashed ${mix(primary, "#ffffff", 0.55)}` }}>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: accentText }}>
                  {documentTitle}
                </h3>
                <span className="text-[9.5px] text-[#6b7178]" style={{ fontFamily: "var(--font-mono)" }}>
                  {documentSubtitle ? `${documentSubtitle} · ` : ""}
                  {design.paper === "Letter" ? "US LETTER" : "A4"}
                </span>
              </div>
            )}
            <div className={`${documentTitle ? "" : "mt-6"} text-[12px] leading-[1.75] text-[#1f262d] whitespace-pre-wrap`}>
              {renderBody ? renderBody(design.showSignatory ? signatureFor : (n, t) => <TextSignature name={n} title={t} company={lh.companyName} />) : bodyText}
            </div>
            {renderBody ? null : signature}
            {executionSeal && (
              <div className="mt-5 rounded-md px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10px]" style={{ backgroundColor: tint, border: `1px solid ${mix(primary, "#ffffff", 0.7)}`, color: accentText }}>
                <span className="font-semibold">✓ Digitally executed and recorded in the audit ledger</span>
                <span style={{ fontFamily: "var(--font-mono)" }}>SEAL {executionSeal}</span>
              </div>
            )}
          </div>
        )}
        {blank && <div className="flex-1" />}

        <footer className="mt-8" style={{ ["--pad" as string]: `${contentPadLeft}px` }}>
          {footer}
        </footer>
      </div>
    </article>
    </FitToWidth>
  );
}

function TextSignature({ name, title, company }: { name: string; title: string; company: string }) {
  return (
    <div className="mt-6">
      <p className="text-[10.5px] text-[#3a424a]">For {company}</p>
      <div className="h-[40px]" />
      <div className="w-44 border-t border-black/30 pt-1">
        <p className="text-[11px] font-semibold">{name || "Authorised Signatory"}</p>
        <p className="text-[10px] text-[#5b636b]">{title || "Director"}</p>
      </div>
    </div>
  );
}
