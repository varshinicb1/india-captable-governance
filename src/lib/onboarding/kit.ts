/**
 * The "company kit": the branded starter documents generated during onboarding from the few things the
 * person typed (company details, logo, founders). Pure: rendering only, no fetching or saving, so the same code
 * runs in the browser and in tests.
 *
 * Every document comes out on the company's letterhead with its real saved details. Anything only the person
 * can supply later (the other party to an NDA, a new hire's name, the bank) prints as a fill-in line, never as a
 * raw placeholder like [company.cin] or [advisorName].
 */
import { renderTemplate, type RenderContext, type TemplateDef } from "@/lib/templates/engine";
import { initialValues } from "@/lib/templates/context";
import { lookup } from "@/lib/templates/engine";

export interface KitFounder {
  name: string;
  designation: string;
  /** Shareholding in percent, if known. */
  equityPct?: number | null;
  isDirector: boolean;
}

export interface KitDocSpec {
  /** Template id in the library. */
  templateId: string;
  /** Title in the kit (the library title is used when omitted). */
  title?: string;
  /** Why it's in the kit, in one line. */
  why: string;
  group: "Board" | "Founders" | "People" | "Contracts" | "Policies" | "Firm";
  /** Values to set on top of the template's own defaults. */
  values?: (input: KitInput, ctx: RenderContext) => Record<string, string>;
  /** Leave it out of the kit when this returns false. */
  when?: (input: KitInput) => boolean;
}

export interface KitInput {
  kind: "founder" | "practice";
  founders: KitFounder[];
  /** For a CA/CS firm generating a client's engagement letter. */
  clientName?: string;
}

/** Shown on fill-in lines in place of anything only the person can supply. */
export const BLANK = "____________";

const founderLines = (input: KitInput) =>
  input.founders
    .filter((f) => f.name.trim())
    .map((f) => [f.name.trim(), f.designation.trim() || "Founder", f.equityPct ? `${f.equityPct}%` : ""].filter(Boolean).join(", "))
    .join("\n");

const directorLines = (input: KitInput) =>
  input.founders
    .filter((f) => f.isDirector && f.name.trim())
    .map((f) => f.name.trim())
    .join("\n");

/** Starter documents for a new company. Order is the order in the kit. */
export const FOUNDER_KIT: KitDocSpec[] = [
  {
    templateId: "br-first-auditor",
    title: "Board resolution: appoint the first auditor",
    why: "Must be passed within 30 days of incorporation (Companies Act, s.139(6)).",
    group: "Board",
  },
  {
    templateId: "br-bank-account",
    title: "Board resolution: open the bank account",
    why: "Every bank asks for this to open a current account.",
    group: "Board",
    values: (i): Record<string, string> => (directorLines(i) ? { signers: directorLines(i) } : {}),
  },
  {
    templateId: "br-authorised-signatory",
    title: "Board resolution: authorised signatory",
    why: "Lets one person sign GST, tax and MCA filings for the company.",
    group: "Board",
    values: (_i, ctx) => signatoryAs("person", ctx),
  },
  {
    templateId: "founders-agreement",
    why: "Equity split, vesting and what happens if a founder leaves.",
    group: "Founders",
    when: (i) => i.founders.filter((f) => f.name.trim()).length >= 2,
    values: (i) => ({ founders: founderLines(i) }),
  },
  {
    templateId: "br-esop-plan",
    title: "Board resolution: ESOP plan outline",
    why: "Sets aside an option pool before your first hires.",
    group: "Founders",
  },
  {
    templateId: "offer-letter",
    why: "Ready for your first hire: fill in the name and salary.",
    group: "People",
  },
  {
    templateId: "confidentiality-ip-assignment",
    title: "Confidentiality and IP assignment",
    why: "Makes sure the company owns what employees build.",
    group: "People",
  },
  {
    templateId: "nda-mutual",
    title: "Mutual NDA",
    why: "For conversations with partners, vendors and investors.",
    group: "Contracts",
  },
  { templateId: "leave-policy", why: "Leave, holidays and carry-forward rules.", group: "Policies" },
  { templateId: "expense-policy", why: "What staff can spend and how they claim it.", group: "Policies" },
  {
    templateId: "posh-policy",
    title: "POSH policy",
    why: "Required by law once you have 10 or more employees.",
    group: "Policies",
  },
  { templateId: "privacy-policy", why: "Needed before you collect any customer data (DPDP Act, 2023).", group: "Policies" },
];

/** A CA/CS firm's own kit, plus one engagement letter per client. */
export const PRACTICE_KIT: KitDocSpec[] = [
  {
    templateId: "professional-engagement",
    title: "Engagement letter (template)",
    why: "Your standard engagement terms on your firm letterhead.",
    group: "Firm",
  },
  { templateId: "nda-mutual", title: "Mutual NDA", why: "For new client conversations.", group: "Contracts" },
  { templateId: "privacy-policy", why: "How your firm handles client data (DPDP Act, 2023).", group: "Policies" },
  { templateId: "leave-policy", why: "For your firm's staff.", group: "Policies" },
];

export function kitFor(input: KitInput): KitDocSpec[] {
  return (input.kind === "practice" ? PRACTICE_KIT : FOUNDER_KIT).filter((d) => !d.when || d.when(input));
}

export interface KitDocument {
  templateId: string;
  title: string;
  why: string;
  group: KitDocSpec["group"];
  docCategory: TemplateDef["docCategory"];
  text: string;
  /** Labels of the fields left as fill-in lines (e.g. "Candidate's name"). */
  toFill: string[];
}

/**
 * Renders one kit document. Fields with a value from the company, its people or the template's own defaults
 * are filled in; anything else becomes a fill-in line, so no [placeholder] ever reaches the page.
 */
export function renderKitDocument(spec: KitDocSpec, tpl: TemplateDef, ctx: RenderContext, input: KitInput): KitDocument {
  const values = { ...initialValues(tpl, ctx, (p) => lookup(ctx, p)), ...(spec.values?.(input, ctx) ?? {}) };
  // "Who reports to / who operates net banking" default to the company's main signatory.
  for (const f of tpl.fields) {
    if (f.type === "person" && !values[f.key] && SIGNATORY_DEFAULT_KEYS.has(f.key)) Object.assign(values, signatoryAs(f.key, ctx));
  }
  const { text, missing } = renderTemplate(tpl.body, { ...ctx, ...values });
  const labels = new Map(tpl.fields.map((f) => [f.key, f.label]));
  let filled = fillBlanks(text, missing);
  let stillMissing = missing;
  // A CA/CS firm (or a company not yet incorporated) has no CIN: drop the empty CIN mentions instead of
  // leaving a blank line the reader can't fill.
  if (missing.includes("company.cin")) {
    filled = filled
      .replace(new RegExp(`\\s*\\((?:CIN|LLPIN)[: ]+${BLANK}\\)`, "g"), "")
      .replace(new RegExp(`,?\\s*(?:with |having )?(?:CIN|LLPIN)[: ]+${BLANK}`, "g"), "")
      .replace(new RegExp(`^(?:CIN|LLPIN): ${BLANK}\\n`, "gm"), "");
    if (!new RegExp(`(?:CIN|LLPIN)[: ]+${BLANK}`).test(filled)) stillMissing = missing.filter((m) => m !== "company.cin");
  }
  return {
    templateId: tpl.id,
    title: spec.title ?? tpl.title,
    why: spec.why,
    group: spec.group,
    docCategory: tpl.docCategory,
    text: filled,
    toFill: [...new Set(stillMissing.map((m) => labels.get(m) ?? labels.get(m.split("_")[0]!) ?? humanise(m)))],
  };
}

const SIGNATORY_DEFAULT_KEYS = new Set(["reportsTo", "netBanking", "person", "grievanceOfficer"]);

function signatoryAs(key: string, ctx: RenderContext): Record<string, string> {
  const name = lookup(ctx, "signatory.name");
  if (!name) return {};
  return {
    [key]: name,
    [`${key}_title`]: lookup(ctx, "signatory.title"),
    [`${key}_din`]: lookup(ctx, "signatory.din"),
    [`${key}_email`]: lookup(ctx, "signatory.email"),
  };
}

function humanise(path: string): string {
  const last = path.split(".").pop() ?? path;
  return last.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Replaces the engine's [path] markers for missing values with a fill-in line. */
export function fillBlanks(text: string, missing: string[]): string {
  let out = text;
  for (const m of missing) out = out.split(`[${m}]`).join(BLANK);
  return out;
}

/**
 * Anything that looks like an unfilled template token: [company.cin], [advisorName], {{x}}.
 * Signature lines ([[sign:Name|Title]]) and ordinary bracketed words like "[optional]" with spaces are fine.
 */
export function leftoverTokens(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\{\{[^}]*\}\}/g)) out.add(m[0]);
  for (const m of text.replace(/\[\[sign:[^\]]*\]\]/g, "").matchAll(/\[([A-Za-z_][\w]*(?:\.[\w]+)*)\]/g)) out.add(m[0]);
  return [...out];
}
