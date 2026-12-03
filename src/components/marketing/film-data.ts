/**
 * The public site's product film. Rendered with HyperFrames from design/hyperframes/site-film
 * (see its README for the render commands). Files are versioned in their names (v1) so they can
 * be cached for a year; bump the version when re-rendering.
 */
export const FILM = {
  duration: 22,
  width: 1200,
  height: 1000,
  sources: {
    light: { mp4: "/media/film/film-light.v1.mp4", poster: "/media/film/poster-light.v1.webp" },
    dark: { mp4: "/media/film/film-dark.v1.mp4", poster: "/media/film/poster-dark.v1.webp" },
  },
  name: "From spreadsheet to filed form",
  description:
    "A 22-second product film. 1: a cap table spreadsheet with broken totals and a #REF! error. 2: the same holdings land in a register of members that reconciles to 1,85,00,000 shares. 3: a fully diluted ownership ring updates through founding, seed, an ESOP pool and Series A. 4: a board resolution drafts itself, is signed and stamped, and a PAS-3 filing pack assembles for CS review. 5: a December compliance calendar fills with PAS-3, SH-7, MGT-14 and FC-GPR deadlines that each turn to Filed, with no late fees.",
} as const;

export const FILM_CHAPTERS = [
  { start: 0, label: "Your Excel", title: "Your cap table today" },
  { start: 4.25, label: "Ledger", title: "One ledger that always adds up" },
  { start: 8.5, label: "Rounds", title: "Every round, to the share" },
  { start: 12.75, label: "Papers", title: "Papers draft themselves" },
  { start: 17, label: "Deadlines", title: "No deadline missed" },
] as const;
