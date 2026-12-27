import Link from "next/link";
import { BookOpen } from "lucide-react";
import type { BooksDoor } from "@/lib/books/door";

/** The pointer from capital and the old records to Books. */
export function BooksCard({ door }: { door: BooksDoor }) {
  const label = door.linked ? "Open Books" : "Start your books";
  return (
    <aside className="surface-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-surface-subtle text-fg-secondary">
        <BookOpen className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-fg">{door.linked ? "New entries go in Books" : "Keep your books here too"}</p>
        <p className="mt-0.5 text-[13px] text-fg-muted">
          {door.linked ? "Sales, bills, the bank and GST are there." : "See the bank, what customers owe and your GST next to the cap table."}
        </p>
      </div>
      {door.href.startsWith("/") ? (
        <Link href={door.href} className="btn btn-secondary shrink-0">{label}</Link>
      ) : (
        <a href={door.href} target="_blank" rel="noopener noreferrer" className="btn btn-secondary shrink-0">{label}</a>
      )}
    </aside>
  );
}
