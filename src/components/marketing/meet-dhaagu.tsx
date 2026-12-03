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
 * "Meet Dhaagu": the brand ambassador strip on the public site. Static 3D renders (lazy WebP),
 * so it adds nothing to the JS bundle.
 */
export function MeetDhaagu() {
  return (
    <section aria-labelledby="meet-dhaagu" className="border-t border-line">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[12.5px] font-medium uppercase tracking-[0.14em] text-fg-muted">Meet Dhaagu</p>
          <h2 id="meet-dhaagu" className="mt-3 font-editorial text-[30px] leading-[1.1] sm:text-[42px]">
            Deadline? Dhaagu ne dekh liya.
          </h2>
          <p className="mt-4 text-[15.5px] text-fg-secondary">
            A spool of ink thread with a marigold on top. Dhaagu keeps every share, register and filing on one thread, and
            tells you, in plain words, what needs you today.
          </p>
        </div>
        <ul className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {MOMENTS.map((m) => (
            <li
              key={m.look}
              className="flex flex-col items-center rounded-3xl border border-line bg-surface px-3 pb-5 pt-3 text-center"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={dhaaguStill(m.look)} alt="" width={168} height={168} loading="lazy" decoding="async" className="h-[150px] w-[150px] object-contain" />
              <p className="mt-1 text-[14.5px] font-medium text-fg">{m.line}</p>
              <p className="mt-0.5 text-[12.5px] text-fg-muted">{m.where}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
