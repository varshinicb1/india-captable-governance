import { Entries, FormatSheet, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource, RuledTable, startLink } from "@/components/guides/guide";
import { guideMetadata } from "@/lib/guides/registry";
import { ACT, OFFICIAL, RULE } from "@/lib/guides/sources";

export const metadata = guideMetadata("shareCertificate");

/** Form SH-1 as notified, laid out for copying. Only the blanks are ours. */
const SH1 = `**Form No. SH-1**
**Share Certificate**
[Pursuant to sub-section (3) of section 46 of the Companies Act, 2013 and rule 5(2) of the Companies (Share Capital and Debentures) Rules 2014]

**[NAME OF THE COMPANY] PRIVATE LIMITED**
Corporate Identification Number: [CIN]
(Incorporated under the Companies Act, [1956 or 2013])
Registered Office: [full address]

This is to certify that the person(s) named in this Certificate is/are the Registered Holder(s) of the within mentioned share(s) bearing the distinctive number(s) herein specified in the above named Company subject to the Memorandum and Articles of Association of the Company and the amount endorsed herein has been paid up on each such share.

**EQUITY SHARES EACH OF RUPEES** [nominal value] (Nominal value)
**AMOUNT PAID-UP PER SHARE RUPEES** [amount paid up]

Register Folio No: [folio number]
Certificate No: [certificate number]
Name(s) of the Holder(s): [name of each holder]
No. of shares held: [number in words] (in words) [number in figures] (in figures)
Distinctive No.(s): From [first number] To [last number] (Both inclusive)

Given under the common seal of the Company this [day] day of [month] [year]

(1) Director: ______________________
(2) Director: ______________________
(3) Secretary/any other authorized person: ______________________

Note: No transfer of the Share(s) comprised in the Certificate can be registered unless accompanied by this Certificate.`;

export default function Page() {
  return (
    <>
      <GuideHero
        title="Share certificate format, Form SH-1"
        intro="A paper share certificate follows Form SH-1. It names the holder, the folio, the number of shares, their distinctive numbers and the amount paid up, and two directors, or a director and the company secretary, sign it. Copy the official layout below."
        answers={[
          { label: "Issue it after an allotment", value: "Within 2 months" },
          { label: "Issue it after a transfer", value: "Within 1 month", note: "Of receiving the transfer documents." },
          { label: "Not for demat shares", value: "No certificate", note: "Shares in demat form are shown in the holder's demat account instead." },
        ]}
        cta={{ href: startLink("/capital"), label: "Print certificates from Stakethread" }}
        jump={{ href: "#format", label: "See the format" }}
      />
      <GuideSection id="format" title="The format" intro="This is the layout notified with the rules. A certificate has to be in this form or as near to it as possible.">
        <FormatSheet id="sh-1" title="Form SH-1, share certificate" text={SH1}>
          If the company has no common seal, replace “Given under the common seal of the Company” with “Signed for the Company”. For preference shares, change the class of shares. Replace the other text in [square brackets] too, except the reference to section 46 under the title.
        </FormatSheet>
      </GuideSection>
      <GuideSection title="A filled example" tint intro="Asha Rao subscribes to 2,500 equity shares of ₹10 each at a premium of ₹390, fully paid. The company had already issued 10,000 shares. The people and numbers are made up.">
        <RuledTable
          caption="Example entries for a share certificate"
          head={["On the certificate", "What to write", "Why"]}
          rows={[
            ["Nominal value", "₹10", "The face value, without the premium."],
            ["Amount paid up per share", "₹10", "Fully paid. The ₹390 premium is not shown here."],
            ["Shares held", "Two thousand five hundred (2,500)", "In words and in figures."],
            ["Distinctive numbers", "10,001 to 12,500", "They carry on from the last share issued, and both ends count."],
          ]}
        />
      </GuideSection>
      <GuideSection title="Before you sign">
        <Entries
          items={[
            { title: "Check whether paper is allowed", body: "A private company that is not a small company must issue new shares in demat form only, under Rule 9B. Holding and subsidiary companies are never small companies. Check your own start date with your CS." },
            { title: "Pass a board resolution", body: "Certificates are issued under a board resolution, and against the letter of allotment if one was sent." },
            { title: "Use the right signatories", body: "Two directors, or one director and the company secretary. Printed or digital signatures are allowed. A rubber stamp is not. A One Person Company uses its director and the company secretary or another authorised person." },
            { title: "Enter it in the register", body: "Record the certificate in the register of members with the name of the person it was issued to and the date." },
            { title: "Check the stamp duty", body: "Share certificates carry stamp duty, and the rate and way to pay depend on the state and on whether the shares are paper or demat. Ask your CS for the rate where your registered office is." },
            { title: "Number them in order", body: "Certificate numbers, folios and distinctive numbers should each run without gaps or repeats." },
          ]}
        />
      </GuideSection>
      <Questions
        items={[
          { q: "What is the penalty for issuing certificates late?", a: "The company and every officer in default can each be ordered to pay ₹50,000 under section 56(6)." },
          { q: "A shareholder lost their certificate. Can we issue another?", a: "Yes, with the board's consent and on the terms the board sets, such as proof of loss and an indemnity. The new certificate must say that it is a duplicate, and it goes in a separate register in Form SH-2." },
          { q: "Do founders get certificates too?", a: "Yes. People who signed the memorandum should get theirs within two months of incorporation, if the shares are on paper." },
        ]}
      />
      <RuleAndSource
        id="shareCertificate"
        sources={[
          { rule: "Form SH-1", says: "The notified layout of a share certificate.", ...OFFICIAL.sh1 },
          { rule: "Section 46, certificate of shares", says: "A certificate under the seal, if any, or signed by two directors, or by a director and the company secretary, is evidence of the holder's title.", ...ACT.s46 },
          { rule: "Rule 5, Share Capital and Debentures Rules, 2014", says: "Form SH-1 or as near to it as possible, board resolution, who signs, and the entry in the register.", ...RULE.capital5 },
          { rule: "Section 56(4) and (6)", says: "Two months from incorporation or allotment, one month from receiving a transfer, and ₹50,000 for default.", ...ACT.s56 },
          { rule: "Ministry of Corporate Affairs", says: "The ministry's site for the current Act, rules and forms.", ...OFFICIAL.mca },
        ]}
      />
      <RelatedGuides id="shareCertificate" />
    </>
  );
}
