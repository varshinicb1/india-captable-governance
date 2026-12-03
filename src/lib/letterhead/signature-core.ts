/**
 * Pure pixel work for signature uploads, kept apart from the canvas code so it can be tested.
 *
 * Works on RGBA pixels in place:
 * - PNGs that are already cut out (transparent background) are kept as they are.
 * - Photos and scans: the paper brightness is measured locally (a coarse grid), so shadows,
 *   off-white paper and uneven phone lighting stay paper, while blue, black or faint ink becomes ink.
 */

export interface SignatureBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SignatureResult {
  mode: "transparent" | "cleaned";
  box: SignatureBox | null;
}

/** 0 keeps only strong ink, 100 picks up very faint strokes. 50 is the default. */
export function extractSignature(d: Uint8ClampedArray, w: number, h: number, sensitivity = 50): SignatureResult {
  const n = w * h;
  if (!n) return { mode: "cleaned", box: null };

  // 1. Already transparent? Keep the pixels; only trim to the ink.
  let clear = 0;
  for (let i = 3; i < d.length; i += 4) if ((d[i] ?? 0) < 40) clear += 1;
  if (clear / n > 0.2) {
    return { mode: "transparent", box: inkBox(d, w, h, 60) };
  }

  // 2. Ink metric: mixes brightness with the darkest channel, so coloured (blue) ink stands out too.
  const v = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p += 1, i += 4) {
    const r = d[i] ?? 255;
    const g = d[i + 1] ?? 255;
    const b = d[i + 2] ?? 255;
    v[p] = 0.5 * (0.299 * r + 0.587 * g + 0.114 * b) + 0.5 * Math.min(r, g, b);
  }

  // 3. Paper brightness per grid cell (85th percentile), then the max of each 3x3 neighbourhood
  //    so a thick stroke filling a cell doesn't get mistaken for paper.
  const cell = Math.max(12, Math.round(Math.max(w, h) / 24));
  const gw = Math.ceil(w / cell);
  const gh = Math.ceil(h / cell);
  const raw = new Float32Array(gw * gh);
  const buf: number[] = [];
  for (let gy = 0; gy < gh; gy += 1) {
    for (let gx = 0; gx < gw; gx += 1) {
      buf.length = 0;
      const x1 = Math.min(w, (gx + 1) * cell);
      const y1 = Math.min(h, (gy + 1) * cell);
      const step = cell > 24 ? 2 : 1;
      for (let y = gy * cell; y < y1; y += step) for (let x = gx * cell; x < x1; x += step) buf.push(v[y * w + x] ?? 255);
      buf.sort((a, b) => a - b);
      raw[gy * gw + gx] = buf[Math.floor(buf.length * 0.85)] ?? 255;
    }
  }
  const bg = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy += 1) {
    for (let gx = 0; gx < gw; gx += 1) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const yy = gy + dy;
          const xx = gx + dx;
          if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) m = Math.max(m, raw[yy * gw + xx] ?? 0);
        }
      }
      bg[gy * gw + gx] = m;
    }
  }
  const bgAt = (x: number, y: number) => {
    // Bilinear between cell centres, so the paper level changes smoothly across the page.
    const fx = Math.max(0, Math.min(gw - 1, x / cell - 0.5));
    const fy = Math.max(0, Math.min(gh - 1, y / cell - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(gw - 1, x0 + 1);
    const y1 = Math.min(gh - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const a = bg[y0 * gw + x0] ?? 255;
    const b = bg[y0 * gw + x1] ?? 255;
    const c = bg[y1 * gw + x0] ?? 255;
    const e = bg[y1 * gw + x1] ?? 255;
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty;
  };

  // 4. Darkness relative to the local paper becomes the alpha channel.
  const s = Math.max(0, Math.min(100, sensitivity)) / 100;
  const lo = 0.2 - 0.16 * s; // 0.20 strict … 0.04 faint
  const hi = lo + 0.22;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = y * w + x;
      const i = p * 4;
      const paper = Math.max(1, bgAt(x, y));
      const dark = (paper - (v[p] ?? 255)) / paper;
      const t = Math.max(0, Math.min(1, (dark - lo) / (hi - lo)));
      const alpha = Math.round(t * (d[i + 3] ?? 255));
      d[i + 3] = alpha;
      if (alpha > 0) {
        // Deepen the ink but keep its hue (blue stays blue).
        d[i] = Math.round((d[i] ?? 0) * 0.55);
        d[i + 1] = Math.round((d[i + 1] ?? 0) * 0.55);
        d[i + 2] = Math.round((d[i + 2] ?? 0) * 0.65);
      }
    }
  }
  return { mode: "cleaned", box: inkBox(d, w, h, 90) };
}

/** Bounding box of the ink, ignoring stray specks at the edges (0.4% of ink trimmed per side). */
export function inkBox(d: Uint8ClampedArray, w: number, h: number, minAlpha: number): SignatureBox | null {
  const cols = new Uint32Array(w);
  const rows = new Uint32Array(h);
  let total = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if ((d[(y * w + x) * 4 + 3] ?? 0) > minAlpha) {
        cols[x] = (cols[x] ?? 0) + 1;
        rows[y] = (rows[y] ?? 0) + 1;
        total += 1;
      }
    }
  }
  if (total < 25) return null;
  const cut = Math.floor(total * 0.004);
  const edge = (arr: Uint32Array, fromEnd: boolean) => {
    let acc = 0;
    for (let k = 0; k < arr.length; k += 1) {
      const idx = fromEnd ? arr.length - 1 - k : k;
      acc += arr[idx] ?? 0;
      if (acc > cut) return idx;
    }
    return fromEnd ? arr.length - 1 : 0;
  };
  const x0 = edge(cols, false);
  const x1 = edge(cols, true);
  const y0 = edge(rows, false);
  const y1 = edge(rows, true);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
