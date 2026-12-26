/**
 * Addresses of the public guides. Kept apart from the guide text because the navigation (a client component)
 * needs only these. `/guides` is a reserved firm slug, so no client portal can sit on top of them.
 */
export const GUIDE_PATHS = {
  resolutions: "/guides/board-resolution-format",
  resolutionAllotment: "/guides/board-resolution-format/allotment-of-shares",
  resolutionEsop: "/guides/board-resolution-format/esop-grant",
  resolutionDirector: "/guides/board-resolution-format/appointment-of-director",
  resolutionBank: "/guides/board-resolution-format/bank-account-opening",
  shareCertificate: "/guides/share-certificate-format-sh-1",
  annualFilings: "/guides/aoc-4-mgt-7-due-date",
  lateFees: "/guides/mca-late-fee-calculator",
  pas3: "/guides/pas-3-return-of-allotment",
  fcGpr: "/guides/fc-gpr-foreign-investment",
  mgt14: "/guides/mgt-14-special-resolution",
} as const;

export type GuideId = keyof typeof GUIDE_PATHS;
