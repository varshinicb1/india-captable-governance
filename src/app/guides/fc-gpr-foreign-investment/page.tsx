import Link from "next/link";
import { FcGprCalculator } from "@/components/guides/calculators";
import { Entries, GuideHero, GuideSection, Questions, RelatedGuides, RuleAndSource, startLink, textLink } from "@/components/guides/guide";
import { GUIDE_PATHS } from "@/lib/guides/paths";
import { guideMetadata } from "@/lib/guides/registry";
import { OFFICIAL } from "@/lib/guides/sources";

export const metadata = guideMetadata("fcGpr");

export default function Page() {
  return (
    <>
      <GuideHero
        title="Foreign investment: Form FC-GPR"
        intro="When an Indian company issues shares to someone who lives outside India, it reports the issue to the RBI in Form FC-GPR within 30 days. You file it online in the RBI's FIRMS portal, and your bank checks it first."
        answers={[
          { label: "File FC-GPR", value: "Within 30 days", note: "From the date the shares are issued, not the date the money came in." },
          { label: "Issue the shares", value: "Within 60 days", note: "Of receiving the money. Otherwise refund it within the next 15 days." },
          { label: "Late submission fee", value: "₹7,500 and up", note: "Plus 0.025% of the amount for each year of delay." },
        ]}
        cta={{ href: startLink("/filings"), label: "Prepare FC-GPR in Stakethread" }}
        jump={{ href: "#calculator", label: "Find your date and fee" }}
      />
      <GuideSection id="calculator" title="Your date, and the fee if you are late">
        <FcGprCalculator />
      </GuideSection>
      <GuideSection title="What to collect" tint intro="The bank that received the money checks the form before it reaches the RBI, and it can ask for more. This is what banks usually want.">
        <Entries
          items={[
            { title: "Proof of the money", body: "The foreign inward remittance certificate (FIRC) for each payment, and the KYC report on the sender from their bank." },
            { title: "Valuation certificate", body: "It shows the price is not below fair value. A chartered accountant, a SEBI-registered merchant banker or a practising cost accountant signs it." },
            { title: "Certificate from a company secretary", body: "It confirms that the issue follows the Companies Act and the foreign investment rules." },
            { title: "Board resolution for the allotment", body: <>With the list of allottees. <Link href={GUIDE_PATHS.resolutionAllotment} className={textLink}>Copy the format</Link>.</> },
            { title: "Declaration", body: "Signed by the company's authorised representative, in the bank's or the portal's wording." },
            { title: "Shareholding before and after", body: "The form asks for the foreign holding on a fully diluted basis before and after the issue." },
          ]}
        />
      </GuideSection>
      <GuideSection title="Two reports, two regulators">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="surface-card rounded-3xl p-6 sm:p-7">
            <h3 className="text-[19px] font-semibold text-fg">PAS-3, to the Registrar</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-fg-secondary">
              Within 15 days of a private placement, or 30 days of any other issue.{" "}
              <Link href={GUIDE_PATHS.pas3} className={textLink}>
                Read the PAS-3 guide
              </Link>
              .
            </p>
          </div>
          <div className="surface-card rounded-3xl p-6 sm:p-7">
            <h3 className="text-[19px] font-semibold text-fg">FC-GPR, to the RBI</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-fg-secondary">
              Within 30 days of the issue, on the FIRMS portal. If it is your first foreign investment, register the company in the portal&apos;s entity master first.
            </p>
          </div>
        </div>
      </GuideSection>
      <Questions
        items={[
          { q: "Does it cover convertible notes and ESOPs?", a: "FC-GPR covers equity instruments: shares, compulsorily convertible preference shares and debentures, and share warrants, including shares from a rights or bonus issue. A start-up reports a convertible note in Form CN, and an ESOP grant to someone outside India in Form ESOP." },
          { q: "What if a non-resident buys existing shares?", a: "That is a transfer, reported in Form FC-TRS within 60 days of the transfer or of the money, whichever is earlier." },
          { q: "What if we are more than three years late?", a: "The late submission fee can only be used up to three years from the due date. After that, the delay has to be compounded with the RBI." },
          { q: "Is there a yearly report too?", a: "Yes. A company with foreign investment files the annual return on foreign liabilities and assets (FLA) by 15 July each year." },
        ]}
      />
      <RuleAndSource
        id="fcGpr"
        sources={[
          { rule: "Regulation 4(1), Mode of Payment and Reporting of Non-Debt Instruments Regulations, 2019", says: "Form FC-GPR not later than thirty days from the date of issue of equity instruments.", ...OFFICIAL.femaReporting },
          { rule: "Regulation 3.1 of the same regulations", says: "Shares are issued within sixty days of receiving the money, or it is refunded within fifteen days after that.", ...OFFICIAL.femaReporting },
          { rule: "Master Direction on Reporting under FEMA", says: "How to file in the Single Master Form, the remittance and KYC papers, and the late submission fee table.", ...OFFICIAL.rbiReporting },
          { rule: "Late submission fee", says: "₹7,500 plus 0.025% of the amount for each year of delay, rounded up to ₹100, for up to three years.", ...OFFICIAL.lsf },
        ]}
      />
      <RelatedGuides id="fcGpr" />
    </>
  );
}
