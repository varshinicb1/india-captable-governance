import { renderSocialCard } from "@/lib/og";

export const alt = "SutraLedger: who owns your company, and the paperwork that proves it.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return renderSocialCard(size);
}
