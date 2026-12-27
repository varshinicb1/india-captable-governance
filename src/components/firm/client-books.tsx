"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { NeedsCount } from "@/lib/books/client";
import type { NeedsYou } from "@/lib/books/needs-you";
import { plural } from "@/lib/books/format";
import { missingLine, NeedsList } from "@/components/books/needs-list";
import { textLink } from "@/components/books/daily-parts";
import { api } from "./shared";

export interface ClientBooks {
  startupId: string;
  slug: string;
  needsYou: NeedsCount | null;
}

/** Which clients have books this person may open. Asked for after the page is up, and silent if it fails. */
export function useClientBooks(): Map<string, ClientBooks> {
  const [books, setBooks] = useState<Map<string, ClientBooks>>(new Map());
  useEffect(() => {
    let on = true;
    api<{ clients: ClientBooks[] }>("/api/firm/books").then((r) => on && setBooks(new Map(r.clients.map((c) => [c.startupId, c]))), () => {});
    return () => {
      on = false;
    };
  }, []);
  return books;
}

/** The counts MyCA sent, or just the name of the list while it sends none. */
export function countLine(n: NeedsCount | null): string {
  if (!n) return "Needs you in the books";
  const bits = [n.drafts > 0 && plural(n.drafts, "draft"), n.exceptions > 0 && `${n.exceptions} to sort out`, n.remindersDue > 0 && `${plural(n.remindersDue, "reminder")} due`].filter(Boolean);
  return bits.length > 0 ? `Books: ${bits.join(", ")}` : "Books: nothing waiting";
}

const SHUT = {
  consent: "Open this client's books once and agree to MyCA's privacy notice. Then the list shows here.",
  not_linked: "This client's books aren't connected any more.",
  busy: "The books were opened too many times just now. Try again in a minute.",
  down: "Books isn't answering, so the list can't show right now.",
} as const;

/** One client's list. It is loaded when that client is opened, never for all clients at once. */
export function ClientNeeds({ slug }: { slug: string }) {
  const [needs, setNeeds] = useState<NeedsYou | null>(null);
  useEffect(() => {
    let on = true;
    api<NeedsYou>(`/api/startups/${slug}/books/needs-you`).then((r) => on && setNeeds(r), () => on && setNeeds({ state: "down" }));
    return () => {
      on = false;
    };
  }, [slug]);
  return (
    <section className="mb-4 whitespace-normal" aria-live="polite">
      <h3 className="text-[14px] font-semibold text-fg">Needs you in the books</h3>
      {!needs && <p className="py-2 text-[13px] text-fg-muted">Opening the books…</p>}
      {needs && needs.state !== "ready" && <p className="py-2 text-[13px] text-fg-secondary">{SHUT[needs.state]}</p>}
      {needs?.state === "ready" && (
        <>
          {needs.rows.length > 0 ? <NeedsList rows={needs.rows} /> : needs.missing.length === 0 && <p className="py-2 text-[13px] text-fg-secondary">Nothing needs you right now.</p>}
          {needs.missing.length > 0 && <p className="py-2 text-[13px] text-fg-muted">{missingLine(needs.missing)}</p>}
        </>
      )}
      <Link href={`/books/${slug}`} className={textLink}>Open the books</Link>
    </section>
  );
}
