"use client";

import { toast } from "sonner";

export function CopyButton({ text, children, className }: { text: string; children: string; className: string }) {
  const copy = () => navigator.clipboard.writeText(text).then(() => toast.success("Copied"), () => toast.error("Couldn't copy. Select the words and copy them yourself."));
  return <button type="button" className={className} onClick={() => void copy()}>{children}</button>;
}
