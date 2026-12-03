"use client";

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

/**
 * Clean a photo or scan of a handwritten signature: removes the paper background,
 * deepens the ink, trims empty margins and returns a transparent PNG.
 */
export async function cleanSignature(file: File): Promise<string> {
  const img = await loadImage(await readAsDataUrl(file));
  const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Your browser couldn't process the image.");
  ctx.drawImage(img, 0, 0, w, h);
  const frame = ctx.getImageData(0, 0, w, h);
  const d = frame.data;

  // Estimate the paper brightness from the brightest tenth of pixels.
  const lums: number[] = [];
  for (let i = 0; i < d.length; i += 16) lums.push(0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!);
  lums.sort((a, b) => a - b);
  const paper = lums[Math.floor(lums.length * 0.9)] ?? 255;
  const inkCut = paper * 0.62;

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const a = d[i + 3]!;
      const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
      // 0 at paper, 1 at ink; a soft ramp keeps strokes smooth.
      // Anything within ~12% of the paper's brightness (shadows, grain, uneven light) is treated as paper.
      const clearAbove = paper * 0.88;
      const t = Math.max(0, Math.min(1, (clearAbove - lum) / Math.max(1, clearAbove - inkCut)));
      const alpha = Math.round(t * (a / 255) * 255);
      d[i + 3] = alpha;
      if (alpha > 0) {
        d[i] = Math.round(d[i]! * 0.55);
        d[i + 1] = Math.round(d[i + 1]! * 0.55);
        d[i + 2] = Math.round(d[i + 2]! * 0.6);
      }
      if (alpha > 60) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) throw new Error("We couldn't find a signature in that image. Try a darker pen on white paper.");
  ctx.putImageData(frame, 0, 0);

  const pad = 6;
  const cw = Math.min(w, maxX - minX + pad * 2);
  const ch = Math.min(h, maxY - minY + pad * 2);
  const outScale = Math.min(1, 520 / cw, 180 / ch);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(cw * outScale));
  out.height = Math.max(1, Math.round(ch * outScale));
  const octx = out.getContext("2d");
  if (!octx) throw new Error("Your browser couldn't process the image.");
  octx.imageSmoothingQuality = "high";
  octx.drawImage(canvas, Math.max(0, minX - pad), Math.max(0, minY - pad), cw, ch, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}
