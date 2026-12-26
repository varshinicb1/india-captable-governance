import Link from "next/link";
import { BoardFormat, BOARD_PROCESS } from "@/components/guides/board-format";
import { Entries, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource, startLink, textLink } from "@/components/guides/guide";
import { GUIDE_PATHS } from "@/lib/guides/paths";
import { guideMetadata, GUIDES, RESOLUTION_GUIDES } from "@/lib/guides/registry";
import { ACT } from "@/lib/guides/sources";

export const metadata = guideMetadata("resolutions");

const AFTER: Record<string, string> = {
  resolutionAllotment: "PAS-3, in 15 or 30 days",
  resolutionEsop: "MGT-14 for a special resolution, in 30 days",
  resolutionDirector: "DIR-12, in 30 days",
  resolutionBank: "Nothing with the Registrar. Give the bank a certified copy",
};

export default function Page() {
  return (
    <>
      <GuideHero
        title="Board resolution format"
        intro="A board resolution names the company and the meeting, says what the board resolved and under which section, and gives someone authority to carry it out. A director or the company secretary then signs a certified true copy. Pick yours below and copy it."
        answers={[
          { label: "Words that make the decision", value: "RESOLVED THAT", note: "Then RESOLVED FURTHER THAT for each extra step or authority." },
          { label: "Notice of the meeting", value: "7 days", note: "To every director, in writing. Shorter for urgent business." },
          { label: "Quorum", value: "2 directors", note: "Or one-third of the board, if that is more." },
        ]}
        cta={{ href: startLink("/templates"), label: "Write a resolution in Stakethread" }}
        jump={{ href: "#pick", label: "Pick a format" }}
      />
      <GuideSection id="pick" title="Pick a format">
        <ul className="border-t border-line-strong">
          {RESOLUTION_GUIDES.map((id) => (
            <li key={id} className="grid gap-1 border-b border-line py-6 md:grid-cols-[1.1fr_1.5fr_1.2fr] md:gap-8">
              <h3>
                <Link href={GUIDE_PATHS[id]} className={`${textLink} inline-block py-1 text-[17px]`}>
                  {GUIDES[id].name}
                </Link>
              </h3>
              <p className="text-[14.5px] leading-relaxed text-fg-secondary md:pt-1.5">{GUIDES[id].blurb}</p>
              <p className="text-[14.5px] leading-relaxed text-fg-secondary md:pt-1.5">
                <span className="text-fg-muted">File after: </span>
                {AFTER[id]}
              </p>
            </li>
          ))}
        </ul>
      </GuideSection>
      <GuideSection
        id="format"
        title="What a finished format looks like"
        tint
        intro="This is the bank account resolution. The other formats have the same parts: the heading, the company's CIN and address, the resolution, and the certified signature."
      >
        <BoardFormat id="br-bank-account" />
      </GuideSection>
      <GuideSection title="How to pass it properly">
        <Entries
          items={[
            ...BOARD_PROCESS,
            {
              title: "Know what needs a real meeting",
              body: "Section 179(3) lists decisions the board must take at a meeting, such as issuing shares, borrowing money and approving the accounts. A circular resolution is not enough for those.",
            },
          ]}
        />
      </GuideSection>
      <Questions
        items={[
          {
            q: "Can directors approve a resolution by email?",
            a: "Yes, for matters that don't need a meeting. Under section 175, send the draft with its papers to every director. It passes when a majority of the directors entitled to vote approve it. If one-third of the directors ask for a meeting, it must go to a meeting. Note the resolution at the next board meeting.",
          },
          { q: "Who signs the certified true copy?", a: "Usually a director or the company secretary, with their name, designation and DIN or membership number. Banks and investors may name who they want to sign." },
          { q: "Does a board resolution need stamp paper?", a: "Not usually, because it records a decision and isn't an agreement. Some banks and authorities ask for the company's letterhead or their own wording, so check with whoever will receive it." },
        ]}
      />
      <RuleAndSource
        id="resolutions"
        sources={[
          { rule: "Section 173, board meetings", says: "At least 7 days' notice to every director. Shorter notice is allowed for urgent business, on conditions.", ...ACT.s173 },
          { rule: "Section 175, resolutions by circulation", says: "Draft and papers to all directors, approval by a majority, and a note in the minutes of the next meeting.", ...ACT.s175 },
          { rule: "Section 179, powers of the board", says: "Lists the decisions that must be made at a meeting of the board.", ...ACT.s179 },
        ]}
      />
      <RelatedGuides id="resolutions" />
    </>
  );
}
