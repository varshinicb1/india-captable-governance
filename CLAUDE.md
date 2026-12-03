# Notes for coding agents

- **Design:** before building or changing any UI, read [`DESIGN.md`](DESIGN.md) and follow it: tokens only, one primary action per section, no eyebrow labels, no emoji icons, Dhaagu usage rules, logo test.
- Worker bundle has a CI budget of 2,990 KiB gzip (`npm run check:worker-size`); heavy assets go in `public/` and load lazily.
- Layout must pass `npm run check:overflow`.
