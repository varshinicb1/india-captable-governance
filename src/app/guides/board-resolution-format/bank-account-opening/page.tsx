import { BoardFormat, BOARD_PROCESS } from "@/components/guides/board-format";
import { Entries, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource } from "@/components/guides/guide";
import { templateLink } from "@/lib/guides/board-formats";
import { guideMetadata } from "@/lib/guides/registry";
import { ACT } from "@/lib/guides/sources";

export const metadata = guideMetadata("resolutionBank");

export default function Page() {
  return (
    <>
      <GuideHero
        parent="resolutions"
        title="Board resolution to open a bank account"
        intro="The bank wants a certified copy of a board resolution that names the bank and branch, the people who can sign, and whether they sign alone or together. Copy the format below. There is nothing to file with the Registrar."
        answers={[
          { label: "Form to file with the Registrar", value: "None", note: "The bank keeps a certified copy." },
          { label: "Say how signatories operate it", value: "Singly or jointly", note: "You can also allow one signature up to a limit and two above it." },
          { label: "Who certifies the copy", value: "A director or the CS", note: "Some banks want a director who is not the signatory." },
        ]}
        cta={{ href: templateLink("br-bank-account"), label: "Fill this in Stakethread" }}
        jump={{ href: "#format", label: "See the formats" }}
      />
      <GuideSection id="format" title="The formats" intro="Ask your bank first if it has its own wording. Many do, and they may not accept another.">
        <div className="space-y-6">
          <BoardFormat id="br-bank-account" title="Open a current account" />
          <BoardFormat id="br-change-signatories" title="Change who can sign" />
        </div>
      </GuideSection>
      <GuideSection title="Get it right the first time" tint>
        <Entries
          items={[
            { title: "Match the names to their ID", body: "Write each signatory's name exactly as it is on their PAN. A mismatch is an easy reason for a bank to send the form back." },
            { title: "Name the net banking administrator", body: "Say who can add users and set limits online, and not only who signs cheques." },
            { title: "Keep a second person", body: "If one person signs alone and leaves, payments stop until the bank accepts a new resolution." },
            BOARD_PROCESS[2]!,
          ]}
        />
      </GuideSection>
      <Questions
        items={[
          { q: "Can this be passed by circulation?", a: "Yes, in most companies. Opening an account is not in the list of decisions that section 179(3) keeps for a meeting. Borrowing is in that list, so an overdraft or loan needs a board meeting. Your articles or your bank may still ask for a meeting." },
          { q: "What else does the bank ask for?", a: "Usually the certificate of incorporation, the memorandum and articles, the company's PAN, proof of address, and KYC papers for the directors, signatories and main owners. Each bank has its own list." },
          { q: "Do we need a separate account for share money?", a: "Yes, for a private placement. The money must be kept in a separate account with a scheduled bank, and can only be used for allotment or refund until PAS-3 is filed." },
        ]}
      />
      <RuleAndSource
        id="resolutionBank"
        sources={[
          { rule: "Section 179, powers of the board", says: "The board acts for the company. Borrowing must be decided at a meeting. Opening a bank account is not on that list.", ...ACT.s179 },
          { rule: "Section 175, resolutions by circulation", says: "How to pass a resolution without a meeting.", ...ACT.s175 },
          { rule: "Section 42(6), private placement money", says: "Application money is kept in a separate bank account with a scheduled bank.", ...ACT.s42 },
        ]}
      />
      <RelatedGuides id="resolutionBank" />
    </>
  );
}
