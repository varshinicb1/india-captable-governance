import type { CompanyProfile, Deadline } from "../types";
import { S } from "./sources";
import { addDays, addMonths, anniversary, iso, lastDayOfFebruary, parts, yearEnds } from "./dates";

/**
 * Canada deadlines for a federal (CBCA) corporation.
 *
 * Event-driven deadlines are exported as functions so the engine, tests and agents get the same answer.
 * Weekend and holiday roll-forward is not applied: the CRA and Corporations Canada accept the next business day
 * in many cases, but we show the statutory date so nobody plans to file late.
 */

const VERIFY = "Beta pack: verify on the official site before relying on this date.";

/** Form 45-106F1 report of exempt distribution: on or before the 10th day after the distribution (NI 45-106 s.6.1). */
export function form45106F1Due(distributionDate: string): string {
  return addDays(distributionDate, 10);
}

/** Ontario late fee for a Form 45-106F1: $100 for each day late, at most $5,000 per filer per year (OSC Rule 13-502). */
export function ontario45106F1LateFee(daysLate: number): number {
  return Math.min(Math.max(0, daysLate) * 100, 5000);
}

/**
 * Form 45-106F1 filing fee where a primary source was confirmed. Ontario $350 (OSC Rule 13-502); BC greater of $200
 * or 0.03% of BC proceeds (B.C. Reg. 196/97). Other provinces: null, check the regulator.
 */
export function form45106F1Fee(province: string, proceedsInProvince: number): number | null {
  const p = province.toUpperCase();
  if (p === "ON") return 350;
  if (p === "BC") return Math.max(200, Math.round(proceedsInProvince * 0.0003 * 100) / 100);
  return null;
}

/** Update the ISC register within 15 days of becoming aware of new or changed information (CBCA s.21.1(2)). */
export function iscRegisterUpdateDue(awareDate: string): string {
  return addDays(awareDate, 15);
}

/** Send updated ISC information to Corporations Canada within 15 days of a change in the register. */
export function iscFilingDue(registerChangeDate: string): string {
  return addDays(registerChangeDate, 15);
}

/** Notice of change of directors (Form 6) within 15 days after the change (CBCA s.113(1)). */
export function directorChangeDue(changeDate: string): string {
  return addDays(changeDate, 15);
}

/** Notice of change of registered office (Form 3) within 15 days (CBCA s.19(4)). */
export function registeredOfficeChangeDue(changeDate: string): string {
  return addDays(changeDate, 15);
}

/** CBCA annual return (with ISC information): within 60 days after the anniversary date (Corporations Canada). */
export function annualReturnDue(incorporatedOn: string, year: number): string {
  return addDays(anniversary(incorporatedOn, year), 60);
}

/** T2 corporation income tax return: within six months after the end of the tax year (ITA s.150(1)(a)). */
export function t2FilingDue(yearEnd: string): string {
  return addMonths(yearEnd, 6);
}

/**
 * T2 balance-due day (ITA s.248(1)): three months after year end for a CCPC that claimed the small business
 * deduction (s.125) in the year or the previous year and was within its business limit last year; otherwise two
 * months. Whether a company qualifies is a CPA question, so the caller must say so explicitly.
 */
export function t2BalanceDue(yearEnd: string, opts: { eligibleSmallBusinessCcpc: boolean }): string {
  return addMonths(yearEnd, opts.eligibleSmallBusinessCcpc ? 3 : 2);
}

/** T4 slips and summary for a calendar year: last day of February of the next year (ITR s.205(1)). */
export function t4Due(calendarYear: number): string {
  return lastDayOfFebruary(calendarYear + 1);
}

/**
 * Annual meeting (CBCA s.133): not later than 15 months after the last annual meeting and not later than six months
 * after the end of the preceding financial year. Returns the six-month limit; pass the last meeting to apply both.
 */
export function annualMeetingDue(yearEnd: string, lastMeeting?: string | null): string {
  const six = addMonths(yearEnd, 6);
  if (!lastMeeting) return six;
  const fifteen = addMonths(lastMeeting, 15);
  return fifteen < six ? fifteen : six;
}

const within = (d: Deadline, from: string, to: string) => d.dueDate >= from && d.dueDate <= to;

export function recurring(from: string, to: string, c: CompanyProfile, defaultFyStart: { month: number; day: number }): Deadline[] {
  const fromYear = parts(from)[0];
  const toYear = parts(to)[0];
  const fyStart = c.fiscalYearStart ?? defaultFyStart;
  const out: Deadline[] = [];

  for (const ye of yearEnds(fromYear - 1, toYear + 1, fyStart)) {
    const fy = ye.slice(0, 4);
    out.push(
      {
        key: `ca-t2-${ye}`,
        title: `T2 corporation income tax return (year ended ${ye})`,
        authority: "Canada Revenue Agency",
        frequency: "Annual",
        dueDate: t2FilingDue(ye),
        penaltyRisk: "Late-filing penalty of 5% of unpaid tax plus 1% a month (up to 12 months) under ITA s.162(1). " + VERIFY,
        form: "T2",
        source: S.itaS150,
      },
      {
        key: `ca-t2-balance-${ye}`,
        title: `Corporate income tax balance due (year ended ${ye})`,
        authority: "Canada Revenue Agency",
        frequency: "Annual",
        dueDate: t2BalanceDue(ye, { eligibleSmallBusinessCcpc: false }),
        penaltyRisk: "Interest runs from this date. Eligible small CCPCs have one more month (three months); confirm eligibility with your CPA. " + VERIFY,
        form: "T2",
        source: S.itaS248,
      },
      {
        key: `ca-annual-meeting-${fy}`,
        title: `Annual shareholder meeting or unanimous written resolution (year ended ${ye})`,
        authority: "Company (CBCA s.133)",
        frequency: "Annual",
        dueDate: annualMeetingDue(ye),
        penaltyRisk: "Shareholders or the Director can apply to court; financial statements must be placed before shareholders. Also within 15 months of the last meeting.",
        source: S.cbcaS133,
      },
    );
  }

  if (c.incorporatedOn) {
    for (let y = Math.max(fromYear - 1, parts(c.incorporatedOn)[0] + 1); y <= toYear; y++) {
      out.push({
        key: `ca-annual-return-${y}`,
        title: `Annual return and ISC information to Corporations Canada (${y})`,
        authority: "Corporations Canada",
        frequency: "Annual",
        dueDate: annualReturnDue(c.incorporatedOn, y),
        penaltyRisk: "Fee $12 online. Not filing can lead to dissolution; ISC non-compliance carries fines up to $100,000. " + VERIFY,
        form: "Annual return",
        source: S.ccAnnualReturn,
      });
    }
  }

  if (c.payroll) {
    for (let y = fromYear - 1; y <= toYear; y++) {
      out.push({
        key: `ca-t4-${y}`,
        title: `T4 slips and summary for ${y}`,
        authority: "Canada Revenue Agency",
        frequency: "Annual",
        dueDate: t4Due(y),
        penaltyRisk: "Late-filing penalties scale with the number of slips. Quebec employers also file RL-1 slips with Revenu Québec. " + VERIFY,
        form: "T4",
        source: S.itr205,
      });
      for (let m = 1; m <= 12; m++) {
        const due = iso(y, m, 15);
        const covers = addMonths(iso(y, m, 1), -1).slice(0, 7);
        out.push({
          key: `ca-source-deductions-${covers}`,
          title: `Payroll source deductions for ${covers} (regular remitters)`,
          authority: "Canada Revenue Agency",
          frequency: "Monthly",
          dueDate: due,
          penaltyRisk: "Your CRA remitter type sets the actual dates (quarterly, regular or accelerated). Late remittance penalty 3% to 10%. " + VERIFY,
          form: "PD7A",
          source: S.itr108,
        });
      }
    }
  }

  if ((c.region ?? "").toUpperCase() === "QC") {
    for (let y = fromYear; y <= toYear; y++) {
      out.push({
        key: `ca-qc-req-updating-${y}`,
        title: `Quebec annual updating declaration (Registraire des entreprises), ${y}`,
        authority: "Registraire des entreprises du Québec",
        frequency: "Annual",
        dueDate: iso(y, 11, 15),
        penaltyRisk: "Window May 15 to November 15, unless filed with the CO-17 return. Two missed years can lead to cancellation and dissolution. " + VERIFY,
        source: S.qcReq,
      });
    }
  }

  return out.filter((d) => within(d, from, to)).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.key.localeCompare(b.key));
}
