/** Glossary entries live in public/help/glossary.json so they cost the Worker nothing. */
export interface GlossaryTerm {
  term: string;
  area: string;
  short: string;
  long: string;
  link?: string;
}

let cache: Promise<GlossaryTerm[]> | null = null;

export function loadGlossary(): Promise<GlossaryTerm[]> {
  cache ??= fetch("/help/glossary.json")
    .then((r) => (r.ok ? (r.json() as Promise<{ terms: GlossaryTerm[] }>) : { terms: [] }))
    .then((j) => j.terms)
    .catch(() => {
      cache = null;
      return [];
    });
  return cache;
}

export function slugifyTerm(term: string): string {
  return term
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Matches a term by name first, then by its short and long text. */
export function searchGlossary(terms: GlossaryTerm[], query: string): GlossaryTerm[] {
  const q = query.trim().toLowerCase();
  if (!q) return terms;
  const byName = terms.filter((t) => t.term.toLowerCase().includes(q));
  const byText = terms.filter((t) => !byName.includes(t) && `${t.short} ${t.long} ${t.area}`.toLowerCase().includes(q));
  return [...byName, ...byText];
}
