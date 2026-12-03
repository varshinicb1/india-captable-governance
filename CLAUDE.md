# Notes for coding agents

- **Design:** before building or changing any UI, read [`DESIGN.md`](DESIGN.md) and follow it: tokens only, one primary action per section, no eyebrow labels, no emoji icons, Dhaagu usage rules, logo test.
- Worker bundle has a CI guard of 8,000 KiB gzip (Workers Paid limit is 10 MiB) (`npm run check:worker-size`); heavy assets go in `public/` and load lazily.
- Layout must pass `npm run check:overflow`.
