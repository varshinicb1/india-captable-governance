import Link from "next/link";
import { Mgt14Calculator } from "@/components/guides/calculators";
import { Entries, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource, RuledTable, startLink, textLink } from "@/components/guides/guide";
import { GUIDE_PATHS } from "@/lib/guides/paths";
import { guideMetadata } from "@/lib/guides/registry";
import { ACT, RULE } from "@/lib/guides/sources";

export const metadata = guideMetadata("mgt14");

export default function Page() {
  return (
    <>
      <GuideHero
        title="Special resolutions: Form MGT-14"
        intro="File a special resolution with the Registrar in Form MGT-14 within 30 days of passing it. A private company can skip MGT-14 for most board resolutions, but not for its special resolutions."
        answers={[
          { label: "File MGT-14", value: "Within 30 days", note: "Of the date the resolution is passed." },
          { label: "For a private placement", value: "Before the offer", note: "File it before the offer letters go out, even if 30 days are left." },
          { label: "Votes for a special resolution", value: "3 to 1", note: "Votes in favour must be at least three times the votes against." },
        ]}
        cta={{ href: startLink("/filings"), label: "Prepare MGT-14 in Stakethread" }}
        jump={{ href: "#calculator", label: "Find your date" }}
      />
      <GuideSection id="calculator" title="Find your MGT-14 date">
        <Mgt14Calculator />
      </GuideSection>
      <GuideSection title="Does this resolution need MGT-14?" tint intro="For a private company that is up to date with its annual filings.">
        <RuledTable
          caption="Common resolutions and whether MGT-14 is needed"
          head={["Resolution", "MGT-14", "Note"]}
          rows={[
            ["Special resolution of the members", "Yes", "Such as changing the articles, name or objects"],
            ["Special resolution for a private placement", "Yes, first", "Before the offer letters go out"],
            ["Special resolution for an ESOP plan", "Yes", "If you passed a special resolution"],
            ["Appointing a managing director", "Yes", "Board or members' resolution or agreement"],
            ["Board resolution to issue shares by private placement", "Yes, first", "Rule 14(8), even for a private company"],
            ["Other board resolutions under section 179(3)", "No", "Exempt for private companies"],
            ["Ordinary resolutions, such as adopting accounts", "Usually no", "Unless another section asks for it"],
          ]}
        />
      </GuideSection>
      <GuideSection title="What to attach">
        <Entries
          items={[
            { title: "Certified copy of the resolution", body: "With the explanatory statement under section 102 that went with the notice." },
            { title: "Notice of the meeting", body: "The notice sent to the members. Add the consent for shorter notice, if you used it." },
            { title: "Changed memorandum or articles", body: "The full altered document, if the resolution changed it." },
            { title: "The agreement, if there is one", body: "For example the managing director's agreement." },
          ]}
        />
      </GuideSection>
      <GuideSection title="A worked example" tint>
        <p className="max-w-3xl text-[16px] leading-relaxed text-fg-secondary">
          The members pass a special resolution on <strong className="font-semibold text-fg">5 January 2027</strong> to approve a private placement. MGT-14 is due by{" "}
          <strong className="font-semibold text-fg">4 February 2027</strong>. The company wants to send offer letters on 8 January, so it files MGT-14 on 6 January. When it later files{" "}
          <Link href={GUIDE_PATHS.pas3} className={textLink}>
            PAS-3
          </Link>
          , it quotes the MGT-14 reference number.
        </p>
      </GuideSection>
      <Questions
        items={[
          {
            q: "What happens if MGT-14 is late?",
            a: (
              <>
                You pay an additional fee of 2 to 12 times the normal fee.{" "}
                <Link href={GUIDE_PATHS.lateFees} className={textLink}>
                  Estimate it
                </Link>
                . The Registrar can also order a penalty of ₹10,000 plus ₹100 a day, up to ₹2 lakh for the company and ₹50,000 for each officer in default.
              </>
            ),
          },
          { q: "Why does being up to date matter?", a: "The exemptions for private companies only apply if the company has not defaulted in filing its financial statements or annual return. If yours has, file board resolutions under section 179(3) too." },
          { q: "Does a private company file MGT-14 to approve its accounts?", a: "No, if it is up to date with its annual filings. The board resolution that approves the accounts is under section 179(3), and private companies are exempt." },
        ]}
      />
      <RuleAndSource
        id="mgt14"
        sources={[
          { rule: "Section 117, resolutions to be filed", says: "Within thirty days of passing. Lists the resolutions, and sets the penalty.", ...ACT.s117 },
          { rule: "Rule 24, Management and Administration Rules, 2014", says: "The form is MGT-14.", href: "https://ca2013.com/rule-24-companies-management-administration-rules2014/", site: RULE.management11.site },
          { rule: "G.S.R. 464(E), 5 June 2015", says: "Private companies need not file board resolutions under section 179(3). A 2017 notification limits this to companies that are up to date with annual filings.", ...RULE.privateExemption },
          { rule: "Rule 14(8), Prospectus and Allotment of Securities Rules, 2014", says: "No private placement offer until the special resolution or board resolution has been filed.", ...RULE.allotment14 },
        ]}
      />
      <RelatedGuides id="mgt14" />
    </>
  );
}
