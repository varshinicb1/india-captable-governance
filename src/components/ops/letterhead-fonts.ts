import { Fraunces, IBM_Plex_Sans, Manrope, Playfair_Display, Source_Serif_4, Space_Grotesk } from "next/font/google";
import type { FontPairId } from "@/lib/letterhead/design";

// Letterhead typefaces. Not preloaded: the browser fetches a face only when a sheet uses it.
const fraunces = Fraunces({ subsets: ["latin"], variable: "--lh-fraunces", display: "swap", preload: false });
const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--lh-plex", display: "swap", preload: false });
const manrope = Manrope({ subsets: ["latin"], variable: "--lh-manrope", display: "swap", preload: false });
const playfair = Playfair_Display({ subsets: ["latin"], variable: "--lh-playfair", display: "swap", preload: false });
const sourceSerif = Source_Serif_4({ subsets: ["latin"], variable: "--lh-source-serif", display: "swap", preload: false });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--lh-space", display: "swap", preload: false });

export const LETTERHEAD_FONT_VARS = [
  fraunces.variable,
  plex.variable,
  manrope.variable,
  playfair.variable,
  sourceSerif.variable,
  spaceGrotesk.variable,
].join(" ");

const SANS = "var(--font-body), -apple-system, system-ui, sans-serif";

export const FONT_STACKS: Record<FontPairId, { heading: string; body: string; headingWeight: number; headingTracking: string }> = {
  modern: { heading: SANS, body: SANS, headingWeight: 650, headingTracking: "-0.025em" },
  editorial: { heading: `var(--lh-fraunces), Georgia, serif`, body: SANS, headingWeight: 600, headingTracking: "-0.015em" },
  corporate: { heading: `var(--lh-plex), ${SANS}`, body: `var(--lh-plex), ${SANS}`, headingWeight: 600, headingTracking: "-0.01em" },
  classic: { heading: `var(--lh-source-serif), Georgia, serif`, body: `var(--lh-source-serif), Georgia, serif`, headingWeight: 600, headingTracking: "0" },
  geometric: { heading: `var(--lh-manrope), ${SANS}`, body: `var(--lh-manrope), ${SANS}`, headingWeight: 750, headingTracking: "-0.03em" },
  luxe: { heading: `var(--lh-playfair), Georgia, serif`, body: `var(--lh-source-serif), Georgia, serif`, headingWeight: 600, headingTracking: "0.005em" },
  tech: { heading: `var(--lh-space), ${SANS}`, body: SANS, headingWeight: 600, headingTracking: "-0.03em" },
};
