/** The two-step sign-in setting, with the Books page to come back to. */
export const twoStepHref = (back: string): string => `/account?back=${encodeURIComponent(back)}#two-step`;

/** Only a Books page of this site is a place to go back to; anything else in the address is ignored. */
export const booksBack = (back: string | undefined): string | null => (back && /^\/books\/[a-z0-9-]+(\/[a-z-]+)*$/.test(back) ? back : null);
