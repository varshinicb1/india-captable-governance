import type { G2Data, G2Record } from "@/lib/registers/g2-schema";
import type { McaCompany, McaDirector } from "./types";

/**
 * Turns MCA data into proposed changes to a client's secretarial registers (directors and KMP, charges,
 * company profile). Pure: the route shows the plan, the person ticks what to apply, and only then is anything
 * written. Our own entries are never deleted; a director on our register but not on MCA becomes a note.
 */

export type DirectorData = G2Data<"director">;
export type ChargeData = G2Data<"charge">;

export interface SyncChange {
  key: string;
  kind: "director" | "charge" | "profile";
  action: "add" | "update";
  id?: string;
  /** Full record data to save (existing data merged with what MCA says). */
  data: Record<string, unknown>;
  title: string;
  detail: string;
}

export interface SyncNote {
  level: "warning" | "info";
  text: string;
}

export interface SyncPlan {
  changes: SyncChange[];
  notes: SyncNote[];
}

const DESIG: Array<[RegExp, DirectorData["designation"]]> = [
  [/managing director/i, "managing_director"],
  [/whole[- ]?time/i, "whole_time"],
  [/additional/i, "additional"],
  [/nominee/i, "nominee"],
  [/independent/i, "independent"],
  [/company secretary|^cs$/i, "cs"],
  [/chief financial|^cfo$/i, "cfo"],
  [/chief executive|^ceo$|^manager$/i, "ceo"],
];

export function mapDesignation(s: string): DirectorData["designation"] {
  for (const [re, v] of DESIG) if (re.test(s.trim())) return v;
  return "director";
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const fmt = (iso: string) => iso || "not given";

function findDirector(ours: Array<G2Record<"director">>, d: McaDirector) {
  if (d.din) {
    const byDin = ours.find((o) => o.data.din === d.din);
    if (byDin) return byDin;
  }
  const n = norm(d.name);
  return ours.find((o) => norm(o.data.name) === n && (!o.data.din || !d.din)) ?? null;
}

export function buildSyncPlan(records: G2Record[], mca: McaCompany, asOf: string): SyncPlan {
  const changes: SyncChange[] = [];
  const notes: SyncNote[] = [];
  const directors = records.filter((r): r is G2Record<"director"> => r.kind === "director");
  const charges = records.filter((r): r is G2Record<"charge"> => r.kind === "charge");
  const profile = records.find((r): r is G2Record<"profile"> => r.kind === "profile") ?? null;

  // ---------- Directors and KMP ----------
  const matched = new Set<string>();
  for (const d of mca.directors) {
    const mine = findDirector(directors, d);
    const designation = mapDesignation(d.designation);
    if (!mine) {
      if (!d.appointedOn) {
        notes.push({ level: "info", text: `${d.name}${d.din ? ` (DIN ${d.din})` : ""} is on MCA without an appointment date. Add them on the secretarial desk with the date from DIR-12.` });
        continue;
      }
      changes.push({
        key: `dir-add-${d.din || norm(d.name)}`,
        kind: "director",
        action: "add",
        data: { name: d.name, din: d.din || "", designation, appointedOn: d.appointedOn, ceasedOn: d.ceasedOn || "", onMcaAsOf: asOf },
        title: `Add ${d.name}`,
        detail: [d.din ? `DIN ${d.din}` : "no DIN on MCA", d.designation || "Director", `appointed ${d.appointedOn}`, d.ceasedOn ? `ceased ${d.ceasedOn}` : ""].filter(Boolean).join(", "),
      });
      continue;
    }
    matched.add(mine.id);
    const o = mine.data;
    const patch: Record<string, unknown> = {};
    const said: string[] = [];
    if (d.din && !o.din) {
      patch.din = d.din;
      said.push(`DIN ${d.din}`);
    }
    if (d.appointedOn && d.appointedOn !== o.appointedOn) {
      patch.appointedOn = d.appointedOn;
      said.push(`appointment date ${fmt(o.appointedOn)} to ${d.appointedOn}`);
    }
    if (d.ceasedOn && !o.ceasedOn) {
      patch.ceasedOn = d.ceasedOn;
      said.push(`ceased on ${d.ceasedOn}`);
    }
    if (!d.ceasedOn && o.ceasedOn) notes.push({ level: "warning", text: `${o.name} has left on your register (${o.ceasedOn}) but MCA still lists them as of ${asOf}. Check that DIR-12 was filed.` });
    if (d.designation && designation !== o.designation && designation !== "director") {
      patch.designation = designation;
      said.push(`designation to ${d.designation}`);
    }
    const seenChanged = o.onMcaAsOf !== asOf;
    if (said.length === 0 && !seenChanged) continue;
    changes.push({
      key: `dir-upd-${mine.id}`,
      kind: "director",
      action: "update",
      id: mine.id,
      data: { ...o, ...patch, onMcaAsOf: asOf },
      title: said.length ? `Update ${o.name}` : `Mark ${o.name} as listed on MCA`,
      detail: said.length ? said.join("; ") : `Listed on MCA as of ${asOf}, so the appointment is on record.`,
    });
  }
  if (mca.directors.length > 0) {
    for (const o of directors) {
      if (matched.has(o.id) || o.data.ceasedOn) continue;
      if (["ceo", "cfo", "cs"].includes(o.data.designation) && !o.data.din) continue;
      notes.push({ level: "warning", text: `${o.data.name}${o.data.din ? ` (DIN ${o.data.din})` : ""} is on your register but not on MCA as of ${asOf}. If they joined recently, DIR-12 may still be pending.` });
    }
  }

  // ---------- Charges ----------
  for (const c of mca.charges) {
    const mine =
      (c.chargeId && charges.find((o) => o.data.mcaChargeId === c.chargeId)) ||
      charges.find((o) => o.data.createdOn === c.createdOn && norm(o.data.holder).slice(0, 10) === norm(c.holder).slice(0, 10)) ||
      null;
    const satisfied = /satisf|closed/i.test(c.status) || Boolean(c.satisfiedOn);
    if (!mine) {
      if (!c.createdOn || c.amountInr == null) {
        notes.push({ level: "info", text: `Charge${c.chargeId ? ` ${c.chargeId}` : ""} in favour of ${c.holder} is missing ${!c.createdOn ? "its creation date" : "its amount"} in the copied text. Add it by hand.` });
        continue;
      }
      changes.push({
        key: `chg-add-${c.chargeId || `${c.createdOn}-${norm(c.holder).slice(0, 10)}`}`,
        kind: "charge",
        action: "add",
        data: { holder: c.holder, amountInr: c.amountInr, createdOn: c.createdOn, satisfiedOn: c.satisfiedOn || "", mcaChargeId: c.chargeId || "", mcaSatisfied: satisfied && Boolean(c.satisfiedOn), onMcaAsOf: asOf },
        title: `Add charge in favour of ${c.holder}`,
        detail: [`₹${c.amountInr.toLocaleString("en-IN")}`, `created ${c.createdOn}`, c.chargeId ? `charge ID ${c.chargeId}` : "", c.status ? c.status.toLowerCase() : ""].filter(Boolean).join(", "),
      });
      continue;
    }
    const o = mine.data;
    const patch: Record<string, unknown> = { onMcaAsOf: asOf };
    const said: string[] = [];
    if (c.chargeId && !o.mcaChargeId) patch.mcaChargeId = c.chargeId;
    if (c.satisfiedOn && !o.satisfiedOn) {
      patch.satisfiedOn = c.satisfiedOn;
      said.push(`satisfied on ${c.satisfiedOn}`);
    }
    if (satisfied && (c.satisfiedOn || o.satisfiedOn) && !o.mcaSatisfied) {
      patch.mcaSatisfied = true;
      said.push("MCA shows it satisfied, so CHG-4 is on record");
    }
    if (said.length === 0 && o.onMcaAsOf === asOf && (!c.chargeId || o.mcaChargeId)) continue;
    changes.push({
      key: `chg-upd-${mine.id}`,
      kind: "charge",
      action: "update",
      id: mine.id,
      data: { ...o, ...patch },
      title: said.length ? `Update the ${o.holder} charge` : `Mark the ${o.holder} charge as registered on MCA`,
      detail: said.length ? said.join("; ") : `Listed on MCA as of ${asOf}, so CHG-1 is on record.`,
    });
  }

  // ---------- Company profile ----------
  const p = (profile?.data ?? {}) as Partial<G2Data<"profile">>;
  const pPatch: Record<string, unknown> = {};
  const pSaid: string[] = [];
  if (mca.incorporatedOn && mca.incorporatedOn !== p.incorporatedOn) {
    pPatch.incorporatedOn = mca.incorporatedOn;
    pSaid.push(`incorporated on ${mca.incorporatedOn}`);
  }
  if (mca.paidUpCapitalInr != null && mca.paidUpCapitalInr !== p.paidUpInr) {
    pPatch.paidUpInr = mca.paidUpCapitalInr;
    pSaid.push(`paid-up capital ₹${mca.paidUpCapitalInr.toLocaleString("en-IN")}`);
  }
  if (mca.lastAgmDate && (!p.lastAgmOn || mca.lastAgmDate > p.lastAgmOn)) {
    pPatch.lastAgmOn = mca.lastAgmDate;
    pSaid.push(`last AGM ${mca.lastAgmDate}`);
  }
  if (/^[A-Z]{3}-\d{4}$/.test(mca.cin) && !p.entity) pPatch.entity = "llp";
  if (pSaid.length) {
    changes.push({
      key: "profile",
      kind: "profile",
      action: profile ? "update" : "add",
      id: profile?.id,
      data: { ...p, ...pPatch },
      title: "Update the company profile",
      detail: pSaid.join("; "),
    });
  }

  // ---------- Status alerts ----------
  const status = mca.status.toLowerCase();
  if (/strike|struck|dissolv|liquidat|amalgamat|dormant|converted|under process/.test(status)) {
    notes.push({ level: "warning", text: `MCA shows the company as "${mca.status}". Most filings and any new allotment need this sorted first.` });
  }
  if (/non[- ]?compli/i.test(mca.activeCompliance)) {
    notes.push({ level: "warning", text: `MCA marks the company "${mca.activeCompliance}" (Rule 25A, INC-22A). Until e-form ACTIVE is filed, MCA blocks SH-7, INC-22, INC-28 and DIR-12 (other than for a director leaving).` });
  }
  return { changes, notes };
}
