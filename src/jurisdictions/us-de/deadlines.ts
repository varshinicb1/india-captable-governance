import type { CompanyProfile, Deadline } from "../types";
import { addDays, addMonths, irsDue, rollForward } from "./dates";
import { S } from "./sources";

/**
 * Recurring US deadlines for a Delaware company, plus the states it is registered in (CompanyProfile.region:
 * CA, NY, TX, WY, NV). Anniversary-based state deadlines need CompanyProfile.incorporatedOn; without it they are
 * left out rather than guessed. Other states are not listed yet.
 */

const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** Last day of a month. */
const lastDayOf = (y: number, m: number) => ymd(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate());

/**
 * States the company files in: the profile's region, which may list several (e.g. "CA,NY") when the company is
 * registered to do business in more than one state. Delaware itself is always covered.
 */
export function statesOf(region?: string): string[] {
  return [...new Set((region ?? "").toUpperCase().split(/[^A-Z]+/).filter((x) => x.length === 2 && x !== "DE"))];
}

const isCorp = (t: string) => t === "c-corp" || t === "pbc";

/** Due date of Form 1120 for a tax year ending on `fyEnd` (IRC 6072(a)); June year-ends before 2026 used the 3rd month. */
export function form1120Due(fyEnd: string): string {
  const firstOfEndMonth = `${fyEnd.slice(0, 7)}-01`;
  const juneLegacy = fyEnd.slice(5, 7) === "06" && fyEnd <= "2026-06-30";
  const due = addMonths(firstOfEndMonth, juneLegacy ? 3 : 4);
  return irsDue(`${due.slice(0, 7)}-15`);
}

export function usRecurring(from: string, to: string, c: CompanyProfile): Deadline[] {
  const out: Deadline[] = [];
  const y0 = Number(from.slice(0, 4)) - 1;
  const y1 = Number(to.slice(0, 4)) + 1;
  const push = (d: Deadline) => {
    if (d.dueDate >= from && d.dueDate <= to) out.push(d);
  };
  const fs = c.fiscalYearStart ?? { month: 1, day: 1 };
  const regions = statesOf(c.region);
  const anniv = c.incorporatedOn ? { year: Number(c.incorporatedOn.slice(0, 4)), month: Number(c.incorporatedOn.slice(5, 7)) } : null;

  for (let y = y0; y <= y1; y++) {
    if (isCorp(c.entityType)) {
      push({
        key: `us-de:annual-report:${y}`,
        title: `Delaware annual franchise tax report and tax (for ${y - 1})`,
        authority: "Delaware Division of Corporations",
        frequency: "Annual",
        dueDate: ymd(y, 3, 1),
        penaltyRisk: "$200 late penalty plus 1.5% interest a month on unpaid tax. The company loses good standing if it stays unpaid. Delaware states the date as 'no later than March 1'; file early when it falls on a weekend.",
        form: "Delaware Annual Franchise Tax Report",
        source: S.deFranchise,
      });
      const fyEnd = addDays(ymd(y, fs.month, fs.day), -1);
      push({
        key: `us:form-1120:${fyEnd}`,
        title: `Federal corporate income tax return for the year ending ${fyEnd}`,
        authority: "Internal Revenue Service",
        frequency: "Annual",
        dueDate: form1120Due(fyEnd),
        penaltyRisk: "Failure-to-file and failure-to-pay penalties on any tax due. Extend 6 months with Form 7004 (extends filing, not payment). Attach Form 5472 if 25% or more is foreign-owned ($25,000 penalty per missing form).",
        form: "Form 1120",
        source: S.i1120,
      });
    }
    if (c.entityType === "llc") {
      push({
        key: `us-de:llc-tax:${y}`,
        title: "Delaware LLC annual tax",
        authority: "Delaware Division of Corporations",
        frequency: "Annual",
        dueDate: ymd(y, 6, 1),
        penaltyRisk: "$200 penalty plus 1.5% interest a month. No annual report is required for an LLC.",
        form: "Delaware LLC annual tax",
        source: S.deFranchise,
      });
    }

    push({
      key: `us:1099-nec:${y}`,
      title: `Forms 1099-NEC to contractors and the IRS (payments in ${y - 1}), if you paid any`,
      authority: "Internal Revenue Service",
      frequency: "Annual",
      dueDate: irsDue(ymd(y, 1, 31)),
      penaltyRisk: "Per-form penalties that grow with lateness. Reporting threshold is $2,000 for payments made after 31 Dec 2025 (verify).",
      form: "Form 1099-NEC",
      source: S.i1099nec,
    });

    if (c.payroll) {
      push({
        key: `us:w-2:${y}`,
        title: `Forms W-2 to employees and W-2/W-3 to the SSA (wages in ${y - 1})`,
        authority: "Internal Revenue Service / Social Security Administration",
        frequency: "Annual",
        dueDate: irsDue(ymd(y, 1, 31)),
        penaltyRisk: "Per-form penalties that grow with lateness.",
        form: "Form W-2",
        source: S.iw2,
      });
      push({
        key: `us:940:${y}`,
        title: `Federal unemployment tax return (FUTA) for ${y - 1}`,
        authority: "Internal Revenue Service",
        frequency: "Annual",
        dueDate: irsDue(ymd(y, 1, 31)),
        penaltyRisk: "Failure-to-file and failure-to-pay penalties.",
        form: "Form 940",
        source: S.f940,
      });
      const quarters: [number, number, number, string][] = [
        [y, 4, 30, "Q1"],
        [y, 7, 31, "Q2"],
        [y, 10, 31, "Q3"],
        [y + 1, 1, 31, "Q4"],
      ];
      for (const [qy, m, d, q] of quarters)
        push({
          key: `us:941:${y}-${q}`,
          title: `Quarterly federal payroll tax return, ${q} ${y}`,
          authority: "Internal Revenue Service",
          frequency: "Quarterly",
          dueDate: irsDue(ymd(qy, m, d)),
          penaltyRisk: "Failure-to-file and failure-to-deposit penalties; trust fund taxes can become a personal liability of responsible officers.",
          form: "Form 941",
          source: S.f941,
        });
    }

    for (const st of regions) {
      if (st === "TX")
        push({
          key: `us-tx:franchise:${y}`,
          title: `Texas franchise tax report (${y} report year)`,
          authority: "Texas Comptroller of Public Accounts",
          frequency: "Annual",
          dueDate: rollForward(ymd(y, 5, 15)),
          penaltyRisk: "$50 per late report; 5% (1-30 days) or 10% (over 30 days) of tax due. Below the no-tax-due threshold you still file a Public Information or Ownership Information Report.",
          form: "Texas Franchise Tax Report",
          source: S.txFranchise,
        });

      if (st === "CA" && isCorp(c.entityType)) {
        const fyEnd = addDays(ymd(y, fs.month, fs.day), -1);
        push({
          key: `us-ca:form-100:${fyEnd}`,
          title: `California corporation franchise tax return for the year ending ${fyEnd}`,
          authority: "California Franchise Tax Board",
          frequency: "Annual",
          dueDate: rollForward(`${addMonths(`${fyEnd.slice(0, 7)}-01`, 4).slice(0, 7)}-15`),
          penaltyRisk: "Late filing: 5% of tax a month, up to 25%. Late payment: 5% plus 0.5% a month, up to 25%. The $800 minimum franchise tax applies every year after the first taxable year, even with a loss. Automatic 7-month extension to file, not to pay.",
          form: "Form 100",
          source: S.caFtb1060,
        });
        if (anniv && y > anniv.year) {
          push({
            key: `us-ca:statement-of-information:${y}`,
            title: "California Statement of Information (SI-550)",
            authority: "California Secretary of State",
            frequency: "Annual",
            dueDate: lastDayOf(y, anniv.month),
            penaltyRisk: "$25 fee. Due within 90 days of registering in California and every year after; we use the end of the anniversary month of the incorporation date on file; if you registered in California later, use that month (verify on bizfile).",
            form: "SI-550",
            source: S.caSosSi,
          });
        }
      }

      if (st === "NY" && isCorp(c.entityType) && anniv && (y - anniv.year) > 0 && (y - anniv.year) % 2 === 0) {
        push({
          key: `us-ny:biennial:${y}`,
          title: "New York biennial statement",
          authority: "New York Department of State",
          frequency: "Every 2 years",
          dueDate: lastDayOf(y, anniv.month),
          penaltyRisk: "$9 fee. Filed in the calendar month the company was incorporated in, or authorised in, New York. Unfiled statements show as past due on a certificate of status.",
          form: "Biennial Statement",
          source: S.nyBiennial,
        });
      }

      if (st === "WY" && anniv && y > anniv.year) {
        push({
          key: `us-wy:annual-report:${y}`,
          title: "Wyoming annual report and license tax",
          authority: "Wyoming Secretary of State",
          frequency: "Annual",
          dueDate: ymd(y, anniv.month, 1),
          penaltyRisk: "License tax is the greater of $60 or $0.0002 per dollar of assets located and employed in Wyoming. Due on the first day of the anniversary month (verify); unpaid reports lead to administrative dissolution or revocation.",
          form: "Annual Report",
          source: S.wyFees,
        });
      }

      if (st === "NV" && anniv && y > anniv.year) {
        push({
          key: `us-nv:annual-list:${y}`,
          title: "Nevada annual list of officers and state business license renewal",
          authority: "Nevada Secretary of State",
          frequency: "Annual",
          dueDate: lastDayOf(y, anniv.month),
          penaltyRisk: "Business license renewal is $500 for corporations ($200 other entities) plus the annual list fee; $100 late penalty. Entities in default for a year are revoked.",
          form: "Annual List",
          source: S.nvAnnualList,
        });
      }
    }
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.key.localeCompare(b.key));
}
