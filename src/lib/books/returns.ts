/** What tax returns are, and what they are called on screen. No tax is worked out here. */

export type TaxKind = "gstr1" | "gstr3b" | "gstr4" | "gstr9" | "cmp08" | "pmt06" | "tds-pay" | "tds-return" | "pf-esi";

/** The kind of return a title of ours, or MyCA's `returnType`, is about. Null when it isn't GST, TDS or PF. */
export function taxKind(text: string): TaxKind | null {
  const t = text.toUpperCase().replace(/_/g, " ");
  if (/\bGSTR[- ]?1\b/.test(t)) return "gstr1";
  if (/\bGSTR[- ]?3B\b/.test(t)) return "gstr3b";
  if (/\bGSTR[- ]?4\b/.test(t)) return "gstr4";
  if (/\bCMP[- ]?0?8\b/.test(t)) return "cmp08";
  if (/\bPMT[- ]?0?6\b/.test(t)) return "pmt06";
  if (/\bGSTR[- ]?9C?\b/.test(t)) return "gstr9";
  if (/\bADVANCE TAX\b/.test(t)) return null;
  if (/\b(24Q|26Q|27Q|FORM 1(38|40|44))\b/.test(t) || (/\bTDS\b/.test(t) && /\b(RETURNS?|STATEMENTS?|QUARTERLY)\b/.test(t))) return "tds-return";
  if (/\bTDS\b/.test(t)) return "tds-pay";
  if (/\b(PF|EPF|ESI|ESIC|ECR)\b/.test(t)) return "pf-esi";
  return null;
}

/** "2026-12" -> "December". Anything else is shown the way MyCA wrote it. */
export function monthName(period: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return period;
  return new Date(`${period}-15T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" });
}

/** What it is, then the form's own name in brackets for whoever knows it by that. */
const NAMES: Record<TaxKind, { name: string; form?: string; ownPeriod?: true }> = {
  gstr1: { name: "Sales return", form: "GSTR-1" },
  gstr3b: { name: "GST summary and payment", form: "GSTR-3B" },
  gstr4: { name: "Yearly return for shops on composition", form: "GSTR-4", ownPeriod: true },
  gstr9: { name: "Yearly GST return", form: "GSTR-9" },
  cmp08: { name: "Quarterly tax for shops on composition", form: "CMP-08", ownPeriod: true },
  pmt06: { name: "GST payment", form: "PMT-06" },
  "tds-pay": { name: "TDS payment" },
  "tds-return": { name: "TDS return" },
  "pf-esi": { name: "PF and ESI payment" },
};

const called = (kind: TaxKind, period: string | null, written: string): string => {
  const { name, ownPeriod, ...n } = NAMES[kind];
  const form = /GSTR[-_ ]?9C/i.test(written) ? "GSTR-9C" : n.form;
  return [name, period && !ownPeriod && `for ${period}`, form && `(${form})`].filter(Boolean).join(" ");
};

export function plainReturn(d: { returnType: string; returnLabel?: string | null; period: string }): string {
  const kind = taxKind(d.returnType);
  return kind ? called(kind, monthName(d.period), d.returnType) : `${d.returnLabel || d.returnType} for ${monthName(d.period)}`;
}

/** The same names for the GST dates in our own calendar. Any title it can't read for certain stays as it is. */
export function plainTitle(title: string): string {
  const kind = taxKind(title);
  if (kind !== "gstr1" && kind !== "gstr3b" && kind !== "gstr9") return title;
  if (title.includes("&")) return title;
  const period = /\bfor (January|February|March|April|May|June|July|August|September|October|November|December)\b/.exec(title)?.[1] ?? /\bFY \d{4}-\d{2}\b/.exec(title)?.[0] ?? null;
  return called(kind, period, title);
}
