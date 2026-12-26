/** Shown on every screen with tax on it, unless MyCA says outright that it files for real. */
export function TestModeLine({ mode, className = "" }: { mode?: string | null; className?: string }) {
  if (mode === "live") return null;
  return (
    <p className={`flex items-start gap-2 text-[13px] font-medium text-fg-secondary ${className}`}>
      <span className="mt-[calc((1lh-0.5rem)/2)] h-2 w-2 shrink-0 rounded-full bg-due" aria-hidden />
      Test mode: nothing is filed with the government yet
    </p>
  );
}
