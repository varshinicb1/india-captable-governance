"use client";

import { useEffect, useRef, useState } from "react";

/** Finger or mouse signature pad. Exports a small PNG data URL (ink is always dark, on transparent). */
export function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current!;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    c.width = w * ratio;
    c.height = h * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = "#111827";
  }, []);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const finish = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    const c = ref.current!;
    // Export at a fixed small size so the stored signature stays well under the size limit.
    const out = document.createElement("canvas");
    out.width = 480;
    out.height = Math.round((480 * c.height) / c.width);
    out.getContext("2d")!.drawImage(c, 0, 0, out.width, out.height);
    onChange(out.toDataURL("image/png"));
  };

  return (
    <div className="space-y-1.5">
      <canvas
        ref={ref}
        aria-label="Signature pad: draw your signature"
        className="h-36 w-full touch-none rounded-xl border border-dashed border-line-strong bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          last.current = pos(e);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const p = pos(e);
          const ctx = ref.current!.getContext("2d")!;
          ctx.beginPath();
          ctx.moveTo(last.current!.x, last.current!.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          last.current = p;
          if (empty) setEmpty(false);
        }}
        onPointerUp={finish}
        onPointerLeave={finish}
      />
      <div className="flex justify-between text-xs text-fg-muted">
        <span>{empty ? "Draw with your finger or mouse" : "Looks good"}</span>
        <button
          type="button"
          className="underline cursor-pointer"
          onClick={() => {
            const c = ref.current!;
            c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
            setEmpty(true);
            onChange(null);
          }}
        >
          Clear
        </button>
      </div>
    </div>
  );
}
