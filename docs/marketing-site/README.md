# Marketing site and brand

## Brand
- **Mark**: one thread (sutra) drawn as an S across three ledger rules, tied off with a marigold knot.
  Files: `public/brand/logo.svg` (neel tile, default), `public/brand/logo-ink.svg`, `public/brand/lockup.svg`.
  In React use `BrandMark` / `BrandLockup` from `src/components/marketing/brand.tsx` (tones: neel, ink, paper).
- **Wordmark**: Newsreader, "Stake" roman + "thread" italic (in the app: semibold + regular).
- **Colour**: paper `#f6f4ef`, ink `#1d1b17`, neel `#3a49c0` (actions, links), marigold `#d98b1f` (labels, knots, deadlines). Use the tokens in `globals.css`, never raw hex, so dark mode follows.
- **Texture**: `.ledger-paper` (ruled lines + marigold margin rule). Use it once per page at most; `.ledger-paper-soft` clears the centre for text.
- **Section labels**: mono, uppercase, a short marigold rule before the text (`SectionLabel`).
- **Mascot**: Orbit appears in the hero and the final call to action only.

## SEO
- `NEXT_PUBLIC_SITE_URL` sets canonical links, the sitemap and OG URLs. Set it to the production domain in each deploy.
- `src/lib/site.ts` holds the title, description and keywords. The home page emits Organization, WebSite, SoftwareApplication and FAQPage JSON-LD; FAQ copy lives in `faq-data.ts` so the page and the schema stay in sync.
- The social card is rendered by `src/lib/og.tsx` with the fonts in `assets/og/` (OFL).
- The sitemap lists public pages only; robots.txt disallows workspace routes.
