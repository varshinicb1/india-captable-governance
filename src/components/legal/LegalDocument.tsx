import Link from "next/link";
import type { ReactNode } from "react";
import { Building2, FileText, Mail, Phone, ShieldCheck } from "lucide-react";
import {
  LEGAL_EFFECTIVE_DATE,
  OPERATOR,
  REGISTERED_OFFICE_ONE_LINE,
  SUB_PROCESSORS,
} from "@/lib/legal/company";
import { TRIAL_DAYS } from "@/lib/billing/catalog";

export type LegalDocKind = "terms" | "privacy-policy" | "refund-policy" | "contact";

interface LegalDocumentProps {
  kind: LegalDocKind;
  productName: string;
}

const COMPANY = OPERATOR.legalName;
const E = OPERATOR.emails;

function Mailto({ to }: { to: string }) {
  return (
    <a href={`mailto:${to}`} className="underline">
      {to}
    </a>
  );
}

function Section({ n, title, children, id }: { n: number; title: string; children: ReactNode; id?: string }) {
  return (
    <section className="space-y-2 scroll-mt-24" id={id}>
      <h2 className="text-base font-semibold opacity-100">
        {n}. {title}
      </h2>
      {children}
    </section>
  );
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function GrievanceBlock() {
  return (
    <div className="rounded-2xl border border-current/12 p-4 space-y-1 text-xs">
      <p className="font-semibold text-sm opacity-100">{OPERATOR.grievanceOfficer}</p>
      <p>{COMPANY}</p>
      <p>{REGISTERED_OFFICE_ONE_LINE}</p>
      <p>
        Email: <Mailto to={E.privacy} /> · Phone:{" "}
        <a href={OPERATOR.phoneHref} className="underline">
          {OPERATOR.phone}
        </a>
      </p>
      <p>Working hours: {OPERATOR.supportHours}</p>
    </div>
  );
}

export function LegalDocument({ kind, productName }: LegalDocumentProps) {
  const navItems: Array<{ href: string; id: LegalDocKind; label: string }> = [
    { href: "/terms", id: "terms", label: "Terms of Service" },
    { href: "/privacy-policy", id: "privacy-policy", label: "Privacy Policy" },
    { href: "/refund-policy", id: "refund-policy", label: "Refund & Cancellation" },
    { href: "/contact", id: "contact", label: "Contact & Grievances" },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-3 border-b border-current/12 pb-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-current/12 px-3 py-1 text-[11px] font-medium opacity-75">
          <Building2 className="h-3.5 w-3.5" />
          <span>
            {COMPANY} · {productName}
          </span>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight">
          {kind === "terms" && "Terms of Service"}
          {kind === "privacy-policy" && "Privacy Policy"}
          {kind === "refund-policy" && "Cancellation & Refund Policy"}
          {kind === "contact" && "Contact & Grievance Redressal"}
        </h1>

        <p className="text-xs opacity-65">
          Effective and last updated: {LEGAL_EFFECTIVE_DATE} · Operated by {COMPANY}
          {OPERATOR.cin ? ` · CIN ${OPERATOR.cin}` : ""}
        </p>

        <nav aria-label="Legal documents" className="flex flex-wrap gap-2 pt-2">
          {navItems.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              aria-current={item.id === kind ? "page" : undefined}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                item.id === kind
                  ? "bg-current/10 font-semibold"
                  : "border border-current/12 opacity-70 hover:opacity-100"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>

      {kind === "terms" && (
        <div className="space-y-6 text-sm leading-relaxed opacity-85">
          <Section n={1} title="Who we are and agreement to these Terms">
            <p>
              <strong>{productName}</strong> (the &ldquo;Service&rdquo;) is operated by <strong>{COMPANY}</strong>,{" "}
              {OPERATOR.incorporation}, with its registered office at {REGISTERED_OFFICE_ONE_LINE}
              {OPERATOR.cin ? ` (CIN ${OPERATOR.cin})` : ""} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). These Terms are an
              electronic record under the Information Technology Act, 2000 and the rules made under it, and need no
              physical or digital signature. By creating an account, using the Service or paying for a plan, you agree
              to these Terms on your own behalf and for the company, firm or client you act for.
            </p>
          </Section>
          <Section n={2} title="Eligibility">
            <p>
              You must be at least 18 years old and able to enter into a binding contract under the Indian Contract Act,
              1872. The Service is for business use. If you add a company or a client, you confirm that you are
              authorised by that company or client to do so.
            </p>
          </Section>
          <Section n={3} title="The Service is software, not professional advice">
            <p>
              {productName} keeps cap tables, ESOP pools, statutory registers, filing calendars and draft documents.
              Drafts, reminders, calculations and filing packs are aids prepared for review. They are not legal, tax,
              accounting or secretarial advice, and we are not a firm of Chartered Accountants, Company Secretaries or
              advocates. Each filing with the Ministry of Corporate Affairs, the Reserve Bank of India, GSTN, the
              Income Tax Department or any other authority must be checked and filed by you or a qualified
              professional. Statutory due dates can be extended or changed by the authorities; always confirm the
              current date on the official portal.
            </p>
          </Section>
          <Section n={4} title="Free trial, plans, prices and GST">
            <List
              items={[
                <>
                  Every new workspace gets a {TRIAL_DAYS}-day free trial with no card. When it ends, the workspace becomes
                  read-only until you choose a plan. Nothing is charged automatically at the end of a trial.
                </>,
                <>
                  Paid plans are billed in advance, monthly or yearly, in Indian Rupees through Razorpay. Prices on the{" "}
                  <Link href="/pricing" className="underline">
                    pricing page
                  </Link>{" "}
                  show GST separately; the total you pay, including GST at 18%, is shown before you confirm payment.
                </>,
                <>
                  We issue a GST tax invoice for every payment and a credit note for every refund. Add your GSTIN on the
                  Plans and billing page to claim input tax credit.
                </>,
                <>
                  Paid plans renew automatically at the end of each period until you cancel. Renewal uses the payment
                  mandate you authorised with Razorpay, in line with Reserve Bank of India rules on recurring payments,
                  and your bank may send you a pre-debit notice.
                </>,
                <>We will give at least 30 days&apos; notice by email before a price change applies to your renewal.</>,
              ]}
            />
          </Section>
          <Section n={5} title="Your account and acceptable use">
            <p>
              Keep your password, two-factor codes and recovery codes safe, and tell us at once at <Mailto to={E.legal} />{" "}
              if you suspect misuse. You must not: break any law in force in India; upload content that is unlawful,
              defamatory, obscene, infringing or harmful to children, or that is prohibited under Rule 3(1)(b) of the
              Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021; impersonate
              anyone; probe, scan or test the Service&apos;s security without our written permission; bypass rate limits
              or access controls; upload malware; or use the Service to send spam. We may suspend access that breaks
              these rules, and will tell you why unless the law prevents us.
            </p>
          </Section>
          <Section n={6} title="Your data, and who is responsible for it">
            <p>
              You own the data you put into the Service. For personal data about shareholders, directors, employees and
              other people that you add to a workspace, your company or firm decides why and how it is processed and is
              the Data Fiduciary under the Digital Personal Data Protection Act, 2023 (&ldquo;DPDP Act&rdquo;); we process it
              only on your instructions, as your Data Processor, to provide the Service. You are responsible for having
              a lawful basis and giving any notice the DPDP Act requires to those people. For your own account details
              we are the Data Fiduciary, as described in our{" "}
              <Link href="/privacy-policy" className="underline">
                Privacy Policy
              </Link>
              .
            </p>
            <p>
              You can export your data at any time from your account settings. After you close your account or your
              plan ends, we keep your data for 30 days so you can export it, then delete it, except where the law
              requires us to keep records (for example GST invoices for at least 8 years).
            </p>
          </Section>
          <Section n={7} title="Confidentiality and security">
            <p>
              We keep your workspace data confidential and protect it with reasonable security practices under section
              43A of the Information Technology Act, 2000, including encryption in transit and at rest, access controls,
              hash-chained audit logs and two-factor sign-in. We report cyber security incidents to CERT-In and notify
              affected users and the Data Protection Board of India as the law requires.
            </p>
          </Section>
          <Section n={8} title="Intellectual property">
            <p>
              {COMPANY} owns the Service, its software, design, templates and documentation. We give you a
              non-exclusive, non-transferable right to use the Service during your subscription. Documents you
              generate from templates are yours to use for your business.
            </p>
          </Section>
          <Section n={9} title="Availability and changes">
            <p>
              We work to keep the Service available but do not promise it will be uninterrupted or error-free. We may
              improve or change features; if a change materially reduces what you paid for, you may cancel and get a
              pro-rata refund of the unused period.
            </p>
          </Section>
          <Section n={10} title="Limitation of liability and indemnity">
            <p>
              To the extent the law allows, we are not liable for indirect or consequential loss, lost profits, or
              penalties and late fees levied by any authority for a filing made or missed, and our total liability for
              any claim is limited to the fees you paid us in the 12 months before the claim. Nothing in these Terms
              limits liability that cannot be limited under Indian law, including for fraud or for rights you have
              under the Consumer Protection Act, 2019. You will indemnify us against claims arising from data you
              upload without authority or from your breach of these Terms.
            </p>
          </Section>
          <Section n={11} title="Termination">
            <p>
              You can close your account at any time from account settings. We may suspend or end your access for
              serious or repeated breach of these Terms, non-payment, or where the law requires, with notice where
              practical. Sections 6, 8, 10 and 12 survive termination.
            </p>
          </Section>
          <Section n={12} title="Governing law, disputes and grievances">
            <p>
              These Terms are governed by the laws of India. Please first raise any complaint with our Grievance Officer
              (details on the{" "}
              <Link href="/contact#grievance" className="underline">
                contact page
              </Link>
              ). Disputes we cannot resolve within 30 days will be referred to a sole arbitrator under the Arbitration
              and Conciliation Act, 1996, seated in {OPERATOR.jurisdictionCity}, in English. Subject to that, the courts
              at {OPERATOR.jurisdictionCity}, Telangana have exclusive jurisdiction. This does not take away any right
              you have to approach a consumer commission or other forum under Indian law.
            </p>
          </Section>
          <Section n={13} title="Changes to these Terms">
            <p>
              We will post changes here with a new date and email account owners about material changes at least 15
              days before they apply. Continuing to use the Service after that date means you accept the changes.
            </p>
          </Section>
        </div>
      )}

      {kind === "privacy-policy" && (
        <div className="space-y-6 text-sm leading-relaxed opacity-85">
          <Section n={1} title="Who is responsible for your data">
            <p>
              This notice is given under the Digital Personal Data Protection Act, 2023 and the Digital Personal Data
              Protection Rules, 2025, the Information Technology Act, 2000 and the Information Technology (Reasonable
              Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011.{" "}
              <strong>{COMPANY}</strong>, {REGISTERED_OFFICE_ONE_LINE}, is the Data Fiduciary for personal data about
              people who visit this site and hold accounts on {productName}. For personal data that customers add to
              their workspaces (for example shareholder, director or employee records), the customer is the Data
              Fiduciary and we act as their Data Processor; please contact that company or firm first about those
              records.
            </p>
          </Section>
          <Section n={2} title="What we collect and why">
            <List
              items={[
                <>
                  <strong>Account details</strong> (name, work email, organisation name, role, password hash, two-factor
                  settings, Google account identifier if you use Google sign-in): to create your account, sign you in
                  securely and contact you about the Service.
                </>,
                <>
                  <strong>Billing details</strong> (legal name, billing email, address, state, GSTIN, plan and payment
                  records): to charge for plans and issue GST invoices, as required by the Central Goods and Services Tax
                  Act, 2017. Card, UPI and bank details are entered with Razorpay and never reach our servers.
                </>,
                <>
                  <strong>Workspace data</strong> you choose to add, which can include names, PAN, DIN, addresses,
                  shareholdings and uploaded documents of other people: to provide the Service on your instructions.
                </>,
                <>
                  <strong>Security and usage logs</strong> (IP address, device and browser, sign-in times, actions taken):
                  to keep accounts safe, prevent fraud and abuse, investigate incidents and meet CERT-In and DPDP Rules
                  log-keeping requirements.
                </>,
                <>
                  <strong>Notification settings and push subscription</strong>, only if you turn on reminders.
                </>,
              ]}
            />
            <p>
              We rely on the consent you give when you create an account, and on the legitimate uses allowed by section
              7 of the DPDP Act (for example to meet a legal obligation such as keeping tax records). We do not sell
              personal data, do not use it for advertising, and do not use workspace data to train AI models.
            </p>
          </Section>
          <Section n={3} title="Your rights and how to withdraw consent">
            <p>You can, at any time:</p>
            <List
              items={[
                "get a summary of the personal data we hold about you and who we have shared it with;",
                "correct, complete or update it (most of it from your account settings);",
                "erase it, by deleting your account from account settings or by writing to us;",
                "export your data from account settings;",
                "withdraw consent, as easily as you gave it, by deleting your account or writing to us (this stops future processing but does not affect processing already done);",
                "nominate another person to exercise these rights if you die or become incapable; and",
                "raise a grievance with us, and if you are not satisfied with our answer, complain to the Data Protection Board of India.",
              ]}
            />
            <p>
              Write to <Mailto to={E.privacy} /> from the email on your account. We may ask you to verify your identity.
              We will act on a verified request within 30 days, and sooner where the law requires.
            </p>
          </Section>
          <Section n={4} title="Who we share data with">
            <p>We share personal data only with these service providers, under contracts that require them to protect it, and only as needed to run the Service:</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left border-b border-current/12">
                    <th className="py-1.5 pr-3 font-semibold">Provider</th>
                    <th className="py-1.5 pr-3 font-semibold">Purpose</th>
                    <th className="py-1.5 font-semibold">Location</th>
                  </tr>
                </thead>
                <tbody>
                  {SUB_PROCESSORS.map((p) => (
                    <tr key={p.name} className="border-b border-current/8 align-top">
                      <td className="py-1.5 pr-3">{p.name}</td>
                      <td className="py-1.5 pr-3">{p.purpose}</td>
                      <td className="py-1.5">{p.location}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              We also disclose data when required by law, a court order or a lawful request from a government agency
              under Indian law. Some providers process data outside India. We transfer data only to countries the
              Government of India has not restricted under section 16 of the DPDP Act.
            </p>
          </Section>
          <Section n={5} title="How long we keep data">
            <List
              items={[
                "Account and workspace data: while your account is active, then 30 days after closure so you can export it, then deleted.",
                "GST invoices, credit notes and payment records: at least 8 years from the end of the relevant year, as tax law requires.",
                "Security and access logs: at least one year, as the DPDP Rules and CERT-In directions require, then deleted.",
                "If an account is inactive for three years we will warn you by email at least 48 hours before erasing it.",
              ]}
            />
          </Section>
          <Section n={6} title="How we protect data">
            <p>
              Traffic is encrypted with TLS and HSTS; sensitive fields and uploaded files are encrypted at rest with
              AES-256-GCM; passwords are hashed with salted scrypt; access is limited by role and organisation; two-factor
              sign-in is available; and administrative actions are recorded in a tamper-evident, hash-chained audit log.
              If a personal data breach occurs we will inform affected users and the Data Protection Board of India
              without delay, and report cyber security incidents to CERT-In within 6 hours as required.
            </p>
          </Section>
          <Section n={7} title="Cookies">
            <p>
              We use only cookies that are strictly necessary to sign you in, keep your session secure and remember
              your choices (such as light or dark mode). We do not use advertising or third-party tracking cookies, so
              there is nothing to opt out of. You can clear cookies in your browser at any time; you will be signed out.
            </p>
          </Section>
          <Section n={8} title="Children">
            <p>
              The Service is for businesses and is not meant for anyone under 18. We do not knowingly create accounts for
              children. Customers who add records about minors (for example a minor shareholder) must have verifiable
              consent from the parent or lawful guardian.
            </p>
          </Section>
          <Section n={9} title="Grievance Officer and Data Protection contact" id="grievance">
            <p>
              For questions about this policy, to exercise your rights, or to raise a grievance, contact:
            </p>
            <GrievanceBlock />
            <p>
              We acknowledge grievances within 24 hours and resolve them within 15 days. If you are not satisfied, you
              may complain to the Data Protection Board of India.
            </p>
          </Section>
          <Section n={10} title="Changes to this policy">
            <p>
              We will post changes here with a new date and email account owners before material changes apply. Where a
              change needs fresh consent, we will ask for it.
            </p>
          </Section>
        </div>
      )}

      {kind === "refund-policy" && (
        <div className="space-y-6 text-sm leading-relaxed opacity-85">
          <Section n={1} title="Free trial">
            <p>
              Every new workspace gets {TRIAL_DAYS} days of full access free, with no card. When the trial ends the
              workspace becomes read-only until you choose a plan. You are never charged for a trial.
            </p>
          </Section>
          <Section n={2} title="Cancel anytime">
            <p>
              Cancel your subscription with one click from{" "}
              <Link href="/billing" className="underline">
                Plans &amp; billing
              </Link>
              . Cancellation stops the next renewal and takes effect at the end of the period you have paid for, and you
              keep full access until then. You can also revoke the payment mandate from your bank or UPI app at any
              time.
            </p>
          </Section>
          <Section n={3} title="Refunds">
            <List
              items={[
                <>
                  Your first paid subscription can be refunded in full if you ask within <strong>14 days</strong> of the
                  first charge.
                </>,
                "Duplicate, failed-but-debited or wrong charges are refunded in full once verified.",
                "When you upgrade, the new plan starts at once and we automatically refund the unused part of your current plan, with a GST credit note.",
                "Downgrades and cancellations take effect at the end of the period already paid for, so there is nothing to refund for that period.",
                "If we materially reduce a feature you paid for, or end the Service, we refund the unused part of your period.",
              ]}
            />
          </Section>
          <Section n={4} title="How to ask, and how long it takes">
            <p>
              Email <Mailto to={E.billing} /> with your invoice number (for example <code>SL/2627/000123</code>). We
              acknowledge within 48 hours. Approved refunds are started within 2 business days and reach the original
              payment method (UPI, card or bank account) within <strong>5 to 7 business days</strong>, depending on your
              bank. GST charged on the refunded amount is reversed with a credit note.
            </p>
          </Section>
          <Section n={5} title="Delivery">
            <p>
              {productName} is an online service. Access is delivered instantly to your account after payment; there is
              nothing to ship. If you paid and cannot access the plan you bought, write to <Mailto to={E.billing} /> and
              we will fix it or refund you.
            </p>
          </Section>
          <Section n={6} title="Complaints">
            <p>
              If you are not happy with how a billing request was handled, contact our Grievance Officer (details on the{" "}
              <Link href="/contact#grievance" className="underline">
                contact page
              </Link>
              ). This policy does not limit your rights under the Consumer Protection Act, 2019.
            </p>
          </Section>
        </div>
      )}

      {kind === "contact" && (
        <div className="space-y-6 text-sm leading-relaxed opacity-85">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-current/12 p-5 space-y-2">
              <div className="flex items-center gap-2 font-semibold opacity-100">
                <Mail className="h-4 w-4" />
                <span>Support</span>
              </div>
              <p className="text-xs opacity-75">Questions about using {productName}. We reply within one business day.</p>
              <a href={`mailto:${E.general}`} className="block font-mono text-xs underline">
                {E.general}
              </a>
            </div>
            <div className="rounded-2xl border border-current/12 p-5 space-y-2">
              <div className="flex items-center gap-2 font-semibold opacity-100">
                <FileText className="h-4 w-4" />
                <span>Billing and refunds</span>
              </div>
              <p className="text-xs opacity-75">Plans, GST invoices, credit notes and refunds.</p>
              <a href={`mailto:${E.billing}`} className="block font-mono text-xs underline">
                {E.billing}
              </a>
            </div>
            <div className="rounded-2xl border border-current/12 p-5 space-y-2 scroll-mt-24" id="security">
              <div className="flex items-center gap-2 font-semibold opacity-100">
                <ShieldCheck className="h-4 w-4" />
                <span>Security and legal</span>
              </div>
              <p className="text-xs opacity-75">
                Report a vulnerability (please do not test against other customers&apos; data), legal notices and law
                enforcement requests.
              </p>
              <a href={`mailto:${E.legal}`} className="block font-mono text-xs underline">
                {E.legal}
              </a>
            </div>
            <div className="rounded-2xl border border-current/12 p-5 space-y-2">
              <div className="flex items-center gap-2 font-semibold opacity-100">
                <Phone className="h-4 w-4" />
                <span>Phone</span>
              </div>
              <p className="text-xs opacity-75">{OPERATOR.supportHours}</p>
              <a href={OPERATOR.phoneHref} className="block font-mono text-xs underline">
                {OPERATOR.phone}
              </a>
            </div>
          </div>

          <section className="space-y-2 scroll-mt-24" id="grievance">
            <h2 className="text-base font-semibold opacity-100">Grievance Officer</h2>
            <p>
              Under the Information Technology Act, 2000 and rules made under it, the Digital Personal Data Protection
              Act, 2023 and the Consumer Protection (E-Commerce) Rules, 2020, you can raise a complaint about the
              Service, your personal data or a payment with:
            </p>
            <GrievanceBlock />
            <p className="text-xs opacity-75">
              Please include your account email and, for billing, the invoice number. We acknowledge every complaint
              within 24 hours with a reference number and resolve it within 15 days. If you are not satisfied, you can
              approach the Data Protection Board of India (for personal data) or the National Consumer Helpline (1915 or
              consumerhelpline.gov.in).
            </p>
          </section>

          <div className="rounded-2xl border border-current/12 p-5 space-y-2 text-xs">
            <p className="font-semibold text-sm opacity-100">Company details</p>
            <p>
              <strong>Legal name:</strong> {COMPANY}
            </p>
            <p>
              <strong>Registered office:</strong> {REGISTERED_OFFICE_ONE_LINE}
            </p>
            {OPERATOR.cin && (
              <p>
                <strong>CIN:</strong> <span className="font-mono">{OPERATOR.cin}</span>
              </p>
            )}
            {OPERATOR.gstin && (
              <p>
                <strong>GSTIN:</strong> <span className="font-mono">{OPERATOR.gstin}</span>
              </p>
            )}
            <p>
              <strong>Email:</strong> <Mailto to={E.general} /> · <strong>Phone:</strong> {OPERATOR.phone}
            </p>
            <p>
              <strong>Website:</strong>{" "}
              <a href={OPERATOR.website} className="underline" rel="noopener">
                mldynamic.com
              </a>
            </p>
            {OPERATOR.dpiitRecognised && <p>Recognised as a startup by DPIIT, Government of India, under Startup India.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
