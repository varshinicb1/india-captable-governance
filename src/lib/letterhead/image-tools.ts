"use client";

import { extractSignature, type SignatureBox } from "./signature-core";

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("read failed")));
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not open that image."));
    img.src = src;
  });
}

/**
 * Turn an uploaded logo into a print-ready data URL that fits the 400 KB limit.
 * SVGs are kept as vectors; large photos are resized to 900px on the long side.
 */
export async function prepareLogo(file: File): Promise<string> {
  if (file.type === "image/svg+xml") {
    if (file.size > 300_000) throw new Error("That SVG is over 300 KB. Try exporting it with fewer details.");
    return readAsDataUrl(file);
  }
  const original = await readAsDataUrl(file);
  if (original.length <= 300_000) return original;
  const img = await loadImage(original);
  for (const max of [900, 700, 500]) {
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL("image/png");
    if (out.length <= 390_000) return out;
    const webp = canvas.toDataURL("image/webp", 0.9);
    if (webp.startsWith("data:image/webp") && webp.length <= 390_000) return webp;
  }
  throw new Error("That logo is too large even after resizing. Please upload a smaller file.");
}

export interface SignatureOptions {
  /** 0 keeps only strong ink, 100 picks up very faint strokes. */
  sensitivity?: number;
  /** Skip the clean-up and use the picture as uploaded (only trimmed and resized). */
  asIs?: boolean;
}

export interface CleanedSignature {
  dataUrl: string;
  /** "transparent": the PNG was already cut out. "cleaned": paper removed. "as-is": used as uploaded. */
  mode: "transparent" | "cleaned" | "as-is";
  /** True when no ink could be separated, so the image was used as uploaded instead. */
  fellBack: boolean;
}

function isHeic(file: File): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}

/**
 * Clean a photo or scan of a handwritten signature: removes the paper background (measured locally, so
 * shadows and off-white paper are fine), deepens the ink, trims empty margins and returns a transparent PNG.
 * Already transparent PNGs are kept as they are. When no ink can be found, the image is used as uploaded
 * rather than rejected, so the person can adjust it.
 */
export async function cleanSignature(file: File, opts: SignatureOptions = {}): Promise<CleanedSignature> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(await readAsDataUrl(file));
  } catch {
    throw new Error(
      isHeic(file)
        ? "This browser can't open iPhone HEIC photos. On the iPhone, share the photo as JPEG (or take a screenshot of it) and upload that."
        : "We couldn't open that file. Please upload a PNG, JPEG or WebP image.",
    );
  }
  const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Your browser couldn't process the image.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);

  let mode: CleanedSignature["mode"] = "as-is";
  let box: SignatureBox | null = null;
  let fellBack = false;
  if (!opts.asIs) {
    const frame = ctx.getImageData(0, 0, w, h);
    const res = extractSignature(frame.data, w, h, opts.sensitivity ?? 50);
    if (res.box) {
      ctx.putImageData(frame, 0, 0);
      mode = res.mode;
      box = res.box;
    } else {
      fellBack = true;
    }
  }
  if (!box) box = { x: 0, y: 0, w, h };

  const pad = mode === "as-is" ? 0 : 8;
  const sx = Math.max(0, box.x - pad);
  const sy = Math.max(0, box.y - pad);
  const cw = Math.min(w - sx, box.w + pad * 2);
  const ch = Math.min(h - sy, box.h + pad * 2);
  const outScale = Math.min(1, 560 / cw, 200 / ch);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(cw * outScale));
  out.height = Math.max(1, Math.round(ch * outScale));
  const octx = out.getContext("2d");
  if (!octx) throw new Error("Your browser couldn't process the image.");
  octx.imageSmoothingQuality = "high";
  octx.drawImage(canvas, sx, sy, cw, ch, 0, 0, out.width, out.height);
  let dataUrl = out.toDataURL("image/png");
  // Saved designs accept images up to 250 KB; photos used as-is can be larger as PNG.
  if (dataUrl.length > 240_000) dataUrl = out.toDataURL("image/webp", 0.85);
  if (dataUrl.length > 240_000) dataUrl = out.toDataURL("image/jpeg", 0.8);
  return { dataUrl, mode, fellBack };
}
