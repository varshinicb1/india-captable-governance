// Source for src/app/apple-icon.png (served as a static file so the Worker skips next/og).
import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#3a49c0" }}>
        <svg width="180" height="180" viewBox="0 0 64 64">
          <path d="M13 20.5h38M13 32h38M13 43.5h38" stroke="rgba(255,255,255,0.3)" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M45 17.6C41.4 13.7 20.2 13.2 20.2 21.7c0 9 23.8 6.7 23.8 18.5 0 8.5-19.4 9.3-24.8 4.5" fill="none" stroke="#fff" strokeWidth="4.8" strokeLinecap="round" />
          <circle cx="19.2" cy="44.7" r="3.7" fill="#f0b35a" />
        </svg>
      </div>
    ),
    size,
  );
}
