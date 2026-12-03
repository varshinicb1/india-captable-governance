# Stakethread design system

Read this before you build or change any screen, page, email or marketing asset. It is the one source of
truth for how Stakethread looks. If a screen needs something this file does not cover, add the rule here in
the same change.

## The idea in one line

**Every share, register and filing on one thread.** Stakethread is the thread that binds a company's ledger,
the way a munshi's thread bound the bahi-khata. The brand comes from that: ruled ledger paper, one ink
thread, a marigold knot, and Dhaagu, the thread spool who has kept ledgers since 1984.

## The logo test

Cover the logo. The page must still read as Stakethread, not "a tech startup". On every public page and every
first-run screen, at least one of these must be visible above the fold:

1. **Ledger ruling**: `.ledger-paper` (hairline rules every 32px, a marigold margin line on wide screens).
2. **The thread**: `.thread-line` with `.thread-knot` joining things that belong to one record.
3. **Dhaagu**, with a line in his voice (see "Dhaagu" below).
4. **Ink and marigold**: the `night` band or ink panel with a marigold rule.

## Colour

Use tokens only (`src/app/globals.css`). No raw hex in components, and no Tailwind palette colours
(`emerald-*`, `rose-*`, `blue-*`, `violet-*`...). Light and dark values are defined once, in the tokens.

| Token (Tailwind) | Use |
| --- | --- |
| `canvas`, `surface`, `surface-solid`, `surface-subtle` | Warm neutral paper and frosted-glass panels |
| `fg`, `fg-secondary`, `fg-muted`, `fg-faint` | Text, strongest to quietest (AA-tuned; do not lighten) |
| `accent` / `brand` / `action` | Ink. The primary button and the one thing to press |
| `marigold` | The knot: one small accent per view (a dot, a rule, a knot). Never a fill for large areas |
| `pos` | Done, reconciled, saved |
| `due` | Coming up soon |
| `late` | **Money being lost** (overdue, penalty). Red is only for cost |
| `night`, `night-fg`, `night-secondary`, `night-muted`, `night-line`, `night-accent` | The one dark ink band on the public site and the sign-in panel |
| `chart-1..5` | Charts, in that order |

Gradients: only the ones already in the tokens (glass sheen, the soft background walls). **No purple or
blue gradients, no gradient text, no glow.**

## Typography

- **Inter** (variable, optical size) for everything, via `--font-body`. The display cut kicks in at
  headline sizes, Apple-style. `font-editorial` is Inter at 650 with tight tracking for headlines.
- **JetBrains Mono** only for things that are literally code or file names (a CIN in an input, a filename in
  a mock spreadsheet). Never for labels or headings.
- Numbers: `font-num` (tabular figures) for every amount, share count and percentage.
- Scale: 12 / 13 / 14 / 16 / 18 / 20 / 24 / 30 / 36 / 48, plus marketing headlines at 32-66px.
  Nothing below 12px.
- Sentence case everywhere. No ALL CAPS labels, no letter-spaced tags.
- `.page-title` for every app page title, `.section-title` for headings inside cards.
- `.eyebrow` is a **context line** (which company, which area), sentence case and muted. Use it only when it
  tells the reader something the title does not. Never as decoration.

## Buttons and actions

- `.btn` + `.btn-primary | .btn-secondary | .btn-ghost | .btn-danger`, sizes `.btn-sm | .btn-lg | .btn-icon`
  (the `Button` primitive renders these). Pills, never rectangles.
- **One primary button per section.** A second option is a plain underlined text link, not another button.
- Buttons say what happens: "Start free trial", "Mark filed", "Record money received".

## Icons

- **lucide-react only**, 16px in text, 20px in cards, stroke as shipped. `aria-hidden` when next to a label.
- **No emoji as icons** (no ✓ ✕ ★ 🚀 in UI text). Use `Check`, `X`, `AlertTriangle`, `Circle` and give screen
  readers the meaning with `sr-only` text. (Printed documents and seals may use typographic marks.)
- Don't put icons in coloured squares on a grid of feature cards.

## Layout

- 16px grid, aligned card edges. App pages use `.page`; marketing sections use `max-w-6xl px-5 sm:px-8`.
- **Vary the section shapes.** Do not repeat "text left, picture right" down a page. Use, in turn: a split, a
  full-width visual, a register list (ruled rows with folio numbers), a two-card comparison, the night band, a
  ruled column strip.
- **Feature lists are ledger entries** (ruled rows, `01`-style folio, title, one sentence, the forms it
  touches), not a bento of icon cards.
- **No rows of pill badges** and no scrolling marquees of form names. Mention forms inside sentences.
- Progressive disclosure: FAQs in `<details>`, long explanations behind "Learn more".
- Footer: brand line, at most three primary links, then one row of legal links (Terms, Privacy, Refunds,
  Delivery, Cookies, Grievance Officer must stay visible for the payment gateway).

## Surfaces and depth

- Frosted glass (`.glass`, `.surface-card`) for panels, nav and search. Menus, popovers and dialogs are opaque
  (`--material-thick`).
- In CSS, write `-webkit-backdrop-filter` **before** `backdrop-filter`, or the build drops the blur.

## Dhaagu (brand ambassador)

- An ink thread spool with a marigold topknot. Since 1984 he bound a Chandni Chowk munshi's bahi-khata; the
  marigold is from a Diwali chopda pujan. Punctual, a bit anxious, dry humour, scared of scissors. Speaks short
  Hinglish lines. Catchphrase: "Deadline? Dhaagu ne dekh liya."
- Art: the 3D renders in `public/mascot/dhaagu3d/` (WebP stills and loops, via `OrbitMascot` / `MascotSlot`).
  Source and rebuild steps: `design/mascot/`.
- Where he appears: empty states, loaders, 404/error, the Today verdict, the landing story, the sign-in panel.
  At most **one Dhaagu per screen**, and always with a line that is true for that moment ("Nothing due.
  Sleep."). Never as filler, never on a screen about money already lost (use plain text there).
- Never redraw him in another style, and never use generic stock or AI mascots.

## Motion

- `.route-enter` on route change, `.stagger` for lists, `.reveal` on marketing sections (scroll-driven where
  supported). The theme toggle does a View Transition wipe.
- Everything respects `prefers-reduced-motion`.
- Rive/Lottie and video load lazily and never inside the Worker bundle (keep the Worker lean; CI guard 8,000 KiB gzip).

## Accessibility and fit

- WCAG AA contrast in both themes. Tap targets at least 24px (44px for primary actions on phones).
- `npm run check:overflow` must pass: no sideways scroll at 320-1920px in light and dark.
- Every image has `alt` (empty when decorative); every icon-only button has `aria-label`.

## Don't

- Eyebrow tags or monospace uppercase labels above headlines.
- Purple/blue gradients, gradient text, glows, raw hex, Tailwind palette colours.
- Emoji as icons; icon-tile bento grids; rows of pill badges; marquees.
- Two primary buttons side by side; the same CTA repeated in every section.
- Walls of footer links.
- Red for anything that is not costing money.
