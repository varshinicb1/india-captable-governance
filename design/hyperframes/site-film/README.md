# Public site product film (HyperFrames)

The landing page hero film (`src/components/marketing/hero-film.tsx`) is rendered from this
HyperFrames project: HTML + GSAP scenes rendered frame by frame to MP4
([HyperFrames](https://github.com/heygen-com/hyperframes), Apache-2.0, by HeyGen).

Scenes (`compositions/`), 22 s at 30 fps, 1200×1000:

| Time | Scene | Shows |
| --- | --- | --- |
| 0–4.25 | `sheet` | the cap table spreadsheet with #REF! and a total that doesn't add up |
| 4.25–8.5 | `ledger` | the same holdings land in a reconciled register of members |
| 8.5–12.75 | `rounds` | fully diluted ownership ring through founding, seed, ESOP and Series A |
| 12.75–17 | `paper` | a board resolution drafts, signs and gets stamped; the PAS-3 pack assembles |
| 17–22 | `deadlines` | a December calendar of filings turning to Filed, then the S-thread mark |

Chapter start times are mirrored in `src/components/marketing/film-data.ts`.

## Re-render

Needs Node 22.19+ and FFmpeg. Telemetry off.

```bash
cd design/hyperframes/site-film
export HYPERFRAMES_NO_TELEMETRY=1
npx -y hyperframes@0.10.10 check
npx -y hyperframes@0.10.10 render --quality high -o renders/film-light.mp4
npx -y hyperframes@0.10.10 render --quality high --variables '{"theme":"dark"}' -o renders/film-dark.mp4
# web encodes (bump v1 -> v2 in the names and in film-data.ts + globals.css when the film changes)
for t in light dark; do
  ffmpeg -y -i renders/film-$t.mp4 -vf scale=960:800:flags=lanczos -c:v libx264 -preset slow -crf 29 \
    -pix_fmt yuv420p -movflags +faststart -an ../../../public/media/film/film-$t.v1.mp4
  ffmpeg -y -ss 7 -i renders/film-$t.mp4 -frames:v 1 -vf scale=960:800:flags=lanczos -c:v libwebp \
    -quality 80 ../../../public/media/film/poster-$t.v1.webp
done
```

Brand: tokens copied from `src/app/globals.css`; the film shows the S-thread mark but no product
name, so a rename doesn't need a re-render. Sample company data (Dhanu Climate) is fictional.
