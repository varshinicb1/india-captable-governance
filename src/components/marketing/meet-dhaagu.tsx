import type { DhaaguLook } from "@/components/brand/OrbitMascot";

// Plain path helper kept here: this is a server component and cannot call functions exported from a "use client" module.
const dhaaguStill = (look: DhaaguLook) => `/mascot/dhaagu3d/${look}.webp`;

/** Dhaagu's moments in the product, in his own words. Captions come from the model sheet (design/mascot/dhaagu.py). */
const MOMENTS: { look: DhaaguLook; line: string; where: string }[] = [
  { look: "point", line: "Look, it's due Friday", where: "Today screen" },
  { look: "panic", line: "Penalty ₹100/day?!", where: "Late filings" },
  { look: "ca-mode", line: "CA mode: on", where: "Firm workspace" },
  { look: "celebrate", line: "Round closed!", where: "Cap table" },
  { look: "sleepy", line: "Nothing due. Sleep.", where: "All caught up" },
];

/**
 * "Meet Dhaagu": the brand ambassador, with his story. Static 3D renders (lazy WebP), so it adds nothing
 * to the JS bundle. The five moments hang off one thread (the .thread-line motif from DESIGN.md), because
 * that is the product's idea: every share, register and filing on one thread.
 */
export function MeetDhaagu() {
  return (
    <section aria-labelledby="meet-dhaagu" className="overflow-hidden border-t border-line">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
        <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:items-end">
          <h2 id="meet-dhaagu" className="font-editorial text-[32px] leading-[1.08] sm:text-[46px]">
            Deadline? Dhaagu ne dekh liya.
          </h2>
          <p className="text-[15.5px] leading-relaxed text-fg-secondary">
            Since 1984 Dhaagu was the thread that bound a Chandni Chowk munshi&apos;s bahi-khata, the red ledger every
            share and every rupee was written into. The marigold on top is from a Diwali chopda pujan. Now he keeps your
            shares, registers and filings on one thread, and tells you, in plain words, what needs you today.
          </p>
        </div>
        <ul className="thread-line mt-14 flex snap-x gap-6 overflow-x-auto pb-2 [--thread-y:158px] [scrollbar-width:none] sm:gap-4 lg:grid lg:grid-cols-5 lg:overflow-visible">
          {MOMENTS.map((m) => (
            <li key={m.look} className="relative flex w-[150px] shrink-0 snap-start flex-col items-center text-center lg:w-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={dhaaguStill(m.look)} alt="" width={168} height={168} loading="lazy" decoding="async" className="relative h-[150px] w-[150px] object-contain" />
              <span className="thread-knot mt-1" aria-hidden />
              <p className="mt-3 text-[14.5px] font-medium text-fg">{m.line}</p>
              <p className="mt-0.5 text-[13px] text-fg-muted">{m.where}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
