"use client";

import type { DocumentFormat, DocumentKindId } from "./documents";

/**
 * Puts a document the browser just built on the audit trail, before it is saved. Throws when the
 * entry can't be written, so callers stop and the file never leaves without its record.
 *
 *   const blob = await buildPdf(...);
 *   await logGeneratedDocument({ kind: "board_pack", title: "Board pack", format: "pdf", startupSlug, content: blob });
 *   save(blob);
 */
export async function logGeneratedDocument(input: {
  kind: DocumentKindId;
  title: string;
  format: DocumentFormat;
  startupSlug?: string | null;
  asOf?: string;
  /** The file itself; only its SHA-256 is sent, so a copy can later be matched to this entry. */
  content?: Blob | string | null;
}): Promise<{ ref: string }> {
  let sha256: string | undefined;
  if (input.content && typeof crypto !== "undefined" && crypto.subtle) {
    try {
      const bytes = typeof input.content === "string" ? new TextEncoder().encode(input.content) : new Uint8Array(await input.content.arrayBuffer());
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch {
      sha256 = undefined;
    }
  }
  const res = await fetch("/api/audit/document", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: input.kind,
      title: input.title.slice(0, 200),
      format: input.format,
      ...(input.startupSlug ? { startupSlug: input.startupSlug } : {}),
      ...(input.asOf ? { asOf: input.asOf } : {}),
      ...(sha256 ? { sha256 } : {}),
    }),
  });
  const j = (await res.json().catch(() => ({}))) as { ref?: string; error?: string };
  if (!res.ok || !j.ref) throw new Error(j.error ?? "Couldn't record this download in the audit trail, so it was stopped. Try again.");
  return { ref: j.ref };
}
