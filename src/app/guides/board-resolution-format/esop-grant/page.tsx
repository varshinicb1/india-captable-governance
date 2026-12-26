import { BoardFormat } from "@/components/guides/board-format";
import { Entries, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource } from "@/components/guides/guide";
import { templateLink } from "@/lib/guides/board-formats";
import { guideMetadata } from "@/lib/guides/registry";
import { ACT, RULE } from "@/lib/guides/sources";

export const metadata = guideMetadata("resolutionEsop");

export default function Page() {
  return (
    <>
      <GuideHero
        parent="resolutions"
        title="Board resolution for ESOPs"
        intro="You need two. First the board approves the ESOP plan and sends it to the members. Once the members approve it, the board passes a second resolution that grants options to named employees. Both formats are below."
        answers={[
          { label: "Earliest vesting", value: "1 year after grant", note: "No option can vest sooner." },
          { label: "Members' approval", value: "Special resolution", note: "The ESOP rules ask for it, and it is the safe route for a private company too." },
          { label: "File MGT-14 after the special resolution", value: "Within 30 days" },
        ]}
        cta={{ href: templateLink("br-esop-grant"), label: "Grant options in Stakethread" }}
        jump={{ href: "#format", label: "See the formats" }}
      />
      <GuideSection id="format" title="The two formats">
        <div className="space-y-6">
          <BoardFormat id="br-esop-plan" title="1. Approve the ESOP plan" />
          <BoardFormat id="br-esop-grant" title="2. Grant options to employees" />
        </div>
      </GuideSection>
      <GuideSection title="The order to do it in" tint>
        <Entries
          items={[
            { title: "Check your articles", body: "They should allow the company to issue shares under an employee stock option scheme." },
            { title: "Board approves the plan", body: "Use the first format. Attach the plan and the notice of the general meeting." },
            { title: "Members approve it", body: "The notice must explain the pool, who is eligible, vesting, the exercise price or how it is set, and the other points in Rule 12(2)." },
            { title: "Get separate approval where needed", body: "A separate resolution is needed to give one employee options worth 1% or more of the issued capital in a year, or to include staff of a holding or subsidiary company." },
            { title: "Board grants the options", body: "Use the second format. Send each person a grant letter and enter the grant in the register of employee stock options, Form SH-6." },
            { title: "File PAS-3 on exercise, not on grant", body: "A grant issues no shares, so there is nothing to file. When someone exercises and shares are allotted, PAS-3 is due within 30 days." },
          ]}
        />
      </GuideSection>
      <Questions
        items={[
          { q: "Can founders get ESOPs?", a: "Generally no. Promoters, and directors who hold more than 10% of the equity, are left out of the definition of employee. A company recognised as a start-up by DPIIT can include them for 10 years from its incorporation." },
          { q: "Can an employee sell or transfer options?", a: "No. Options can't be transferred, pledged or mortgaged. If the employee dies, all options granted to them vest in their legal heirs or nominees." },
          {
            q: "Is an ordinary resolution enough for a private company?",
            a: "A 2015 notification lets private companies use an ordinary resolution under section 62(1)(b), if they are up to date with their annual filings. Rule 12 still says special resolution. Ask your CS which one to pass. A special resolution satisfies both.",
          },
        ]}
      />
      <RuleAndSource
        id="resolutionEsop"
        sources={[
          { rule: "Section 62(1)(b)", says: "Shares can be offered to employees under a stock option scheme approved by the members.", ...ACT.s62 },
          { rule: "Rule 12, Share Capital and Debentures Rules, 2014", says: "Special resolution, contents of the notice, minimum one year between grant and vesting, who counts as an employee, and Form SH-6.", ...RULE.capital12 },
          { rule: "G.S.R. 464(E), 5 June 2015", says: "For private companies, “ordinary resolution” replaces “special resolution” in section 62(1)(b).", ...RULE.privateExemption },
          { rule: "Section 117", says: "Special resolutions are filed within 30 days of being passed.", ...ACT.s117 },
        ]}
      />
      <RelatedGuides id="resolutionEsop" />
    </>
  );
}
