import Link from "next/link";
import { LateFeeCalculator } from "@/components/guides/calculators";
import { GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource, RuledTable, startLink, textLink } from "@/components/guides/guide";
import { fmtInr } from "@/lib/format";
import { additionalFeeMultiple, CAPITAL_SLABS, normalMcaFee } from "@/lib/guides/calc";
import { GUIDE_PATHS } from "@/lib/guides/paths";
import { guideMetadata } from "@/lib/guides/registry";
import { ACT, OFFICIAL, RULE } from "@/lib/guides/sources";

export const metadata = guideMetadata("lateFees");

const DELAYS = [
  { label: "Up to 30 days", on: 30 },
  { label: "31 to 60 days", on: 60 },
  { label: "61 to 90 days", on: 90 },
  { label: "91 to 180 days", on: 180 },
  { label: "More than 180 days", on: 181 },
];

export default function Page() {
  return (
    <>
      <GuideHero
        title="MCA late fee calculator"
        intro="A late AOC-4 or MGT-7 costs ₹100 a day with no upper limit. Most other forms cost 2 to 12 times the normal filing fee, depending on how late you are. Enter your dates to estimate yours."
        answers={[
          { label: "AOC-4, MGT-7 and MGT-7A", value: "₹100 a day", note: "For each form, plus the normal fee." },
          { label: "PAS-3, MGT-14, DIR-12, DPT-3", value: "2x to 12x", note: "Times the normal fee, plus the normal fee itself." },
          { label: "Normal fee", value: "₹200 to ₹600", note: "It depends on your authorised capital." },
        ]}
        cta={{ href: startLink("/filings"), label: "Track filings in Stakethread" }}
        jump={{ href: "#calculator", label: "Go to the calculator" }}
      />
      <GuideSection id="calculator" title="Estimate your fee">
        <LateFeeCalculator />
      </GuideSection>
      <GuideSection title="How the fee grows" tint intro="Additional fee as a multiple of the normal fee, for forms that are not charged by the day.">
        <RuledTable
          caption="Additional fee multiples by length of delay"
          head={["Delay", "Additional fee", "If the normal fee is ₹400"]}
          rows={DELAYS.map((d) => {
            const x = additionalFeeMultiple("MGT-14", d.on);
            return [d.label, `${x} times`, `${fmtInr(400 * x)} extra`];
          })}
        />
        <p className="mt-5 max-w-3xl text-[14.5px] leading-relaxed text-fg-secondary">
          ADT-1 has a lower first step: an amount equal to the normal fee for a delay of up to 15 days. PAS-3 and INC-22 have a higher table, from 3 to 18 times, for a company that has filed the
          form late on two or more occasions within 365 days.
        </p>
      </GuideSection>
      <GuideSection title="Normal filing fee">
        <RuledTable
          caption="Normal filing fee by authorised share capital"
          head={["Authorised share capital", "Fee for each form"]}
          rows={CAPITAL_SLABS.map((s) => [s.label, fmtInr(normalMcaFee(s.sample))])}
        />
        <p className="mt-5 max-w-3xl text-[14.5px] leading-relaxed text-fg-secondary">
          This calculator leaves out forms with their own fee tables: increases in authorised capital (SH-7), charges (CHG-1, CHG-4, CHG-9), LLP forms and DIR-3 KYC.
        </p>
      </GuideSection>
      <Questions
        items={[
          {
            q: "Is the late fee the same as a penalty?",
            a: "No. The additional fee is what you pay the MCA portal to file late. A penalty is ordered by the Registrar for the default itself, against the company and its officers. Paying the additional fee doesn't always end the matter.",
          },
          {
            q: "Do extended dates change the fee?",
            a: (
              <>
                Yes. For FY 2025-26 there is no additional fee on AOC-4 up to 31 December 2026, or on MGT-7 and MGT-7A up to 31 January 2027. After that, the count goes back to the original due
                date.{" "}
                <Link href={GUIDE_PATHS.annualFilings} className={textLink}>
                  See all the dates
                </Link>
                .
              </>
            ),
          },
          {
            q: "What about a late FC-GPR?",
            a: (
              <>
                That fee goes to the RBI and has its own formula.{" "}
                <Link href={`${GUIDE_PATHS.fcGpr}#calculator`} className={textLink}>
                  Use the FC-GPR calculator
                </Link>
                .
              </>
            ),
          },
          { q: "Why might the portal show a different amount?", a: "It uses the capital and dates on the form, any fee relief or scheme running that day, and your filing history. The portal's figure is the one you pay." },
        ]}
      />
      <RuleAndSource
        id="lateFees"
        sources={[
          { rule: "Rule 12, Registration Offices and Fees Rules, 2014, and its table of fees", says: "Normal fees by authorised capital, ₹100 a day for section 92 and 137 forms, and the multiples for other forms.", ...RULE.fees12 },
          { rule: "Section 92(5), annual return", says: "Penalty for not filing: ₹10,000 plus ₹100 a day, up to ₹2 lakh for a company and ₹50,000 for an officer.", ...ACT.s92 },
          { rule: "Section 137(3), financial statements", says: "Penalty for not filing: ₹10,000 plus ₹100 a day, up to ₹2 lakh for a company and ₹50,000 for the officers responsible.", ...ACT.s137 },
          { rule: "Ministry of Corporate Affairs", says: "The MCA portal has its own fee calculator and works out the fee when you file.", ...OFFICIAL.mca },
        ]}
      />
      <RelatedGuides id="lateFees" />
    </>
  );
}
