import Link from "next/link";

type MarkTone = "neel" | "ink" | "paper";

const TONES: Record<MarkTone, { tile: string; thread: string; rule: string; knot: string }> = {
  neel: { tile: "#3a49c0", thread: "#ffffff", rule: "rgba(255,255,255,0.3)", knot: "#f0b35a" },
  ink: { tile: "#1d1b17", thread: "#f6f4ef", rule: "rgba(246,244,239,0.24)", knot: "#f0b35a" },
  paper: { tile: "#f6f4ef", thread: "#1d1b17", rule: "rgba(29,27,23,0.18)", knot: "#d98b1f" },
};

/**
 * The SutraLedger mark: a single thread (sutra) drawn as an S across three ledger rules,
 * tied off with a marigold knot. Keep the knot; it is the part people remember.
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
      <rect width="64" height="64" rx="15" fill={c.tile} />
      <path d="M13 20.5h38M13 32h38M13 43.5h38" stroke={c.rule} strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="M45 17.6C41.4 13.7 20.2 13.2 20.2 21.7c0 9 23.8 6.7 23.8 18.5 0 8.5-19.4 9.3-24.8 4.5"
        fill="none"
        stroke={c.thread}
        strokeWidth="4.8"
        strokeLinecap="round"
      />
      <circle cx="19.2" cy="44.7" r="3.7" fill={c.knot} />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-editorial text-[19px] leading-none tracking-[-0.02em] text-fg ${className}`}>
      Sutra<span className="italic">Ledger</span>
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
