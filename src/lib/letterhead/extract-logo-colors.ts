"use client";

import { analyzePixels, hexesFromSvgDataUrl, type LogoColorAnalysis } from "./palette";

/**
 * Read a logo (any image data URL, including SVG) in the browser and work out its brand colours.
 * Runs entirely on the device: the logo never leaves the browser for this step.
 */
export async function extractLogoColors(dataUrl: string): Promise<LogoColorAnalysis> {
  const svgHexes = hexesFromSvgDataUrl(dataUrl);
  try {
    const img = await loadImage(dataUrl);
    const size = 96;
    const ratio = Math.min(size / (img.naturalWidth || size), size / (img.naturalHeight || size));
    const w = Math.max(1, Math.round((img.naturalWidth || size) * ratio));
    const h = Math.max(1, Math.round((img.naturalHeight || size) * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    return analyzePixels(data, svgHexes);
  } catch {
    return analyzePixels(new Uint8ClampedArray(0), svgHexes);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read logo"));
    img.src = src;
  });
}
