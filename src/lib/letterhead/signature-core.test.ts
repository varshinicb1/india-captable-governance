import { describe, expect, it } from "vitest";
import { extractSignature } from "./signature-core";

type Rgba = [number, number, number, number];

/** A w×h image with paper from `paper(x,y)` and a scribble of `ink` across the middle. */
function make(w: number, h: number, paper: (x: number, y: number) => Rgba, ink: Rgba, thickness = 3) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const onStroke = x > w * 0.2 && x < w * 0.8 && Math.abs(y - (h / 2 + Math.sin(x / 9) * h * 0.15)) < thickness;
      const c = onStroke ? ink : paper(x, y);
      d.set(c, (y * w + x) * 4);
    }
  }
  return d;
}

const white = (): Rgba => [250, 250, 248, 255];
const inside = (box: { x: number; y: number; w: number; h: number } | null, w: number, h: number) => {
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(Math.floor(w * 0.2) - 2);
  expect(box!.x + box!.w).toBeLessThanOrEqual(Math.ceil(w * 0.8) + 2);
  expect(box!.h).toBeLessThan(h * 0.6);
};

describe("signature extraction", () => {
  it("keeps a transparent PNG with black ink (the old code rejected these)", () => {
    const w = 300;
    const h = 120;
    const d = make(w, h, () => [0, 0, 0, 0], [10, 10, 10, 255]);
    const r = extractSignature(d, w, h);
    expect(r.mode).toBe("transparent");
    inside(r.box, w, h);
  });

  it("finds dark ink on white paper", () => {
    const w = 400;
    const h = 160;
    const r = extractSignature(make(w, h, white, [20, 20, 30, 255]), w, h);
    expect(r.mode).toBe("cleaned");
    inside(r.box, w, h);
  });

  it("finds light-blue ballpoint on off-white paper", () => {
    const w = 400;
    const h = 160;
    const r = extractSignature(make(w, h, () => [236, 230, 214, 255], [120, 150, 215, 255]), w, h);
    inside(r.box, w, h);
  });

  it("ignores a phone shadow across the page", () => {
    const w = 600;
    const h = 300;
    // Paper fades from bright on the left to a grey shadow on the right.
    const shadow = (x: number): Rgba => {
      const v = Math.round(245 - (x / w) * 95);
      return [v, v, v - 4, 255];
    };
    const r = extractSignature(make(w, h, shadow, [35, 35, 60, 255]), w, h);
    inside(r.box, w, h);
  });

  it("reports no ink on a blank page instead of picking up grain", () => {
    const w = 200;
    const h = 100;
    const grain = (x: number, y: number): Rgba => {
      const v = 240 + ((x * 7 + y * 13) % 9);
      return [v, v, v, 255];
    };
    expect(extractSignature(make(w, h, grain, [245, 245, 245, 255]), w, h).box).toBeNull();
  });
});
