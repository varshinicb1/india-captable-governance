/**
 * Recurring statutory deadlines for an Indian private limited company, generated from the calendar.
 *
 * Event-driven filings (PAS-3, MGT-14, FC-GPR, SH-7, ...) come from the ledger in packs.ts. This file covers
 * the dates that recur whatever the company does: TDS, GST, PF/ESI, advance tax, the ROC annual filings and a
 * few half-yearly/annual returns. Every company gets them without typing anything in.
 *
 * Dates are the statutory defaults (as of December 2026). Government extensions are common, so each item says
 * "standard due date" in its frequency and the calendar lets a CA/CS mark it filed or ignore it.
 * Assumptions: financial year April-March; AGM held by 30 September; monthly (not QRMP) GST filer.
 */

export interface StatutoryItem {
  /** Stable key: same deadline, same key, so re-generating never duplicates. */
  key: string;
  title: string;
  authority: string;
  frequency: string;
  dueDate: string;
  penaltyRisk: string;
}

export interface CalendarOptions {
  /** Company has a GSTIN: include GSTR-1 / GSTR-3B. */
  gst: boolean;
  /** Company has employees on payroll: include PF / ESI. */
  payroll: boolean;
  /**
   * Entity type. "opc" holds no AGM (s.96(1)) and files AOC-4 within 180 days of the year end (s.137(1) proviso);
   * "llp" files LLP Form 11 by 30 May and Form 8 by 30 Oct (LLP Rules 2009, rules 24 and 25) instead of company forms.
   */
  entity?: "private" | "opc" | "llp";
  /** Small company (paid-up up to ₹10 crore and turnover up to ₹100 crore from 1 Dec 2025): MGT-7A instead of MGT-7. */
  small?: boolean;
}

const iso = (y: number, m: number, d: number) => {
  // m is 1-12; clamp the day to the month's length (e.g. 31 June -> 30 June).
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "FY 2026-27" for a date in that financial year. */
export function financialYear(y: number, m: number): string {
  const start = m >= 4 ? y : y - 1;
  return `FY ${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/**
 * All recurring deadlines whose due date falls between `from` and `to` (inclusive, ISO dates).
 * Pure and deterministic, so it is easy to test and safe to call on every page load.
 */
export function statutoryDeadlines(from: string, to: string, opts: CalendarOptions): StatutoryItem[] {
  const out: StatutoryItem[] = [];
  const [fy, fm] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
  const [ty, tm] = [Number(to.slice(0, 4)), Number(to.slice(5, 7))];

  // Walk every due month in the window, starting one month early so "previous month" items are covered.
  for (let y = fy, m = fm - 1; y < ty || (y === ty && m <= tm); m++) {
    if (m < 1) {
      m += 12;
      y -= 1;
    }
    if (m > 12) {
      m -= 12;
      y += 1;
    }
    const prev = m === 1 ? 12 : m - 1;
    const prevY = m === 1 ? y - 1 : y;
    const period = `${MONTHS[prev - 1]} ${prevY}`;

    // TDS deposit: 7th of the next month; March's tax is due 30 April.
    // Tax deducted from 1 April 2026 falls under the Income-tax Act 2025 (new section numbers, new forms).
    const newActPeriod = prevY > 2026 || (prevY === 2026 && prev >= 4);
    out.push({
      key: `tds-pay-${prevY}-${prev}`,
      title: `Deposit TDS deducted in ${period}`,
      authority: "Income Tax (TDS)",
      frequency: "Monthly (7th) · standard due date",
      dueDate: prev === 3 ? iso(y, 4, 30) : iso(y, m, 7),
      penaltyRisk: newActPeriod
        ? "Interest 1.5% a month from the deduction date (s.398(3), Income-tax Act 2025; was s.201(1A))"
        : "Interest 1.5% a month from deduction date (s.201(1A))",
    });

    if (opts.gst) {
      out.push({
        key: `gstr1-${prevY}-${prev}`,
        title: `GSTR-1 for ${period}`,
        authority: "GSTN",
        frequency: "Monthly (11th) · standard due date",
        dueDate: iso(y, m, 11),
        penaltyRisk: "₹50/day late fee (₹20/day for nil returns)",
      });
      out.push({
        key: `gstr3b-${prevY}-${prev}`,
        title: `GSTR-3B and GST payment for ${period}`,
        authority: "GSTN",
        frequency: "Monthly (20th) · standard due date",
        dueDate: iso(y, m, 20),
        penaltyRisk: "₹50/day late fee + 18% a year interest on tax due",
      });
    }

    if (opts.gst && m === 12) {
      // Annual return for the FY that ended the previous 31 March. Turnover up to ₹2 crore is exempt
      // (Notification 15/2025-Central Tax, from FY 2024-25); GSTR-9C self-certified reconciliation only above ₹5 crore.
      // Late fee: Notification 07/2023-Central Tax.
      out.push({
        key: `gstr9-${y}`,
        title: `GSTR-9 annual return (${financialYear(y - 1, 4)}; only if turnover is above ₹2 crore, plus GSTR-9C above ₹5 crore)`,
        authority: "GSTN",
        frequency: "Annual (31 Dec) · standard due date",
        dueDate: iso(y, 12, 31),
        penaltyRisk: "Late fee ₹50/day up to ₹5 crore turnover, ₹100/day up to ₹20 crore, ₹200/day above; capped at 0.04% (0.5% above ₹20 crore) of turnover",
      });
    }

    if (opts.payroll) {
      out.push({
        key: `epf-esi-${prevY}-${prev}`,
        title: `PF and ESI contributions for ${period}`,
        authority: "EPFO / ESIC",
        frequency: "Monthly (15th) · standard due date",
        dueDate: iso(y, m, 15),
        penaltyRisk: "12% a year interest + damages up to 25% (s.7Q, s.14B)",
      });
    }

    // Quarterly TDS returns (24Q salaries, 26Q others).
    const tdsReturn: Record<number, { q: string; fyStart: number }> = {
      7: { q: "Q1 (Apr-Jun)", fyStart: y },
      10: { q: "Q2 (Jul-Sep)", fyStart: y },
      1: { q: "Q3 (Oct-Dec)", fyStart: y - 1 },
      5: { q: "Q4 (Jan-Mar)", fyStart: y - 1 },
    };
    if (tdsReturn[m]) {
      const { q, fyStart } = tdsReturn[m]!;
      // Tax year 2026-27 onwards: Form 138 (salary, was 24Q), Form 140 (residents, was 26Q), Form 144 (non-residents, was 27Q).
      const newForms = fyStart >= 2026;
      out.push({
        key: `tds-return-${fyStart}-${m}`,
        title: newForms
          ? `TDS statements Form 138 / 140 / 144 for ${q} ${financialYear(fyStart, 4)} (were 24Q / 26Q / 27Q)`
          : `TDS returns 24Q / 26Q for ${q} ${financialYear(fyStart, 4)}`,
        authority: "Income Tax (TDS)",
        frequency: "Quarterly · standard due date",
        dueDate: iso(y, m, 31),
        penaltyRisk: newForms
          ? "₹200/day late fee up to the TDS amount (s.427, Income-tax Act 2025; was s.234E)"
          : "₹200/day late fee up to the TDS amount (s.234E)",
      });
    }

    // Advance tax instalments: 15 Jun, 15 Sep, 15 Dec, 15 Mar.
    const adv: Record<number, string> = { 6: "15%", 9: "45%", 12: "75%", 3: "100%" };
    if (adv[m]) {
      out.push({
        key: `advance-tax-${y}-${m}`,
        title: `Advance tax instalment (cumulative ${adv[m]})`,
        authority: "Income Tax",
        frequency: "Quarterly (15th) · standard due date",
        dueDate: iso(y, m, 15),
        penaltyRisk: y > 2026 || (y === 2026 && m >= 6)
          ? "Interest 1% a month on the shortfall (s.424, s.425, Income-tax Act 2025; were s.234B, s.234C)"
          : "Interest 1% a month on the shortfall (s.234B, s.234C)",
      });
    }

    const fyPrev = financialYear(y - 1, 4); // the FY that ended on 31 March of this calendar year
    const entity = opts.entity ?? "private";
    if (entity === "llp") {
      if (m === 5) {
        out.push({
          key: `llp11-${y}`,
          title: `LLP Form 11 annual return (${fyPrev})`,
          authority: "MCA / ROC",
          frequency: "Annual (30 May) · standard due date",
          dueDate: iso(y, 5, 30),
          penaltyRisk: "₹100/day additional fee",
        });
      }
      if (m === 10) {
        out.push({
          key: `llp8-${y}`,
          title: `LLP Form 8 statement of account and solvency (${fyPrev})`,
          authority: "MCA / ROC",
          frequency: "Annual (30 Oct) · standard due date",
          dueDate: iso(y, 10, 30),
          penaltyRisk: "₹100/day additional fee",
        });
      }
      if (m === 6) {
        out.push({
          key: `dir3kyc-${y}`,
          title: "DIR-3 KYC for designated partners (once every 3 years: check if due this year)",
          authority: "MCA / ROC",
          frequency: "Every 3 years (30 June) · from 31 Mar 2026",
          dueDate: iso(y, 6, 30),
          penaltyRisk: "₹5,000 fee to reactivate a deactivated DIN/DPIN",
        });
      }
      continue;
    }
    if (m === 4) {
      out.push({
        key: `msme1-${y}-h2`,
        title: `MSME-1 for Oct ${y - 1} - Mar ${y} (only if MSME dues are over 45 days)`,
        authority: "MCA / ROC",
        frequency: "Half-yearly · standard due date",
        dueDate: iso(y, 4, 30),
        penaltyRisk: "Penalty up to ₹20,000 + ₹1,000/day (s.405)",
      });
    }
    if (m === 6) {
      out.push({
        key: `dpt3-${y}`,
        title: `DPT-3 return of deposits / outstanding loans (${fyPrev})`,
        authority: "MCA / ROC",
        frequency: "Annual (30 June) · standard due date",
        dueDate: iso(y, 6, 30),
        penaltyRisk: "₹100/day additional fee",
      });
      out.push({
        key: `dir3kyc-${y}`,
        title: "DIR-3 KYC for directors (now once every 3 years: check if due this year)",
        authority: "MCA / ROC",
        frequency: "Every 3 years (30 June) · from 31 Mar 2026",
        dueDate: iso(y, 6, 30),
        penaltyRisk: "₹5,000 fee to reactivate a deactivated DIN",
      });
    }
    if (m === 9) {
      // Return due 31 Oct, so the audit report is due a month earlier. 2025 Act: Form 26 under s.63 (Rule 47),
      // replacing Forms 3CA/3CB/3CD, for tax years from 2026-27 (filed in 2027).
      const newAct = y >= 2027;
      out.push({
        key: `taxaudit-${y}`,
        title: newAct
          ? `Tax audit report Form 26 (${fyPrev}; only if your accounts must be audited under s.63)`
          : `Tax audit report Form 3CA/3CB and 3CD (${fyPrev}; only if your accounts must be audited under s.44AB)`,
        authority: "Income Tax",
        frequency: "Annual (30 Sept) · standard due date",
        dueDate: iso(y, 9, 30),
        penaltyRisk: newAct ? "Penalty for not furnishing the audit report (Income-tax Act 2025; was s.271B, up to ₹1.5 lakh)" : "Penalty 0.5% of turnover, up to ₹1.5 lakh (s.271B)",
      });
    }
    if (m === 9 && entity === "opc") {
      out.push({
        key: `aoc4-${y}`,
        title: `AOC-4 financial statements (${fyPrev}, OPC: 180 days from year end)`,
        authority: "MCA / ROC",
        frequency: "Annual (27 Sept) · standard due date",
        dueDate: iso(y, 9, 27),
        penaltyRisk: "₹100/day per form (no upper cap)",
      });
    }
    if (m === 9 && entity !== "opc") {
      out.push({
        key: `agm-${y}`,
        title: `Hold the AGM and adopt ${fyPrev} accounts`,
        authority: "Companies Act",
        frequency: "Annual (30 Sept) · standard due date",
        dueDate: iso(y, 9, 30),
        penaltyRisk: "Fine up to ₹1 lakh + ₹5,000/day (s.99)",
      });
    }
    if (m === 10) {
      out.push({
        key: `adt1-${y}`,
        title: "ADT-1 auditor appointment / ratification",
        authority: "MCA / ROC",
        frequency: "15 days after AGM · standard due date",
        dueDate: iso(y, 10, 14),
        penaltyRisk: "₹100/day additional fee",
      });
      if (entity !== "opc") out.push({
        key: `aoc4-${y}`,
        title: `AOC-4 financial statements (${fyPrev})`,
        authority: "MCA / ROC",
        // s.137(1) says "within thirty days of" the AGM: 30 Oct if the AGM day is excluded, 29 Oct if it counts.
        // We show 29 Oct, which is on time under both readings (MGT-7 says "from", so 29 Nov is settled).
        frequency: "30 days of AGM (29 Oct is safe; 30 Oct if the AGM day isn't counted) · standard due date",
        dueDate: iso(y, 10, 29),
        penaltyRisk: "₹100/day per form (no upper cap)",
      });
      out.push({
        key: `msme1-${y}-h1`,
        title: `MSME-1 for Apr - Sep ${y} (only if MSME dues are over 45 days)`,
        authority: "MCA / ROC",
        frequency: "Half-yearly · standard due date",
        dueDate: iso(y, 10, 31),
        penaltyRisk: "Penalty up to ₹20,000 + ₹1,000/day (s.405)",
      });
      // Tax year 2026-27 onwards (filed from 2027): s.263(1)(c) of the Income-tax Act 2025; the company ITR form
      // for that year wasn't notified as of Nov 2026, so we don't name it.
      const newAct = y >= 2027;
      out.push({
        key: `itr6-${y}`,
        title: newAct
          ? `Income tax return (tax year ${fyPrev}, company; 30 Nov if a transfer pricing report is due)`
          : `Income tax return ITR-6 (${fyPrev}, audited company; 30 Nov if a transfer pricing report is due)`,
        authority: "Income Tax",
        frequency: "Annual (31 Oct) · standard due date",
        dueDate: iso(y, 10, 31),
        penaltyRisk: newAct
          ? "₹5,000 late fee + 1% a month interest (s.428, s.423, Income-tax Act 2025; were s.234F, s.234A)"
          : "₹5,000 late fee + 1% a month interest (s.234F, s.234A)",
      });
      out.push({
        key: `tp-report-${y}`,
        title: newAct
          ? `Transfer pricing accountant's report under s.172 (tax year ${fyPrev}; only if you have international or specified domestic transactions)`
          : `Transfer pricing report Form 3CEB (${fyPrev}; only if you have international or specified domestic transactions)`,
        authority: "Income Tax",
        frequency: "Annual (31 Oct) · standard due date",
        dueDate: iso(y, 10, 31),
        penaltyRisk: newAct ? "Penalty for not furnishing the report (Income-tax Act 2025; was s.271BA, ₹1 lakh)" : "Penalty ₹1 lakh (s.271BA)",
      });
    }
    if (m === 11) {
      out.push({
        key: `mgt7-${y}`,
        title: `${entity === "opc" || opts.small ? "MGT-7A" : "MGT-7"} annual return (${fyPrev})`,
        authority: "MCA / ROC",
        frequency: "60 days after AGM · standard due date",
        dueDate: iso(y, 11, 29),
        penaltyRisk: "₹100/day per form (no upper cap)",
      });
    }
  }

  const seen = new Set<string>();
  return out
    .filter((i) => i.dueDate >= from && i.dueDate <= to && !seen.has(i.key) && seen.add(i.key))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
}

/** Every calendar deadline (all options on) in a window, for picking which one a government extension moves. */
export function extendableDeadlines(from: string, to: string): StatutoryItem[] {
  const seen = new Map<string, StatutoryItem>();
  for (const entity of ["private", "opc", "llp"] as const) {
    for (const i of statutoryDeadlines(from, to, { gst: true, payroll: true, entity })) if (!seen.has(i.key)) seen.set(i.key, i);
  }
  return [...seen.values()].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** The standard (unextended) due date of a calendar key, or null if the key isn't one the calendar makes. */
export function standardDueDate(key: string): string | null {
  const years = (key.match(/\b(20\d\d)\b/g) ?? []).map(Number);
  if (years.length === 0) return null;
  const y = Math.min(...years);
  return extendableDeadlines(`${y - 1}-01-01`, `${y + 2}-12-31`).find((i) => i.key === key)?.dueDate ?? null;
}
