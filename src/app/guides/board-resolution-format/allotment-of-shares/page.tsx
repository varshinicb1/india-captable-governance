import Link from "next/link";
import { BoardFormat } from "@/components/guides/board-format";
import { Entries, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource, textLink } from "@/components/guides/guide";
import { templateLink } from "@/lib/guides/board-formats";
import { GUIDE_PATHS } from "@/lib/guides/paths";
import { guideMetadata } from "@/lib/guides/registry";
import { ACT, RULE } from "@/lib/guides/sources";

export const metadata = guideMetadata("resolutionAllotment");

export default function Page() {
  return (
    <>
      <GuideHero
        parent="resolutions"
        title="Board resolution for allotment of shares"
        intro="The board allots shares by a resolution passed at a board meeting, after the subscription money has arrived. It names each person, the number and class of shares, the face value and the premium. Copy the format below."
        answers={[
          { label: "Where to pass it", value: "At a board meeting", note: "Issuing securities can't be decided by circulation." },
          { label: "File PAS-3 after a private placement", value: "Within 15 days" },
          { label: "File PAS-3 after any other issue", value: "Within 30 days", note: "Rights issue, bonus issue or ESOP exercise." },
        ]}
        cta={{ href: templateLink("br-allotment"), label: "Fill this in Stakethread" }}
        jump={{ href: "#format", label: "See the format" }}
      />
      <GuideSection id="format" title="The format" intro="Worded for a private placement of equity shares. For a rights issue, change the last words of the first paragraph to “rights issue (s.62(1)(a))” and remove the special resolution.">
        <BoardFormat id="br-allotment" />
      </GuideSection>
      <GuideSection title="Before the meeting, and after" tint>
        <Entries
          items={[
            { title: "Check the authorised capital", body: "The new shares must fit within it. If they don't, increase it first and file SH-7." },
            {
              title: "Get the members' approval filed",
              body: (
                <>
                  A private placement needs a special resolution and a valuation report.{" "}
                  <Link href={GUIDE_PATHS.mgt14} className={textLink}>
                    File MGT-14
                  </Link>{" "}
                  before the offer letters go out.
                </>
              ),
            },
            { title: "Count 60 days from the money", body: "Allot within 60 days of receiving private placement money. If you can't, return it within the next 15 days, or pay 12% a year interest from the 60th day." },
            {
              title: "File PAS-3",
              body: (
                <>
                  Private placement money can&apos;t be used until it is filed.{" "}
                  <Link href={GUIDE_PATHS.pas3} className={textLink}>
                    Find your PAS-3 date
                  </Link>
                  .
                </>
              ),
            },
            { title: "Issue certificates or demat credit", body: "Within two months of allotment. A private company that is not a small company must issue in demat form." },
            { title: "Update the register of members", body: "Enter each allottee, with folio and distinctive numbers for paper shares." },
          ]}
        />
      </GuideSection>
      <Questions
        items={[
          { q: "Do we need one resolution for each investor?", a: "No. One resolution can allot to several people in the same issue. List each name, number of shares and amount." },
          {
            q: "Can we allot before all the money arrives?",
            a: "Each person can only be allotted shares against money, or other consideration, that the company has received or agreed to. The format says the full subscription money has been received. If your issue is partly paid or for something other than cash, ask your CS to reword it.",
          },
          {
            q: "One investor is outside India. What changes?",
            a: (
              <>
                You also report the issue to the RBI in{" "}
                <Link href={GUIDE_PATHS.fcGpr} className={textLink}>
                  Form FC-GPR
                </Link>{" "}
                within 30 days of issuing the shares.
              </>
            ),
          },
        ]}
      />
      <RuleAndSource
        id="resolutionAllotment"
        sources={[
          { rule: "Section 179(3)(c)", says: "The board decides to issue securities at a meeting of the board.", ...ACT.s179 },
          { rule: "Section 42, private placement", says: "Allot within 60 days of receiving the money. File the return of allotment within 15 days. No use of the money until then.", ...ACT.s42 },
          { rule: "Section 62, further issue of shares", says: "Rights issues, ESOPs, and issues to other people by special resolution at a price set by a registered valuer's report.", ...ACT.s62 },
          { rule: "Rule 12, Prospectus and Allotment of Securities Rules, 2014", says: "Return of allotment in Form PAS-3 within 30 days, with its attachments.", ...RULE.allotment12 },
        ]}
      />
      <RelatedGuides id="resolutionAllotment" />
    </>
  );
}
