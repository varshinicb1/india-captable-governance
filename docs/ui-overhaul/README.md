# UI system notes

The app UI follows Emil Kowalski's design-engineering guidance
(https://github.com/emilkowalski/skills). This file is the short version of the rules the code now follows.

## Colour tokens

Use the semantic Tailwind colours instead of hex values. Each one flips automatically in dark mode
(defined in `src/app/globals.css`).

| Token | Use for |
| --- | --- |
| `text-fg` | Primary text, headings, amounts |
| `text-fg-secondary` | Body copy, descriptions |
| `text-fg-muted` | Labels, metadata, table headers |
| `text-fg-faint` | Placeholders, disabled |
| `bg-canvas` / `bg-surface` / `bg-surface-subtle` | Page, cards, wells and hover fills |
| `border-line` / `border-line-strong` | Hairlines; stronger on hover |
| `text-accent` / `bg-accent` / `bg-accent-soft` | The one brand green, for positive state and links |

Primary actions are black (white in dark mode), not green. Green means "good / done".

## Buttons

`<Button>` from `ui/primitives`, or the `btn btn-primary` / `btn btn-secondary` (+ `btn-sm`) classes on links.

## Motion rules

- Strong custom curves only: `var(--ease-out)` for enter/press, `var(--ease-in-out)` for on-screen movement. Never `ease-in`.
- Animate `transform` and `opacity`; name exact properties (no `transition-all`).
- Every pressable scales to `0.97` while held (`0.99` for full-width rows).
- Dialogs: 220ms in, 150ms out (exit faster than enter), scale from `0.96`, never from `0`.
- No animation on things used hundreds of times a day: the ⌘K palette and sidebar navigation are instant.
- `prefers-reduced-motion`: keep fades, drop movement and scaling.
- Hand-rolled overlays use `overlay-enter` + `dialog-enter` and `useEscapeToClose`.
