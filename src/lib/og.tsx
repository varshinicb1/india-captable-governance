// Renders the social card. The live site serves public/og/stakethread-card.png (set in layout.tsx
// metadata) so the Worker bundle skips next/og's 1.4 MB WASM renderer and the inlined PNG. To change
// the card, add a temporary opengraph-image.tsx that calls renderSocialCard, run `npm run build`,
// copy .next/server/app/opengraph-image.body over the PNG, then delete the .tsx again.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

const font = (file: string) => readFile(path.join(process.cwd(), "assets/og", file));

/** Social card shared by /opengraph-image and /twitter-image: ruled ledger paper, the mark, one sentence. */
export async function renderSocialCard(size: { width: number; height: number }) {
  const [serif, serifItalic, sans] = await Promise.all([
    font("Newsreader-500.ttf"),
    font("Newsreader-500-italic.ttf"),
    font("HankenGrotesk-500.ttf"),
  ]);
  const rules = Array.from({ length: Math.ceil(size.height / 33) }, (_, i) => i);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#f6f4ef", position: "relative", fontFamily: "Hanken" }}>
        {rules.map((i) => (
          <div key={i} style={{ position: "absolute", left: 0, right: 0, top: 33 * i + 20, height: 1, background: "rgba(46,38,24,0.08)" }} />
        ))}
        <div style={{ position: "absolute", top: 0, bottom: 0, left: 96, width: 2, background: "rgba(217,139,31,0.5)" }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 80px 60px 140px", width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <svg width="60" height="60" viewBox="0 0 64 64">
              <rect width="64" height="64" rx="18" fill="#1b2733" />
              <path d="M46.8 18.5H24.6a6.75 6.75 0 0 0 0 13.5H39.4a6.75 6.75 0 0 1 0 13.5H17.2" fill="none" stroke="#f4f3ef" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="46.8" cy="18.5" r="4" fill="#f5b43c" />
            </svg>
            <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: 42, color: "#1d1b17", letterSpacing: -1 }}>
              Stake<span style={{ fontStyle: "italic" }}>thread</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", flexDirection: "column", fontFamily: "Newsreader", fontSize: 74, lineHeight: 1.06, color: "#1d1b17", letterSpacing: -2 }}>
              <div style={{ display: "flex" }}>Who owns your company,</div>
              <div style={{ display: "flex" }}>
                <span style={{ fontStyle: "italic", color: "#1b2733", marginRight: 18 }}>and the paperwork</span>
                <span>that proves it.</span>
              </div>
            </div>
            <div style={{ marginTop: 26, fontSize: 28, color: "#4f4a42" }}>
              Cap table · ESOP · Statutory registers · Filing packs
            </div>
          </div>
          <div style={{ display: "flex", gap: 12, fontSize: 21, color: "#4f4a42" }}>
            {["PAS-3", "SH-7", "MGT-1", "FC-GPR", "DGCL §141(f)"].map((f) => (
              <div key={f} style={{ border: "1px solid rgba(46,38,24,0.2)", borderRadius: 8, padding: "6px 14px", background: "#fffefb" }}>
                {f}
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Newsreader", data: serif, weight: 500, style: "normal" },
        { name: "Newsreader", data: serifItalic, weight: 500, style: "italic" },
        { name: "Hanken", data: sans, weight: 500, style: "normal" },
      ],
    },
  );
}
