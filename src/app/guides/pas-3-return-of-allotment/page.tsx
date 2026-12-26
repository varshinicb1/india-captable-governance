import Link from "next/link";
import { Pas3Calculator } from "@/components/guides/calculators";
import { Entries, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource, RuledTable, startLink, textLink } from "@/components/guides/guide";
import { GUIDE_PATHS } from "@/lib/guides/paths";
import { guideMetadata } from "@/lib/guides/registry";
import { ACT, OFFICIAL, RULE } from "@/lib/guides/sources";

export const metadata = guideMetadata("pas3");

export default function Page() {
  return (
    <>
      <GuideHero
        title="Issuing shares: Form PAS-3"
        intro="PAS-3 tells the Registrar who got new shares. It is due within 15 days of a private placement, and within 30 days of any other allotment. For a private placement, you can't use the money until it is filed."
        answers={[
          { label: "Private placement", value: "15 days", note: "From the allotment. Most funding rounds are private placements." },
          { label: "Rights issue, bonus issue or ESOP exercise", value: "30 days", note: "From the allotment." },
        ]}
        cta={{ href: startLink("/filings"), label: "Prepare PAS-3 in Stakethread" }}
        jump={{ href: "#calculator", label: "Find your date" }}
      />
      <GuideSection id="calculator" title="Find your PAS-3 date">
        <Pas3Calculator />
      </GuideSection>
      <GuideSection title="Which date applies" tint>
        <RuledTable
          caption="PAS-3 due date by type of issue"
          head={["Type of issue", "PAS-3 is due in", "Approval"]}
          rows={[
            ["Private placement to chosen investors", "15 days", "Special resolution and valuation report"],
            ["Rights issue to existing members", "30 days", "Board resolution and letter of offer"],
            ["Bonus issue", "30 days", "Members' approval"],
            ["ESOP exercise", "30 days", "ESOP plan approved by the members"],
          ]}
        />
      </GuideSection>
      <GuideSection title="What goes in, and what to attach">
        <Entries
          items={[
            { title: "Details of the issue", body: "Date of allotment, class and number of shares, face value, premium, and whether they were issued for cash." },
            { title: "List of allottees", body: "Name, address, PAN, email, class of security, number, nominal value and amount paid for each person, certified by the person who signs the form." },
            { title: "Board resolution", body: <>A certified copy of the resolution that made the allotment. <Link href={GUIDE_PATHS.resolutionAllotment} className={textLink}>Copy the format</Link>.</> },
            { title: "Special resolution", body: <>For a private placement, with the reference number of the <Link href={GUIDE_PATHS.mgt14} className={textLink}>MGT-14</Link> already filed for it.</> },
            { title: "Valuation report", body: "From a registered valuer, for a preferential issue under section 62(1)(c) or an issue for something other than cash." },
            { title: "Contract, if not for cash", body: "A copy of the contract, duly stamped, under which the shares were allotted." },
          ]}
        />
      </GuideSection>
      <GuideSection title="A worked example" tint>
        <ol className="max-w-3xl space-y-0 border-l-2 border-line-strong pl-6 text-[15px] leading-relaxed">
          {[
            ["10 December 2026", "Members pass a special resolution for a private placement."],
            ["11 December 2026", "The company files MGT-14, then sends offer letters in PAS-4."],
            ["18 December 2026", "The investor pays into the separate bank account."],
            ["5 January 2027", "The board allots the shares. This is within 60 days of the money."],
            ["20 January 2027", "Last day to file PAS-3. The company can use the money once it is filed."],
          ].map(([d, t]) => (
            <li key={d} className="relative py-3">
              <span className="thread-knot absolute top-5 -left-[30px]" aria-hidden />
              <span className="font-num font-semibold text-fg">{d}</span>
              <span className="mt-0.5 block text-fg-secondary">{t}</span>
            </li>
          ))}
        </ol>
      </GuideSection>
      <Questions
        items={[
          {
            q: "What happens if PAS-3 is late?",
            a: (
              <>
                You pay an additional fee of 2 to 12 times the normal fee.{" "}
                <Link href={GUIDE_PATHS.lateFees} className={textLink}>
                  Estimate it
                </Link>
                . For a private placement, the company, its promoters and directors can also be ordered to pay ₹1,000 for each day of default, up to ₹25 lakh. For other issues, the company and each officer in
                default can be ordered to pay ₹1,000 a day or ₹1 lakh, whichever is less.
              </>
            ),
          },
          { q: "Do we file PAS-3 when we grant ESOPs?", a: "No. A grant gives a right to buy shares later. PAS-3 is due when an employee exercises and the board allots the shares." },
          { q: "How many people can we offer a private placement to?", a: "Up to 200 people in a financial year for each kind of security. Qualified institutional buyers and employees under an ESOP are not counted." },
          { q: "Do share transfers need PAS-3?", a: "No. A transfer moves existing shares from one person to another. PAS-3 is only for new shares." },
        ]}
      />
      <RuleAndSource
        id="pas3"
        sources={[
          { rule: "Section 42(8), private placement", says: "Return of allotment within fifteen days from the date of the allotment, with a complete list of allottees.", ...ACT.s42 },
          { rule: "Section 39(4) and (5)", says: "Return of allotment for every allotment of securities, and the penalty for default.", ...ACT.s39 },
          { rule: "Rule 12, Prospectus and Allotment of Securities Rules, 2014", says: "Form PAS-3 within thirty days, and the documents to attach.", ...RULE.allotment12 },
          { rule: "Rule 14 of the same rules", says: "Private placement: special resolution, PAS-4 and PAS-5, 200 people, and PAS-3 within fifteen days.", ...RULE.allotment14 },
          { rule: "Instruction kit for Form PAS-3", says: "The MCA's own field-by-field notes for the form.", ...OFFICIAL.pas3Kit },
        ]}
      />
      <RelatedGuides id="pas3" />
    </>
  );
}
