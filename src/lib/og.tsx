// Renders the social card. The live site serves the PNGs in src/app/ (opengraph-image.png,
// twitter-image.png) so the Worker bundle skips next/og's 1.4 MB WASM renderer. To change the card,
// re-add an opengraph-image.tsx that calls renderSocialCard, run `npm run build`, and copy
// .next/server/app/opengraph-image.body over the PNGs.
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
              <rect width="64" height="64" rx="15" fill="#3a49c0" />
              <path d="M13 20.5h38M13 32h38M13 43.5h38" stroke="rgba(255,255,255,0.3)" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M45 17.6C41.4 13.7 20.2 13.2 20.2 21.7c0 9 23.8 6.7 23.8 18.5 0 8.5-19.4 9.3-24.8 4.5" fill="none" stroke="#fff" strokeWidth="4.8" strokeLinecap="round" />
              <circle cx="19.2" cy="44.7" r="3.7" fill="#f0b35a" />
            </svg>
            <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: 42, color: "#1d1b17", letterSpacing: -1 }}>
              Sutra<span style={{ fontStyle: "italic" }}>Ledger</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", flexDirection: "column", fontFamily: "Newsreader", fontSize: 74, lineHeight: 1.06, color: "#1d1b17", letterSpacing: -2 }}>
              <div style={{ display: "flex" }}>Who owns your company,</div>
              <div style={{ display: "flex" }}>
                <span style={{ fontStyle: "italic", color: "#3a49c0", marginRight: 18 }}>and the paperwork</span>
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
