import Link from "next/link";
import { AnnualDatesCalculator } from "@/components/guides/calculators";
import { Entries, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource, RuledTable, startLink, textLink } from "@/components/guides/guide";
import { fmtDay } from "@/lib/format";
import { EXTENSION } from "@/lib/guides/calc";
import { calendarDates } from "@/lib/guides/calendar";
import { GUIDE_PATHS } from "@/lib/guides/paths";
import { guideMetadata } from "@/lib/guides/registry";
import { ACT, OFFICIAL, RULE } from "@/lib/guides/sources";

export const metadata = guideMetadata("annualFilings");

export default function Page() {
  const now = calendarDates(2026);
  const next = calendarDates(2027);
  return (
    <>
      <GuideHero
        title="AOC-4 and MGT-7 due dates"
        intro={`AOC-4 is due within 30 days of your AGM and MGT-7 within 60 days from it. For FY ${EXTENSION.fy}, the MCA lets you file later without additional fees. The AGM date itself was not extended.`}
        answers={[
          { label: `AOC-4 for FY ${EXTENSION.fy}, extended`, value: fmtDay(EXTENSION.aoc4), note: `Usual date: ${fmtDay(now.aoc4)}, for an AGM on 30 September.` },
          { label: `MGT-7 or MGT-7A for FY ${EXTENSION.fy}, extended`, value: fmtDay(EXTENSION.mgt7), note: `Usual date: ${fmtDay(now.mgt7)}, for an AGM on 30 September.` },
          { label: "Cost of filing late", value: "₹100 a day", note: "For each form, with no upper limit." },
        ]}
        cta={{ href: startLink("/calendar"), label: "Track your dates in Stakethread" }}
        jump={{ href: "#calculator", label: "Work out your dates" }}
      />
      <GuideSection id="calculator" title="Your dates, from your AGM">
        <AnnualDatesCalculator />
      </GuideSection>
      <GuideSection title="Dates for this year and next" tint intro="Companies with a year ending 31 March and an AGM on 30 September, the last usual day for it.">
        <RuledTable
          caption="AOC-4 and MGT-7 due dates by financial year"
          head={["Filing", "FY 2025-26, usual", "FY 2025-26, extended", "FY 2026-27, usual"]}
          rows={[
            ["AOC-4, financial statements", fmtDay(now.aoc4), fmtDay(EXTENSION.aoc4), fmtDay(next.aoc4)],
            ["MGT-7 or MGT-7A, annual return", fmtDay(now.mgt7), fmtDay(EXTENSION.mgt7), fmtDay(next.mgt7)],
            ["AOC-4, One Person Company", fmtDay(now.opcAoc4), fmtDay(EXTENSION.aoc4), fmtDay(next.opcAoc4)],
          ]}
        />
        <p className="mt-5 max-w-3xl text-[14.5px] leading-relaxed text-fg-secondary">
          AOC-4 is due “within thirty days of” the AGM. We count the AGM day as day one and show the earlier date. Counting from the next day gives one day more. If you miss the
          extended date, the additional fee is counted from the original due date, not from the extended one.
        </p>
      </GuideSection>
      <GuideSection title="MGT-7 or MGT-7A?">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="surface-card rounded-3xl p-6 sm:p-7">
            <h3 className="text-[19px] font-semibold text-fg">MGT-7A, the shorter form</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-fg-secondary">
              For One Person Companies and small companies. A small company is a private company with paid-up capital up to ₹10 crore and turnover up to ₹100 crore. Both limits
              must be met. These limits apply from 1 December 2025.
            </p>
          </div>
          <div className="surface-card rounded-3xl p-6 sm:p-7">
            <h3 className="text-[19px] font-semibold text-fg">MGT-7, for everyone else</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-fg-secondary">
              Holding companies, subsidiaries, section 8 companies and companies set up by a special Act are never small companies, whatever their size. They file MGT-7. So does
              every public company.
            </p>
          </div>
        </div>
      </GuideSection>
      <GuideSection title="What to have ready" tint>
        <Entries
          items={[
            { title: "Hold the AGM", body: "Within 6 months of the year end, and not more than 15 months after the last one. A first AGM has 9 months from the end of the first financial year." },
            { title: "Finish the audit", body: "AOC-4 carries the financial statements the members adopted, with the board's report and the auditor's report." },
            { title: "Bring the registers up to date", body: "The annual return reports members, shareholding, directors and meetings as they stood on 31 March." },
            { title: "Check who must certify", body: "Listed companies, and companies with paid-up capital of ₹10 crore or more or turnover of ₹50 crore or more, also need a certificate in MGT-8 from a practising company secretary." },
          ]}
        />
      </GuideSection>
      <Questions
        items={[
          { q: "We didn't hold an AGM. Do we still file?", a: "Yes. Count the 30 and 60 days from the last date the AGM should have been held, and attach a statement of the reasons. Missing the AGM is a separate default." },
          {
            q: "What does it cost to file late?",
            a: (
              <>
                ₹100 a day for each form, on top of the normal fee.{" "}
                <Link href={GUIDE_PATHS.lateFees} className={textLink}>
                  Estimate yours
                </Link>
                . The Registrar can also order a penalty of ₹10,000 plus ₹100 a day, up to ₹2 lakh for the company and ₹50,000 for each officer in default. Small companies, One Person
                Companies and start-ups pay no more than half.
              </>
            ),
          },
          { q: "Does the extension cover a One Person Company?", a: "The circular covers AOC-4 for FY 2025-26 in general, and we read it as including One Person Companies. Confirm this with your CA before you rely on it." },
        ]}
      />
      <RuleAndSource
        id="annualFilings"
        sources={[
          { rule: "Section 137, financial statements", says: "AOC-4 within thirty days of the date of the AGM. One Person Companies: 180 days from the end of the financial year.", ...ACT.s137 },
          { rule: "Section 92, annual return", says: "MGT-7 or MGT-7A within sixty days from the date on which the AGM is held, or should have been held.", ...ACT.s92 },
          { rule: `MCA ${EXTENSION.circular}`, says: "FY 2025-26 forms can be filed without additional fees up to 31 December 2026 (AOC-4) and 31 January 2027 (MGT-7 and MGT-7A).", ...OFFICIAL.extension },
          { rule: "Rule 11, Management and Administration Rules, 2014", says: "MGT-7A for One Person Companies and small companies, MGT-7 for others, and when MGT-8 is needed.", ...RULE.management11 },
          { rule: "Section 2(85), small company", says: "The definition, the current limits, and the companies that can never be small.", ...ACT.small },
          { rule: "Ministry of Corporate Affairs", says: "Check here for a newer circular before you rely on an extended date.", ...OFFICIAL.mca },
        ]}
      />
      <RelatedGuides id="annualFilings" />
    </>
  );
}
