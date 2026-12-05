/**
 * Template library engine.
 *
 * Templates live as plain Markdown files in public/doc-templates/t/<id>.md and are fetched on demand,
 * so the library can grow to hundreds of documents without adding to the Worker bundle.
 *
 * File format:
 *   ---json
 *   { "id": "...", "title": "...", "fields": [...] }
 *   ---
 *   Body text with {{placeholders}}.
 *
 * Body syntax (deliberately tiny):
 *   {{key}}                    value of a field or context path (company.name, signatory.title, today)
 *   {{key|money}}              ₹1,00,000 (Indian grouping)
 *   {{key|words}}              Rupees One Lakh only
 *   {{key|num}}                1,00,000
 *   {{key|date}}               3 December 2026
 *   {{key|upper}} {{key|lower}}
 *   {{key|list}}               one numbered line per line of input
 *   {{key|bullets}}            one "•" line per line of input
 *   {{key|or:fallback text}}   fallback when empty
 *   {{#if key}}..{{else}}..{{/if}}           truthy test ("", "no", "false", "0" are false)
 *   {{#if key == "value"}}..{{/if}}          equality test (also !=)
 *   {{#unless key}}..{{/unless}}
 */

export type FieldType =
  | "text"
  | "textarea"
  | "date"
  | "money"
  | "number"
  | "percent"
  | "select"
  | "toggle"
  | "person";

export interface TemplateField {
  key: string;
  label: string;
  type?: FieldType;
  placeholder?: string;
  help?: string;
  /** Literal default, or a context path such as "company.name" when it starts with "=". */
  default?: string;
  options?: string[];
  required?: boolean;
  /** Only show this field when another field is truthy (or equals a value: "key=value"). */
  showIf?: string;
  /** For person fields: which org roles to offer first. */
  roles?: string[];
  /** Advanced fields sit behind "More options" so the first view stays short. */
  advanced?: boolean;
}

export interface TemplateMeta {
  id: string;
  title: string;
  summary: string;
  /** Library shelf, e.g. "agreements", "people", "board". */
  shelf: string;
  /** Vault category used when saving. */
  docCategory: "hr" | "cs" | "legal";
  /** Short legal basis shown on the card, e.g. "Companies Act 2013, s.161". */
  law?: string;
  tags?: string[];
  popular?: boolean;
  /** Who usually signs: "company", "both", "board", "shareholders", "individual". */
  signing?: string;
  /** Typical stamp duty / filing note shown under the preview. */
  filingNote?: string;
  /** A calculator that adds computed values (salary structure, payslip, settlement) to the context. */
  calc?: "salary" | "payslip" | "fnf";
  /** What this document is not, or cannot do (shown on the document screen). */
  isNot?: string;
  /** When to get a CA, CS or lawyer to review before use. */
  review?: string;
  /** Law that changed recently or is unsettled, stated plainly instead of guessed. */
  unsettled?: string;
  /** Primary sources the wording relies on. */
  sources?: string[];
}

export interface TemplateDef extends TemplateMeta {
  fields: TemplateField[];
  body: string;
}

export interface TemplateIndexEntry extends TemplateMeta {
  fieldCount: number;
}

export interface TemplateShelf {
  id: string;
  label: string;
  blurb: string;
}

export const TEMPLATE_SHELVES: TemplateShelf[] = [
  { id: "agreements", label: "Agreements", blurb: "NDAs, MoUs, services, leases, loans" },
  { id: "partners", label: "Partners & sales", blurb: "Commission, revenue share, referral, reseller" },
  { id: "people", label: "People", blurb: "Offers, appointments, commission plans, exits" },
  { id: "advisors", label: "Advisors & consultants", blurb: "Advisors, consultants, freelancers, interns" },
  { id: "founders", label: "Founders & equity", blurb: "Founder terms, ESOPs, term sheets, transfers" },
  { id: "board", label: "Board resolutions", blurb: "Every common board resolution, ready to sign" },
  { id: "shareholders", label: "Shareholder resolutions", blurb: "Ordinary and special resolutions" },
  { id: "meetings", label: "Notices & minutes", blurb: "Board and general meetings, consents" },
  { id: "directors", label: "Directors & officers", blurb: "Consents, declarations, resignations, authorities" },
  { id: "policies", label: "Policies", blurb: "Privacy, POSH, leave, expenses, IT use" },
];

/* ------------------------------------------------------------------ parsing */

export function parseTemplateFile(raw: string): TemplateDef {
  const text = raw.replace(/^﻿/, "").replace(/\r\n/g, "\n");
  const m = /^---json\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error("Template is missing its ---json header.");
  const meta = JSON.parse(m[1]!) as Partial<TemplateDef>;
  if (!meta.id || !meta.title || !meta.shelf || !meta.docCategory) {
    throw new Error(`Template header needs id, title, shelf and docCategory (${meta.id ?? "unknown"}).`);
  }
  return {
    id: meta.id,
    title: meta.title,
    summary: meta.summary ?? "",
    shelf: meta.shelf,
    docCategory: meta.docCategory,
    law: meta.law,
    tags: meta.tags ?? [],
    popular: meta.popular ?? false,
    signing: meta.signing,
    filingNote: meta.filingNote,
    calc: meta.calc,
    isNot: meta.isNot,
    review: meta.review,
    unsettled: meta.unsettled,
    sources: meta.sources,
    fields: (meta.fields ?? []).map((f) => ({ type: "text", ...f })),
    body: m[2]!.replace(/\s+$/, "") + "\n",
  };
}

/* ------------------------------------------------------------- formatting */

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n]!;
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", rest ? twoDigits(rest) : ""].filter(Boolean).join(" ");
}

/** Indian numbering: crore, lakh, thousand. */
export function numberToIndianWords(value: number): string {
  let n = Math.floor(Math.abs(value));
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${crore >= 100 ? numberToIndianWords(crore) : twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));
  return parts.join(" ");
}

export function rupeesInWords(value: number): string {
  // Round to whole paise first, so 10.999 reads "Eleven" and never "Ten and One Hundred Paise".
  const totalPaise = Math.round(Math.abs(value) * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;
  const head = `Rupees ${numberToIndianWords(rupees)}`;
  return paise ? `${head} and ${twoDigits(paise)} Paise only` : `${head} only`;
}

export function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "").replace(/^inr/i, "");
  if (!cleaned) return null;
  const lakhCrore = /^([\d.]+)(l|lakh|lakhs|cr|crore|crores|k)$/i.exec(cleaned);
  if (lakhCrore) {
    const base = Number(lakhCrore[1]);
    const unit = lakhCrore[2]!.toLowerCase();
    const mult = unit.startsWith("c") ? 1e7 : unit === "k" ? 1e3 : 1e5;
    return Number.isFinite(base) ? base * mult : null;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function formatIndianNumber(n: number): string {
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

/** Rupee amounts: whole rupees stay whole (₹1,00,000); anything with paise shows two decimals (₹1,234.50). */
export function formatIndianMoney(n: number): string {
  const paise = Math.round(n * 100);
  const whole = paise % 100 === 0;
  return (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function formatLongDate(raw: string): string {
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) {
    const [, y, mo, d] = iso;
    const month = MONTHS[Number(mo) - 1];
    if (month) return `${Number(d)} ${month} ${y}`;
  }
  return s;
}

export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Indian financial year label for a date, e.g. "2026-27". */
export function financialYear(now = new Date()): string {
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
}

function applyFilter(value: string, filter: string): string {
  const [name, ...argParts] = filter.split(":");
  const arg = argParts.join(":");
  switch (name!.trim()) {
    case "money": {
      const n = parseAmount(value);
      return n === null ? value : `₹${formatIndianMoney(n)}`;
    }
    case "num": {
      const n = parseAmount(value);
      return n === null ? value : formatIndianNumber(n);
    }
    case "words": {
      const n = parseAmount(value);
      return n === null ? value : rupeesInWords(n);
    }
    case "numwords": {
      const n = parseAmount(value);
      return n === null ? value : numberToIndianWords(n);
    }
    case "date":
      return formatLongDate(value);
    case "upper":
      return value.toUpperCase();
    case "lower":
      return value.toLowerCase();
    case "list":
      return value
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l, i) => `${i + 1}. ${l}`)
        .join("\n");
    case "bullets":
      return value
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => `• ${l}`)
        .join("\n");
    case "or":
      return value.trim() ? value : arg;
    default:
      return value;
  }
}

/* -------------------------------------------------------------- rendering */

export type RenderContext = Record<string, unknown>;

export function lookup(ctx: RenderContext, path: string): string {
  const parts = path.trim().split(".");
  let cur: unknown = ctx;
  for (const p of parts) {
    if (cur === null || cur === undefined || typeof cur !== "object") return "";
    cur = (cur as Record<string, unknown>)[p];
  }
  if (cur === null || cur === undefined) return "";
  if (typeof cur === "boolean") return cur ? "yes" : "";
  return String(cur);
}

export function isTruthy(v: string): boolean {
  const s = v.trim().toLowerCase();
  return s !== "" && s !== "no" && s !== "false" && s !== "0" && s !== "off";
}

function evalCondition(cond: string, ctx: RenderContext): boolean {
  const cmp = /^\s*([\w.]+)\s*(==|!=)\s*"([^"]*)"\s*$/.exec(cond);
  if (cmp) {
    const left = lookup(ctx, cmp[1]!).trim().toLowerCase();
    const right = cmp[3]!.trim().toLowerCase();
    return cmp[2] === "==" ? left === right : left !== right;
  }
  return isTruthy(lookup(ctx, cond));
}

type Node =
  | { kind: "text"; text: string }
  | { kind: "var"; expr: string }
  | { kind: "if"; cond: string; negate: boolean; yes: Node[]; no: Node[] };

const TOKEN = /\{\{\s*(#if|#unless|else|\/if|\/unless)?\s*([^}]*?)\s*\}\}/g;

function parseBody(body: string): Node[] {
  const root: Node[] = [];
  const stack: Array<{ node: Extract<Node, { kind: "if" }>; inElse: boolean }> = [];
  const push = (n: Node) => {
    const top = stack[stack.length - 1];
    if (!top) root.push(n);
    else (top.inElse ? top.node.no : top.node.yes).push(n);
  };
  let last = 0;
  for (const m of body.matchAll(TOKEN)) {
    const idx = m.index ?? 0;
    if (idx > last) push({ kind: "text", text: body.slice(last, idx) });
    last = idx + m[0].length;
    const tag = m[1];
    const rest = m[2] ?? "";
    if (tag === "#if" || tag === "#unless") {
      const node: Extract<Node, { kind: "if" }> = { kind: "if", cond: rest, negate: tag === "#unless", yes: [], no: [] };
      push(node);
      stack.push({ node, inElse: false });
    } else if (tag === "else") {
      const top = stack[stack.length - 1];
      if (top) top.inElse = true;
    } else if (tag === "/if" || tag === "/unless") {
      stack.pop();
    } else {
      push({ kind: "var", expr: rest });
    }
  }
  if (last < body.length) push({ kind: "text", text: body.slice(last) });
  return root;
}

type BlankFn = (path: string) => string;

function renderNodes(nodes: Node[], ctx: RenderContext, missing: Set<string>, blank?: BlankFn): string {
  let out = "";
  for (const n of nodes) {
    if (n.kind === "text") out += n.text;
    else if (n.kind === "var") {
      const [path, ...filters] = n.expr.split("|");
      let v = lookup(ctx, path!);
      for (const f of filters) v = applyFilter(v, f);
      if (!v.trim()) {
        missing.add(path!.trim());
        v = blank ? blank(path!.trim()) : `[${path!.trim()}]`;
      }
      out += v;
    } else {
      const ok = evalCondition(n.cond, ctx) !== n.negate;
      out += renderNodes(ok ? n.yes : n.no, ctx, missing, blank);
    }
  }
  return out;
}

export interface RenderResult {
  text: string;
  /** Placeholders that had no value; shown as [key] in the text. */
  missing: string[];
}

/**
 * Render a body. Missing values become `[path]`, or, when `labels` is given, a `[[blank:Label]]` marker that the
 * preview shows as a highlighted gap and exports print as a fill-in line.
 */
export function renderTemplate(body: string, ctx: RenderContext, labels?: Record<string, string>): RenderResult {
  const missing = new Set<string>();
  const blank = labels ? (p: string) => `[[blank:${(labels[p] ?? humanizePath(p)).replace(/[[\]|]/g, "")}]]` : undefined;
  const raw = renderNodes(parseBody(body), ctx, missing, blank);
  // Collapse the blank lines left behind by conditional blocks.
  const text = raw.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  return { text, missing: [...missing] };
}

export const CONTEXT_LABELS: Record<string, string> = {
  "company.name": "Company name",
  "company.cin": "Company CIN",
  "company.llpin": "LLPIN",
  "company.gstin": "Company GSTIN",
  "company.pan": "Company PAN",
  "company.tan": "Company TAN",
  "company.address": "Registered office address",
  "company.city": "City",
  "company.state": "State",
  "company.email": "Company email",
  "company.phone": "Company phone",
  "company.website": "Website",
  "signatory.name": "Signatory name",
  "signatory.title": "Signatory designation",
  "signatory.din": "Signatory DIN",
  "directors": "Directors",
  "boardChair": "Chairperson",
};

/** Friendly name for a placeholder path: "company.cin" -> "Company CIN", "cpName" -> "Cp name". */
const PERSON_LABELS: Record<string, string> = { title: "designation", din: "DIN", email: "email", address: "address", pan: "PAN" };

/** Labels for every value a template can ask for, so a gap shows as "Advisor's name" rather than [advisorName]. */
export function templateLabels(tpl: Pick<TemplateDef, "fields">): Record<string, string> {
  const out: Record<string, string> = { ...CONTEXT_LABELS };
  for (const f of tpl.fields) {
    const label = f.label.replace(/\s*\(.*?\)\s*$/, "");
    out[f.key] = label;
    if (f.type === "person") for (const [s, l] of Object.entries(PERSON_LABELS)) out[`${f.key}_${s}`] = `${label} ${l}`;
  }
  return out;
}

export function humanizePath(path: string): string {
  if (CONTEXT_LABELS[path]) return CONTEXT_LABELS[path]!;
  const last = path.split(".").pop() ?? path;
  const words = last.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Every placeholder path a body references (for validation). */
export function referencedPaths(body: string): string[] {
  const out = new Set<string>();
  const walk = (nodes: Node[]) => {
    for (const n of nodes) {
      if (n.kind === "var") out.add(n.expr.split("|")[0]!.trim());
      if (n.kind === "if") {
        const cmp = /^\s*([\w.]+)/.exec(n.cond);
        if (cmp) out.add(cmp[1]!);
        walk(n.yes);
        walk(n.no);
      }
    }
  };
  walk(parseBody(body));
  return [...out];
}

/** Check that the {{#if}} / {{/if}} tags balance. */
export function checkBalanced(body: string): boolean {
  let depth = 0;
  for (const m of body.matchAll(TOKEN)) {
    if (m[1] === "#if" || m[1] === "#unless") depth++;
    if (m[1] === "/if" || m[1] === "/unless") depth--;
    if (depth < 0) return false;
  }
  return depth === 0;
}

/** Fields visible for the current values. */
export function fieldVisible(field: TemplateField, values: Record<string, string>): boolean {
  if (!field.showIf) return true;
  const m = /^\s*([\w.]+)\s*(!=|=)?\s*(.*)$/.exec(field.showIf);
  if (!m) return true;
  const v = (values[m[1]!] ?? "").trim().toLowerCase();
  if (!m[2]) return isTruthy(v);
  const want = m[3]!.trim().toLowerCase();
  return m[2] === "=" ? v === want : v !== want;
}

/** Resolve a field default: "=company.name" reads the context, anything else is literal. */
export function resolveDefault(field: TemplateField, ctx: RenderContext): string {
  const d = field.default ?? "";
  if (d.startsWith("=")) return lookup(ctx, d.slice(1));
  if (field.type === "date" && d === "today") return lookup(ctx, "today");
  if (field.type === "toggle") return d || "no";
  if (field.type === "select" && !d && field.options?.length) return field.options[0]!;
  return d;
}

export const CONTEXT_PATHS = [
  "company.name", "company.cin", "company.gstin", "company.pan", "company.tan", "company.address",
  "company.city", "company.state", "company.email", "company.phone", "company.website", "company.jurisdiction",
  "company.entityType", "company.llpin",
  "signatory.name", "signatory.title", "signatory.din", "signatory.email",
  "secondSignatory.name", "secondSignatory.title", "secondSignatory.din",
  "directors", "directorCount", "boardChair",
  "today", "fy",
] as const;
