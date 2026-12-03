import type { Instrument } from "@/lib/domain/types";
import { buildCapTable } from "@/lib/domain/captable";
import { buildShareholdingPattern, type PatternProfile } from "./shareholding";
import { ref, type Cell, type Sheet } from "./xlsx-writer";

/**
 * Cap table workbook with live formulas: percentages and totals are Excel formulas over the share
 * columns, and as-converted CCPS shares are shares × conversion ratio, so an investor can change a
 * number and see the table update. Pure: returns sheet data for buildXlsx.
 */

export interface WorkbookCompany {
  name: string;
  cin: string;
  faceValueInr: number;
}

const KIND_LABEL: Record<string, string> = {
  equity: "Equity",
  ccps: "CCPS",
  esop_grant: "ESOP grant",
  esop_pool: "ESOP pool (unallocated)",
  ccd: "CCD",
  isafe: "iSAFE",
  phantom: "Phantom units",
  rev_share: "Revenue share",
};

const t = (v: string, s: "header" | "title" | "note" | "text" = "text"): Cell => ({ v, s });
const n = (v: number, s: "int" | "inr" = "int"): Cell => ({ v, s });
const f = (formula: string, s: "int" | "inr" | "pct" | "totalInt" | "totalInr" | "totalPct" = "int"): Cell => ({ f: formula, s });

function heading(company: WorkbookCompany, title: string, asOf: string): Cell[][] {
  return [[t(`${company.name}: ${title}`, "title")], [t(`CIN ${company.cin} · as of ${asOf} · prepared in Stakethread`, "note")], []];
}

export function buildCapTableWorkbook(input: {
  company: WorkbookCompany;
  instruments: Instrument[];
  profiles: PatternProfile[];
  asOf: string;
}): Sheet[] {
  const { company, instruments, asOf } = input;
  const cap = buildCapTable(instruments);

  // ---- Summary by holder ----
  const sumRows: Cell[][] = heading(company, "cap table", asOf);
  const hdr = sumRows.length; // header row index
  sumRows.push(["Holder", "Type", "Issued shares", "Issued %", "Fully diluted shares", "Fully diluted %", "Invested (INR)"].map((h) => t(h, "header")));
  const first = hdr + 1;
  const last = first + cap.holdings.length - 1;
  const totalRow = last + 1;
  cap.holdings.forEach((h, i) => {
    const r = first + i;
    sumRows.push([
      h.holder,
      h.holderType,
      n(h.issuedShares),
      f(`IF(${ref(2, totalRow)}=0,0,${ref(2, r)}/${ref(2, totalRow)})`, "pct"),
      n(h.fdShares),
      f(`IF(${ref(4, totalRow)}=0,0,${ref(4, r)}/${ref(4, totalRow)})`, "pct"),
      n(h.investedInr, "inr"),
    ]);
  });
  const range = (c: number) => (cap.holdings.length ? `${ref(c, first)}:${ref(c, last)}` : `${ref(c, first)}:${ref(c, first)}`);
  sumRows.push([
    { v: "Total", s: "header" },
    null,
    f(`SUM(${range(2)})`, "totalInt"),
    f(`SUM(${range(3)})`, "totalPct"),
    f(`SUM(${range(4)})`, "totalInt"),
    f(`SUM(${range(5)})`, "totalPct"),
    f(`SUM(${range(6)})`, "totalInr"),
  ]);
  sumRows.push([]);
  sumRows.push([t("Issued = equity and CCPS as converted. Fully diluted adds ESOP grants and the unallocated pool. CCDs and iSAFEs are on the Notes sheet until they convert.", "note")]);

  // ---- Instruments ----
  const insRows: Cell[][] = heading(company, "instruments", asOf);
  insRows.push(
    ["Holder", "Type", "Instrument", "Series", "Shares or units", "Conversion ratio", "As-converted shares", "Invested (INR)", "Liquidation preference (x)", "Strike (INR)"].map((h) =>
      t(h, "header"),
    ),
  );
  const listed = instruments.filter((i) => i.kind !== "ccd" && i.kind !== "isafe" && i.kind !== "rev_share");
  const iFirst = insRows.length;
  listed.forEach((i, k) => {
    const r = iFirst + k;
    const converts = i.kind === "ccps";
    insRows.push([
      i.holder,
      i.holderType,
      KIND_LABEL[i.kind] ?? i.kind,
      i.series ?? "",
      n(i.shares),
      converts ? n(i.conversionRatio || 1) : null,
      i.kind === "phantom" ? n(0) : converts ? f(`${ref(4, r)}*${ref(5, r)}`) : f(`${ref(4, r)}`),
      n(i.investedInr, "inr"),
      i.liqMultiple ? { v: i.liqMultiple } : null,
      i.strikeInr ? n(i.strikeInr, "inr") : null,
    ]);
  });
  const iLast = iFirst + Math.max(listed.length, 1) - 1;
  insRows.push([
    { v: "Total", s: "header" },
    null,
    null,
    null,
    f(`SUM(${ref(4, iFirst)}:${ref(4, iLast)})`, "totalInt"),
    null,
    f(`SUM(${ref(6, iFirst)}:${ref(6, iLast)})`, "totalInt"),
    f(`SUM(${ref(7, iFirst)}:${ref(7, iLast)})`, "totalInr"),
  ]);

  // ---- By class (formulas over the Instruments sheet) ----
  const classes = [...new Set(listed.filter((i) => i.kind !== "phantom").map((i) => `${KIND_LABEL[i.kind] ?? i.kind}${i.kind === "ccps" && i.series ? ` · ${i.series}` : ""}`))];
  const classRows: Cell[][] = heading(company, "shares by class", asOf);
  classRows.push(["Class", "As-converted shares", "Fully diluted %"].map((h) => t(h, "header")));
  const cFirst = classRows.length;
  const cTotal = cFirst + classes.length;
  const insSheet = "'Instruments'";
  classes.forEach((c, k) => {
    const r = cFirst + k;
    // Sum the Instruments sheet's as-converted column for rows of this class (instrument + series joined).
    const rows = listed
      .map((i, idx) => ({ label: `${KIND_LABEL[i.kind] ?? i.kind}${i.kind === "ccps" && i.series ? ` · ${i.series}` : ""}`, row: iFirst + idx }))
      .filter((x) => x.label === c)
      .map((x) => `${insSheet}!${ref(6, x.row)}`);
    classRows.push([c, f(rows.length ? rows.join("+") : "0"), f(`IF(${ref(1, cTotal)}=0,0,${ref(1, r)}/${ref(1, cTotal)})`, "pct")]);
  });
  classRows.push([{ v: "Total", s: "header" }, f(`SUM(${ref(1, cFirst)}:${ref(1, Math.max(cFirst, cTotal - 1))})`, "totalInt"), f(`SUM(${ref(2, cFirst)}:${ref(2, Math.max(cFirst, cTotal - 1))})`, "totalPct")]);

  // ---- Shareholding pattern ----
  const pattern = buildShareholdingPattern(instruments, input.profiles);
  const patRows: Cell[][] = heading(company, "shareholding pattern", asOf);
  patRows.push(["Group", "Category", "Holders", "Issued shares", "Issued %", "Fully diluted shares", "Fully diluted %"].map((h) => t(h, "header")));
  const pFirst = patRows.length;
  const pTotal = pFirst + pattern.rows.length;
  pattern.rows.forEach((p, k) => {
    const r = pFirst + k;
    patRows.push([
      p.group,
      p.label,
      n(p.holders),
      n(p.issuedShares),
      f(`IF(${ref(3, pTotal)}=0,0,${ref(3, r)}/${ref(3, pTotal)})`, "pct"),
      n(p.fdShares),
      f(`IF(${ref(5, pTotal)}=0,0,${ref(5, r)}/${ref(5, pTotal)})`, "pct"),
    ]);
  });
  const pEnd = Math.max(pFirst, pTotal - 1);
  patRows.push([
    { v: "Total", s: "header" },
    null,
    f(`SUM(${ref(2, pFirst)}:${ref(2, pEnd)})`, "totalInt"),
    f(`SUM(${ref(3, pFirst)}:${ref(3, pEnd)})`, "totalInt"),
    f(`SUM(${ref(4, pFirst)}:${ref(4, pEnd)})`, "totalPct"),
    f(`SUM(${ref(5, pFirst)}:${ref(5, pEnd)})`, "totalInt"),
    f(`SUM(${ref(6, pFirst)}:${ref(6, pEnd)})`, "totalPct"),
  ]);
  if (pattern.unknownResidence.length) {
    patRows.push([]);
    patRows.push([t(`Residence not on record (counted as resident): ${pattern.unknownResidence.join(", ")}`, "note")]);
  }

  // ---- Notes (unconverted CCD / iSAFE) ----
  const notes = instruments.filter((i) => i.kind === "ccd" || i.kind === "isafe");
  const noteRows: Cell[][] = heading(company, "convertible notes", asOf);
  noteRows.push(["Holder", "Instrument", "Series", "Principal (INR)", "Interest %", "Discount %", "Valuation cap (INR)"].map((h) => t(h, "header")));
  const nFirst = noteRows.length;
  for (const i of notes) {
    noteRows.push([i.holder, KIND_LABEL[i.kind] ?? i.kind, i.series ?? "", n(i.investedInr, "inr"), { v: i.interestPct ?? 0 }, { v: i.discountPct ?? 0 }, i.capInr ? n(i.capInr, "inr") : null]);
  }
  noteRows.push([{ v: "Total", s: "header" }, null, null, f(`SUM(${ref(3, nFirst)}:${ref(3, Math.max(nFirst, nFirst + notes.length - 1))})`, "totalInr")]);

  return [
    { name: "Cap table", rows: sumRows, widths: [34, 12, 16, 11, 20, 15, 18], freezeRows: hdr + 1 },
    { name: "By class", rows: classRows, widths: [34, 20, 16] },
    { name: "Instruments", rows: insRows, widths: [34, 12, 20, 18, 16, 16, 20, 18, 22, 14], freezeRows: hdr + 1 },
    { name: "Shareholding pattern", rows: patRows, widths: [24, 42, 10, 16, 11, 20, 15] },
    { name: "Notes", rows: noteRows, widths: [34, 12, 18, 18, 12, 12, 20] },
  ];
}
