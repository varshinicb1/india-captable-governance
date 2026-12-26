"use client";

import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

/** Copies the text already on the page, so the format is sent once and works as plain text without JavaScript. */
export function CopyButton({ targetId, label = "Copy the format" }: { targetId: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "selected">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  async function copy() {
    const el = document.getElementById(targetId);
    if (!el) return;
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(el.innerText.trim());
      setState("copied");
    } catch {
      // Clipboard blocked (old browser or permission): select it, so one more tap copies it.
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setState("selected");
    }
    timer.current = setTimeout(() => setState("idle"), 4000);
  }

  return (
    <button type="button" onClick={copy} className="btn btn-secondary h-11 px-5 text-[14px]">
      {state === "copied" ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "selected" ? "Selected, now copy" : label}</span>
    </button>
  );
}
