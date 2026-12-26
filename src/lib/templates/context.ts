import type { CompanyLetterhead } from "@/lib/ops/store";
import { DIRECTOR_ROLES, isDirector, primarySignatory, type OrgMember } from "@/lib/org/types";
import { financialYear, todayIso, type RenderContext, type TemplateDef } from "./engine";

export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu and Kashmir", "Ladakh", "Puducherry", "Chandigarh",
];

export function stateFromAddress(address: string): string {
  const lower = address.toLowerCase();
  return INDIAN_STATES.find((s) => lower.includes(s.toLowerCase())) ?? "";
}

export function cityFromAddress(address: string): string {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  const pinIdx = parts.findIndex((p) => /\b\d{6}\b/.test(p));
  if (pinIdx > 0) {
    const atPin = parts[pinIdx]!.replace(/\b\d{6}\b/, "").trim();
    // "Karnataka 560102" -> the city is the part before the state.
    if (atPin && INDIAN_STATES.some((s) => s.toLowerCase() === atPin.toLowerCase())) return parts[pinIdx - 1] ?? "";
    return atPin || parts[pinIdx - 1]!;
  }
  return parts.length >= 3 ? parts[parts.length - 3]! : parts[0] ?? "";
}

function personCtx(m: OrgMember | null | undefined, fallbackName = "", fallbackTitle = "") {
  return {
    name: m?.fullName || fallbackName,
    title: m?.designation || fallbackTitle,
    din: m?.din ?? "",
    email: m?.email ?? "",
    pan: m?.pan ?? "",
    address: m?.address ?? "",
  };
}

/** Everything a template can read without the user typing it: company, signatories, directors, dates. */
export function buildTemplateContext(lh: CompanyLetterhead, org: OrgMember[], now = new Date()): RenderContext {
  const directors = org.filter(isDirector);
  const sig = primarySignatory(org, "all") ?? directors[0] ?? null;
  const second =
    org
      .filter((m) => m.id !== sig?.id && (m.isSignatory || DIRECTOR_ROLES.includes(m.role)))
      .sort((a, b) => a.signOrder - b.signOrder)[0] ?? null;
  const design = lh.design;
  return {
    company: {
      name: lh.companyName,
      cin: design?.entityType === "llp" ? design.llpin || lh.cin : lh.cin,
      llpin: design?.llpin ?? "",
      gstin: lh.gstin,
      pan: design?.pan ?? "",
      tan: design?.tan ?? "",
      address: lh.registeredAddress,
      corporateAddress: design?.corporateAddress || lh.registeredAddress,
      city: cityFromAddress(lh.registeredAddress),
      state: stateFromAddress(lh.registeredAddress),
      email: lh.email,
      phone: lh.phone,
      website: lh.website,
      jurisdiction: lh.jurisdiction,
      entityType: design?.entityType === "llp" ? "LLP" : "Company",
    },
    signatory: personCtx(sig, lh.signatoryName, lh.signatoryTitle || "Director"),
    secondSignatory: personCtx(second),
    directors: directors.map((d) => `${d.fullName}${d.din ? ` (DIN: ${d.din})` : ""}`).join("\n"),
    directorCount: String(directors.length || ""),
    boardChair: (directors[0] ?? sig)?.fullName ?? lh.signatoryName,
    today: todayIso(now),
    fy: financialYear(now),
  };
}

export function initialValues(tpl: TemplateDef, ctx: RenderContext, resolve: (d: string) => string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of tpl.fields) {
    const d = f.default ?? "";
    if (d.startsWith("=")) out[f.key] = resolve(d.slice(1));
    else if (f.type === "date" && d === "today") out[f.key] = String(ctx.today ?? "");
    else if (f.type === "toggle") out[f.key] = d || "no";
    else if (f.type === "select" && !d && f.options?.length) out[f.key] = f.options[0]!;
    else out[f.key] = d;
  }
  return out;
}
