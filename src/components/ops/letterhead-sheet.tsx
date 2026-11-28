"use client";

import type { CompanyLetterhead } from "@/lib/ops/store";

interface LetterheadSheetProps {
  letterhead: CompanyLetterhead;
  documentTitle?: string;
  documentSubtitle?: string;
  bodyText: string;
  compact?: boolean;
  executionSeal?: string | null;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\b(private|limited|pvt|ltd|llp|inc|corp|corporation)\b/gi, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const [first, second] = parts;
  if (!first) return "CO";
  if (!second) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
}

export function LetterheadSheet({
  letterhead,
  documentTitle,
  documentSubtitle,
  bodyText,
  compact = false,
  executionSeal = null,
}: LetterheadSheetProps) {
  const accent = letterhead.accentColor || "#047857";
  const style = letterhead.templateStyle || "executive";
  const initials = getInitials(letterhead.companyName);
  const isUs = letterhead.jurisdiction === "US";
  const regLabel1 = isUs ? "DE File #" : "CIN";
  const regLabel2 = isUs ? "EIN" : "GSTIN";
  const wmOpacity = Math.max(0.03, Math.min(0.18, letterhead.watermarkOpacity ?? 0.06));

  const logoElement = letterhead.logoDataUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={letterhead.logoDataUrl}
      alt={letterhead.companyName}
      className="h-12 w-12 object-contain rounded-lg bg-white shrink-0"
    />
  ) : (
    <div
      className="h-11 w-11 rounded-lg flex items-center justify-center text-white font-semibold text-sm tracking-tight shrink-0 shadow-2xs"
      style={{ backgroundColor: accent }}
    >
      {initials}
    </div>
  );

  return (
    <article
      className={`print-document relative bg-white text-[#0f1b16] rounded-xl border border-black/[0.09] shadow-[0_14px_40px_-24px_rgba(15,27,22,0.28)] overflow-hidden flex flex-col justify-between ${
        compact ? "min-h-[540px]" : "min-h-[780px]"
      }`}
    >
      {/* Logo + Brand Watermark Layer (Prints cleanly onto PDF!) */}
      {letterhead.watermarkEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex flex-col items-center justify-center z-0 overflow-hidden"
          style={{ opacity: wmOpacity }}
        >
          <div className="flex flex-col items-center justify-center -rotate-24 scale-110">
            {letterhead.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={letterhead.logoDataUrl}
                alt=""
                className="h-52 w-52 object-contain grayscale"
              />
            ) : (
              <div
                className="h-44 w-44 rounded-3xl flex items-center justify-center text-white font-bold text-6xl tracking-tighter"
                style={{ backgroundColor: accent }}
              >
                {initials}
              </div>
            )}
            {(letterhead.watermarkText || letterhead.companyName) && (
              <p
                className="mt-4 text-2xl sm:text-3xl font-bold uppercase tracking-[0.28em] text-center whitespace-nowrap"
                style={{ color: accent }}
              >
                {letterhead.watermarkText || letterhead.companyName}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Top Architectural Accent Bar */}
      {style === "executive" && <div className="relative z-10 h-2 w-full" style={{ backgroundColor: accent }} />}
      {style === "modern" && (
        <div
          className="relative z-10 h-1.5 w-full"
          style={{ background: `linear-gradient(90deg, ${accent} 0%, #0f1b16 100%)` }}
        />
      )}

      {/* Main Content */}
      <div className={`relative z-10 ${compact ? "px-6 pt-6 pb-4" : "px-8 sm:px-10 pt-8 pb-6"}`}>
        {style === "classic" ? (
          <header className="text-center border-b-2 pb-5" style={{ borderColor: accent }}>
            <div className="flex justify-center mb-3">{logoElement}</div>
            <h2
              className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0f1b16]"
              style={{ fontFamily: "var(--font-serif)" }}
            >
              {letterhead.companyName}
            </h2>
            {letterhead.tagline && (
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#47524d] mt-1">
                {letterhead.tagline}
              </p>
            )}
            <p className="text-[10.5px] text-[#52525b] mt-2.5 leading-relaxed">
              {[letterhead.registeredAddress, letterhead.email, letterhead.phone, letterhead.website]
                .filter(Boolean)
                .join("  ·  ")}
            </p>
            {(letterhead.cin || letterhead.gstin) && (
              <p className="text-[10px] font-mono text-[#6f7a74] mt-1">
                {letterhead.cin ? `${regLabel1}: ${letterhead.cin}` : ""}
                {letterhead.cin && letterhead.gstin ? "   |   " : ""}
                {letterhead.gstin ? `${regLabel2}: ${letterhead.gstin}` : ""}
              </p>
            )}
          </header>
        ) : style === "modern" ? (
          <header
            className="rounded-xl p-5 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
            style={{ backgroundColor: "#0f172a" }}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              {logoElement}
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-white truncate">
                  {letterhead.companyName}
                </h2>
                {letterhead.tagline && (
                  <p className="text-[11px] text-white/75 mt-0.5 truncate">{letterhead.tagline}</p>
                )}
                {letterhead.registeredAddress && (
                  <p className="text-[10px] text-white/60 mt-1 truncate">{letterhead.registeredAddress}</p>
                )}
              </div>
            </div>
            <div className="text-[10px] text-white/80 sm:text-right leading-relaxed shrink-0">
              {letterhead.email && <p>{letterhead.email}</p>}
              {letterhead.phone && <p>{letterhead.phone}</p>}
              {letterhead.cin && (
                <p className="font-mono text-white/65 mt-0.5">
                  {regLabel1}: {letterhead.cin}
                </p>
              )}
              {letterhead.gstin && (
                <p className="font-mono text-white/65">
                  {regLabel2}: {letterhead.gstin}
                </p>
              )}
            </div>
          </header>
        ) : style === "minimal" ? (
          <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-black/[0.12]">
            <div className="flex items-center gap-3">
              {logoElement}
              <div>
                <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#0f1b16]">
                  {letterhead.companyName}
                </h2>
                {letterhead.tagline && <p className="text-[11px] text-[#6f7a74]">{letterhead.tagline}</p>}
              </div>
            </div>
            <div className="text-[10px] text-[#52525b] sm:text-right leading-relaxed font-mono">
              {letterhead.cin && (
                <p>
                  {regLabel1} {letterhead.cin}
                </p>
              )}
              {letterhead.gstin && (
                <p>
                  {regLabel2} {letterhead.gstin}
                </p>
              )}
            </div>
          </header>
        ) : (
          /* Executive Editorial */
          <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-black/[0.1]">
            <div className="flex items-start gap-3.5 min-w-0">
              {logoElement}
              <div className="min-w-0">
                <h2
                  className="text-xl font-semibold tracking-tight text-[#0f1b16] leading-tight"
                  style={{ fontFamily: "var(--font-serif)" }}
                >
                  {letterhead.companyName}
                </h2>
                {letterhead.tagline && (
                  <p className="text-[11.5px] font-medium mt-0.5" style={{ color: accent }}>
                    {letterhead.tagline}
                  </p>
                )}
                {letterhead.registeredAddress && (
                  <p className="text-[10.5px] text-[#52525b] mt-1.5 leading-snug max-w-md">
                    {letterhead.registeredAddress}
                  </p>
                )}
              </div>
            </div>
            <div className="text-[10.5px] text-[#47524d] sm:text-right leading-relaxed shrink-0">
              {letterhead.email && <p>{letterhead.email}</p>}
              {letterhead.phone && <p>{letterhead.phone}</p>}
              {letterhead.website && <p className="text-[#6f7a74]">{letterhead.website}</p>}
              {(letterhead.cin || letterhead.gstin) && (
                <div className="mt-1.5 pt-1.5 border-t border-black/[0.08] font-mono text-[9.5px] text-[#6f7a74]">
                  {letterhead.cin && (
                    <p>
                      {regLabel1}: {letterhead.cin}
                    </p>
                  )}
                  {letterhead.gstin && (
                    <p>
                      {regLabel2}: {letterhead.gstin}
                    </p>
                  )}
                </div>
              )}
            </div>
          </header>
        )}

        {/* Document Title & Paper Jurisdiction Ribbon */}
        {documentTitle && (
          <div className="mt-5 mb-4 flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b border-dashed border-black/[0.12]">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: accent }}>
              {documentTitle}
            </h3>
            <span className="text-[10px] font-mono text-[#6f7a74]">
              {documentSubtitle ? `${documentSubtitle} · ` : ""}
              {isUs ? "US LETTER · USA" : "A4 · INDIA"}
            </span>
          </div>
        )}

        {/* Document Body */}
        <div className="mt-5 text-[12.5px] leading-[1.72] text-[#18181b] whitespace-pre-wrap font-sans">
          {bodyText}
        </div>
      </div>

      {/* Authorized Signatory & Official Footer */}
      <footer
        className={`relative z-10 ${
          compact ? "px-6 py-4" : "px-8 sm:px-10 py-5"
        } mt-6 border-t border-black/[0.08] bg-[#faf9f6]/95 space-y-3`}
      >
        {executionSeal && (
          <div className="rounded-lg border border-emerald-700/25 bg-emerald-700/[0.06] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
            <span className="font-semibold text-emerald-900">
              ✓ DIGITALLY EXECUTED &amp; RECORDED IN SHA-256 AUDIT LEDGER
            </span>
            <span className="font-mono text-emerald-800">SEAL: {executionSeal}</span>
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.12em] text-[#6f7a74]">
              Authorized Signatory
            </p>
            <p className="text-xs font-semibold text-[#0f1b16] mt-0.5">
              {letterhead.signatoryName || "Managing Director"}
            </p>
            <p className="text-[10.5px] text-[#52525b]">
              {letterhead.signatoryTitle || "Director"} · {letterhead.companyName}
            </p>
          </div>
          <div className="sm:text-right text-[10px] text-[#6f7a74] max-w-xs leading-relaxed">
            <p>{letterhead.footerNote || `${letterhead.companyName} · Official Corporate Communication`}</p>
            {letterhead.website && <p className="font-mono mt-0.5">{letterhead.website}</p>}
          </div>
        </div>
      </footer>
    </article>
  );
}
