import { BoardFormat } from "@/components/guides/board-format";
import { Entries, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource } from "@/components/guides/guide";
import { templateLink } from "@/lib/guides/board-formats";
import { guideMetadata } from "@/lib/guides/registry";
import { ACT, RULE } from "@/lib/guides/sources";

export const metadata = guideMetadata("resolutionDirector");

export default function Page() {
  return (
    <>
      <GuideHero
        parent="resolutions"
        title="Board resolution to appoint a director"
        intro="The board can appoint an additional director by its own resolution if the articles allow it. That person holds office until the next annual general meeting, when the members can appoint them. Copy the format below, or the one for a resignation."
        answers={[
          { label: "File DIR-12", value: "Within 30 days", note: "Of the appointment. Take the person's written consent in DIR-2 first." },
          { label: "How long the appointment lasts", value: "Until the next AGM", note: "Or the last date the AGM should have been held, if that is earlier." },
          { label: "Must be in your articles", value: "Power to appoint", note: "If the articles don't give the board this power, the members appoint the director." },
        ]}
        cta={{ href: templateLink("br-additional-director"), label: "Fill this in Stakethread" }}
        jump={{ href: "#format", label: "See the formats" }}
      />
      <GuideSection id="format" title="The formats">
        <div className="space-y-6">
          <BoardFormat id="br-additional-director" title="Appoint an additional director" />
          <BoardFormat id="br-director-resignation" title="Note a director's resignation" />
        </div>
      </GuideSection>
      <GuideSection title="Steps for a new director" tint>
        <Entries
          items={[
            { title: "Get a DIN and a digital signature", body: "The person needs a Director Identification Number before they can be appointed." },
            { title: "Collect DIR-2 and DIR-8", body: "DIR-2 is their consent to act. DIR-8 is their declaration that they are not disqualified." },
            { title: "Check who can't be appointed this way", body: "A person who failed to get appointed as a director at a general meeting can't be made an additional director." },
            { title: "Pass the resolution and file DIR-12", body: "Attach the consent and the certified resolution. Then update the register of directors." },
            { title: "Put it to the members", body: "Add an ordinary resolution to the AGM notice, or the appointment ends on that day." },
            { title: "Check nationality rules", body: "Nationals of countries that share a land border with India need security clearance from the Ministry of Home Affairs first." },
          ]}
        />
      </GuideSection>
      <Questions
        items={[
          { q: "When does a resignation take effect?", a: "On the day the company receives the notice, or a later date stated in it. It doesn't wait for the board to accept it. The company files DIR-12 within 30 days of receiving it." },
          { q: "Can one resolution cover two new directors?", a: "It can, but a separate resolution for each person is cleaner. It keeps each DIR-12 attachment clear and lets the board vote on each name." },
          { q: "What if DIR-12 is late?", a: "The MCA charges a multiple of the normal filing fee that grows with the delay, from 2 times within 30 days to 12 times after 180 days." },
        ]}
      />
      <RuleAndSource
        id="resolutionDirector"
        sources={[
          { rule: "Section 161(1), additional directors", says: "If the articles allow it, the board can appoint an additional director until the next AGM or its last due date, whichever is earlier.", ...ACT.s161 },
          { rule: "Rule 8, Appointment and Qualification of Directors Rules, 2014", says: "Consent to act as a director in Form DIR-2, on or before the appointment.", ...RULE.directors8 },
          { rule: "Rule 18 of the same rules", says: "Changes among directors are filed in Form DIR-12 within 30 days.", ...RULE.directors18 },
          { rule: "Section 168, resignation", says: "Takes effect when the company receives the notice, or on the later date in it.", ...ACT.s168 },
        ]}
      />
      <RelatedGuides id="resolutionDirector" />
    </>
  );
}
