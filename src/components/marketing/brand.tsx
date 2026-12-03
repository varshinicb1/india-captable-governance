import Link from "next/link";

type MarkTone = "neel" | "ink" | "paper";

// "neel" and "paper" are the frosted-glass tile used in the app; "ink" sits on dark backgrounds.
const TONES: Record<MarkTone, { top: string; bottom: string; rim: string; thread: string; knot: string }> = {
  neel: { top: "#ffffff", bottom: "#e9edeb", rim: "rgba(13,21,29,0.10)", thread: "#0d151d", knot: "#f2a516" },
  paper: { top: "#ffffff", bottom: "#e9edeb", rim: "rgba(13,21,29,0.10)", thread: "#0d151d", knot: "#f2a516" },
  ink: { top: "#2a3541", bottom: "#141c24", rim: "rgba(255,255,255,0.14)", thread: "#f4f3ef", knot: "#f5b43c" },
};

/**
 * The SutraLedger mark: one continuous thread (sutra) running across three ledger lines
 * to form an S, tied off with a marigold knot, on a glass tile. Same mark as public/brand/logo.svg.
 */
export function BrandMark({
  size = 28,
  tone = "neel",
  className = "",
  title,
}: {
  size?: number;
  tone?: MarkTone;
  className?: string;
  title?: string;
}) {
  const c = TONES[tone];
  const id = `sl-${tone}`;
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.top} />
          <stop offset="1" stopColor={c.bottom} />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="63" height="63" rx="18" fill={`url(#${id})`} stroke={c.rim} />
      <path
        d="M46.8 18.5H24.6a6.75 6.75 0 0 0 0 13.5H39.4a6.75 6.75 0 0 1 0 13.5H17.2"
        fill="none"
        stroke={c.thread}
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="46.8" cy="18.5" r="4" fill={c.knot} />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`text-[18px] font-semibold leading-none tracking-[-0.03em] text-fg ${className}`}>
      Sutra<span className="font-normal text-fg-secondary">Ledger</span>
    </span>
  );
}

export function BrandLockup({ href = "/", size = 28 }: { href?: string; size?: number }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2.5 rounded-md" aria-label="SutraLedger home">
      <BrandMark size={size} className="transition-transform duration-300 ease-out group-hover:-rotate-6" />
      <Wordmark />
    </Link>
  );
}
