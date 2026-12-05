import Link from "next/link";
import type { ReactNode } from "react";
import { Building2, Mail, Phone, ShieldCheck } from "lucide-react";
import {
  COMPANY,
  GRIEVANCE_SLA,
  LEGAL_EFFECTIVE_DATE,
  REGISTERED_OFFICE_ONE_LINE,
  SUB_PROCESSORS,
} from "@/lib/legal/company";

export type LegalDocKind = "terms" | "privacy-policy" | "refund-policy" | "contact" | "cookie-policy" | "shipping-policy";

interface LegalDocumentProps {
  kind: LegalDocKind;
  productName: string;
}

const TITLES: Record<LegalDocKind, string> = {
  terms: "Terms of Service",
  "privacy-policy": "Privacy Policy",
  "refund-policy": "Cancellation & Refund Policy",
  contact: "Contact, Grievances & Company Information",
  "cookie-policy": "Cookie Policy",
  "shipping-policy": "Delivery Policy",
};

const NAV: Array<{ href: string; id: LegalDocKind; label: string }> = [
  { href: "/terms", id: "terms", label: "Terms" },
  { href: "/privacy-policy", id: "privacy-policy", label: "Privacy" },
  { href: "/refund-policy", id: "refund-policy", label: "Refunds" },
  { href: "/shipping-policy", id: "shipping-policy", label: "Delivery" },
  { href: "/cookie-policy", id: "cookie-policy", label: "Cookies" },
  { href: "/contact", id: "contact", label: "Contact & grievances" },
];

function Section({ n, title, id, children }: { n?: number; title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="space-y-2 scroll-mt-24">
      <h2 className="text-base font-semibold text-fg">
        {n ? `${n}. ` : ""}
        {title}
      </h2>
      {children}
    </section>
  );
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function Mailto({ to }: { to: string }) {
  return (
    <a href={`mailto:${to}`} className="underline">
      {to}
    </a>
  );
}

const officerName = COMPANY.grievanceOfficer ?? "Grievance Officer";

function GrievanceBlock() {
  return (
    <div className="rounded-2xl border border-line p-5 space-y-1.5 text-sm">
      <p className="font-semibold text-fg">Grievance Officer</p>
      <p>
        {officerName}
        {COMPANY.grievanceOfficer ? ", Grievance Officer" : ""}, {COMPANY.legalName}
      </p>
      <p>{REGISTERED_OFFICE_ONE_LINE}</p>
      <p>
        Email: <Mailto to={COMPANY.email.legal} /> · Phone:{" "}
        <a href={COMPANY.phoneHref} className="underline">
          {COMPANY.phone}
        </a>
      </p>
      <p className="text-fg-muted">
        We acknowledge every complaint within {GRIEVANCE_SLA.acknowledgeHours} hours and resolve it within{" "}
        {GRIEVANCE_SLA.resolveDays} days. Hours: {COMPANY.supportHours}.
      </p>
    </div>
  );
}

function CompanyFacts() {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[11rem_1fr]">
      <dt className="text-fg-muted">Legal name</dt>
      <dd>{COMPANY.legalName}</dd>
      <dt className="text-fg-muted">Company type</dt>
      <dd>Private limited company, incorporated under {COMPANY.incorporatedUnder}</dd>
      <dt className="text-fg-muted">CIN</dt>
      <dd className="font-mono">{COMPANY.cin}</dd>
      {COMPANY.gstin && (
        <>
          <dt className="text-fg-muted">GSTIN</dt>
          <dd className="font-mono">{COMPANY.gstin}</dd>
        </>
      )}
      <dt className="text-fg-muted">Registered office</dt>
      <dd>{REGISTERED_OFFICE_ONE_LINE}</dd>
      <dt className="text-fg-muted">Phone</dt>
      <dd>
        <a href={COMPANY.phoneHref} className="underline">
          {COMPANY.phone}
        </a>
      </dd>
      <dt className="text-fg-muted">Email</dt>
      <dd>
        <Mailto to={COMPANY.email.general} />
      </dd>
      <dt className="text-fg-muted">Website</dt>
      <dd>
        <a href={COMPANY.website} className="underline" rel="noopener">
          mldynamic.com
        </a>
      </dd>
      {COMPANY.dpiitRecognised && (
        <>
          <dt className="text-fg-muted">Recognition</dt>
          <dd>DPIIT-recognised startup (Startup India)</dd>
        </>
      )}
    </dl>
  );
}

export function LegalDocument({ kind, productName }: LegalDocumentProps) {
  const P = productName;
  const C = COMPANY.legalName;

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-3 border-b border-line pb-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-[11px] font-medium text-fg-secondary">
          <Building2 className="h-3.5 w-3.5" />
          <span>
            {P} · operated by {C}
          </span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">{TITLES[kind]}</h1>
        <p className="text-xs text-fg-muted">
          Effective {LEGAL_EFFECTIVE_DATE} · CIN {COMPANY.cin}
        </p>
        <nav aria-label="Legal documents" className="flex flex-wrap gap-2 pt-2">
          {NAV.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              aria-current={item.id === kind ? "page" : undefined}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                item.id === kind ? "bg-fg/10 text-fg" : "border border-line text-fg-secondary hover:text-fg"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="space-y-7 text-sm leading-relaxed text-fg-secondary">
        {kind === "terms" && (
          <>
            <Section n={1} title="Who we are and what this covers">
              <p>
                {P} is software for keeping cap tables, ESOP pools, statutory registers, board and shareholder
                paperwork, and filing packs for companies. It is provided by <strong>{C}</strong> (CIN {COMPANY.cin}),
                a company incorporated under {COMPANY.incorporatedUnder} with its registered office at{" "}
                {REGISTERED_OFFICE_ONE_LINE} (&quot;we&quot;, &quot;us&quot;).
              </p>
              <p>
                These Terms are an electronic record under the Information Technology Act, 2000 and the rules made
                under it, and need no physical or digital signature. By creating an account, ticking the box at
                sign-up, or using {P}, you agree to them on your own behalf and, where you sign up for a company or
                firm, on its behalf. If you do not agree, do not use {P}.
              </p>
            </Section>

            <Section n={2} title="Not legal, tax or secretarial advice">
              <p>
                {P} prepares drafts, registers, calculations and filing packs from the information you enter. It does
                not file anything with the Ministry of Corporate Affairs, RBI, GST or any other authority on your
                behalf, and it is not a substitute for a Chartered Accountant, Company Secretary or lawyer. Every
                draft, resolution, form and calculation must be reviewed by a qualified professional before it is
                signed, filed or relied on. You are responsible for what you file and for meeting your own deadlines.
              </p>
            </Section>

            <Section n={3} title="Your account">
              <List
                items={[
                  "You must be at least 18 and able to enter a binding contract under Indian law.",
                  "Give accurate details and keep them up to date. Keep your password, authenticator app and recovery codes safe; you are responsible for activity under your account.",
                  "Workspace owners decide who can see each company. Only invite people who are entitled to see that company's records.",
                  `Tell us at ${COMPANY.email.security} straight away if you think your account has been compromised.`,
                ]}
              />
            </Section>

            <Section n={4} title="Acceptable use">
              <p>
                In line with Rule 3(1)(b) of the Information Technology (Intermediary Guidelines and Digital Media
                Ethics Code) Rules, 2021, you must not use {P} to host, upload, share or transmit anything that:
              </p>
              <List
                items={[
                  "belongs to someone else and you have no right to use;",
                  "is obscene, pornographic, paedophilic, invasive of another's privacy, or harmful to children;",
                  "is defamatory, or insulting or harassing on the basis of gender, race or ethnicity;",
                  "promotes money laundering, gambling or any other offence;",
                  "infringes any patent, trademark, copyright or other proprietary right;",
                  "deceives or misleads about where a message came from, or is knowingly false or misleading;",
                  "impersonates another person;",
                  "threatens the unity, integrity, defence, security or sovereignty of India, friendly relations with foreign states, or public order, or incites an offence;",
                  "contains viruses or any code designed to interrupt, destroy or limit any computer resource; or",
                  "violates any law in force in India.",
                ]}
              />
              <p>
                You must also not try to reach data you are not authorised to see, probe or test our systems
                without written permission (see our responsible disclosure contact below), overload the service,
                scrape it, or resell it without our agreement. We may remove content or suspend access that breaks
                these rules, and we keep the records the law requires when we do.
              </p>
            </Section>

            <Section n={5} title="Your data">
              <p>
                You own the information you put into {P}. You give us a limited licence to store, process and display
                it only to run the service for you, to keep it secure, and as the law requires. How we handle personal
                data is set out in the <Link href="/privacy-policy" className="underline">Privacy Policy</Link>. For
                personal data of your shareholders, employees and directors that you enter, you are the Data
                Fiduciary under the Digital Personal Data Protection Act, 2023 and we process it on your instructions.
                You confirm you have a lawful basis to give it to us.
              </p>
              <p>
                You can export your data at any time, including after your trial ends. Statutory records may have to
                be kept for the periods the Companies Act, 2013 sets out; see the Privacy Policy on retention.
              </p>
            </Section>

            <Section n={6} title="Free trial, plans and prices">
              <List
                items={[
                  "Each new workspace gets a 3-day free trial. No payment details are needed and the trial is never charged.",
                  "When the trial ends without a plan, the workspace becomes read-only. Nothing is deleted, and you can still view and export everything.",
                  "Prices are shown in Indian rupees on the Pricing page, per month, before GST. GST at the applicable rate (currently 18%) is added where we are required to charge it, and shown before you pay." +
                    (COMPANY.gstin ? "" : " We are not registered under GST at present, so no GST is charged; we will tell you before that changes."),
                  "We may change prices for future billing periods. We will tell you at least 30 days before a change affects you, and you can cancel before it applies.",
                ]}
              />
            </Section>

            <Section n={7} title="Automatic renewal (recurring payments)">
              <p>
                Paid plans are subscriptions that renew every month until you cancel. When you subscribe, you set up
                a recurring payment mandate (e-mandate) on your card, UPI or bank account through Razorpay, our
                payment gateway, in line with the Reserve Bank of India&apos;s framework for processing e-mandates on
                recurring transactions:
              </p>
              <List
                items={[
                  "You authorise the first payment with additional factor authentication (OTP or UPI PIN).",
                  "Before each renewal charge, your bank or payment provider sends you a pre-debit notice at least 24 hours in advance, with the amount and date. You can opt out of that charge, or cancel the mandate, from the notice or your bank's or UPI app.",
                  "Renewals above the limit RBI sets for charges without extra authentication (currently ₹15,000) need you to authenticate each time.",
                  "You can cancel your plan from Plans & billing at any time; the mandate is cancelled with it, and no further charges are made.",
                ]}
              />
              <p>
                Card, UPI and bank details are collected and stored by Razorpay, not by us. We receive only a
                reference to the payment and its status.
              </p>
            </Section>

            <Section n={8} title="Cancellation and refunds">
              <p>
                You can cancel at any time. Refunds are covered by our{" "}
                <Link href="/refund-policy" className="underline">Cancellation & Refund Policy</Link>, which forms part
                of these Terms.
              </p>
            </Section>

            <Section n={9} title="Availability and changes">
              <p>
                We work to keep {P} available and back up data regularly, but we do not promise it will be
                uninterrupted or error-free. We may improve, change or retire features. If we make a change that
                materially reduces what a paid plan includes, we will tell you in advance and you may cancel and
                receive a pro-rata refund of the unused period.
              </p>
            </Section>

            <Section n={10} title="Our intellectual property">
              <p>
                {C} owns the software, design, templates, names and logos of {P}. Templates and drafts that {P}{" "}
                generates for you are yours to use for your own companies and clients.
              </p>
            </Section>

            <Section n={11} title="Liability">
              <p>
                To the extent the law allows, we are not liable for indirect or consequential loss, lost profits, or
                penalties arising from a filing you made or missed. Our total liability for any claim in connection
                with {P} is limited to the fees you paid us in the 12 months before the claim. Nothing in these Terms
                limits liability that cannot be limited under Indian law, or your rights as a consumer under the
                Consumer Protection Act, 2019.
              </p>
            </Section>

            <Section n={12} title="Suspension and closure">
              <p>
                You can close your account from Account settings. We may suspend or close an account that breaks
                these Terms or the law, or that we are directed to suspend by a lawful order. Except where the law or
                an order prevents it, we will tell you why and give you a chance to export your data.
              </p>
            </Section>

            <Section n={13} title="Grievances">
              <p>
                If you have a complaint about {P}, content on it, or these Terms, contact our Grievance Officer. Details
                and timelines are on the <Link href="/contact#grievance" className="underline">Contact & grievances</Link>{" "}
                page.
              </p>
            </Section>

            <Section n={14} title="Governing law and disputes">
              <p>
                These Terms are governed by the laws of India. We will first try to resolve any dispute through our
                grievance process. Subject to that and to your rights under consumer protection law, the courts at{" "}
                {COMPANY.jurisdiction} have exclusive jurisdiction.
              </p>
            </Section>

            <Section n={15} title="Changes to these Terms">
              <p>
                We will post changes here with a new effective date and, for material changes, tell you by email or in
                the app at least 15 days before they apply. If you keep using {P} after that, the new Terms apply.
              </p>
            </Section>
          </>
        )}

        {kind === "privacy-policy" && (
          <>
            <p>
              This notice explains what personal data {C} collects through {P}, why, and the choices and rights you
              have under the Digital Personal Data Protection Act, 2023 (&quot;DPDP Act&quot;), the Digital Personal
              Data Protection Rules, 2025, and the Information Technology Act, 2000. It is written to be read on its
              own, in plain language. You can ask for it in any language listed in the Eighth Schedule to the
              Constitution by writing to <Mailto to={COMPANY.email.privacy} />.
            </p>

            <Section n={1} title="Who is responsible">
              <p>
                For your account, billing and use of the service, <strong>{C}</strong> (CIN {COMPANY.cin}),{" "}
                {REGISTERED_OFFICE_ONE_LINE}, is the Data Fiduciary.
              </p>
              <p>
                For the records you put into a workspace about other people (shareholders, directors, employees, ESOP
                holders, investors, contractors), the company or firm that owns the workspace is the Data Fiduciary
                and we act as its Data Processor. If you are one of those people, contact that company first; we will
                help it answer you.
              </p>
            </Section>

            <Section n={2} title="What we collect and why">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[32rem] text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-fg-muted">
                      <th className="py-2 pr-3 font-medium">Data</th>
                      <th className="py-2 pr-3 font-medium">Purpose</th>
                      <th className="py-2 font-medium">Basis</th>
                    </tr>
                  </thead>
                  <tbody className="align-top">
                    {[
                      ["Name, email, password hash, role, organisation name", "Create and secure your account; sign you in", "Your consent at sign-up"],
                      ["Authenticator (MFA) secret and recovery codes, encrypted", "Two-step sign-in", "Your consent when you turn it on"],
                      ["Google account ID, name and email, if you use Sign in with Google", "Sign you in", "Your consent"],
                      ["Workspace records: companies, shareholdings, registers, documents, filings", "Provide the service you asked for", "Your consent and the workspace owner's instructions"],
                      ["Billing name, address, GSTIN, state, plan and invoices", "Charge you, issue GST invoices, keep tax records", "Contract and legal obligation (GST and income-tax law)"],
                      ["IP address, device and browser details, sign-in and security events, audit log", "Keep accounts and data secure, detect misuse, investigate incidents", "Legitimate use for security and legal obligation (CERT-In Directions)"],
                      ["Notification preferences and push subscription", "Send the reminders you switch on", "Your consent; you can turn them off any time"],
                    ].map(([d, p, b]) => (
                      <tr key={d} className="border-b border-line/60">
                        <td className="py-2 pr-3">{d}</td>
                        <td className="py-2 pr-3">{p}</td>
                        <td className="py-2">{b}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                We do not sell personal data, show advertising, or use workspace records to train AI models. When you
                ask {P} to polish a draft, the draft text is sent to the AI model hosted by Cloudflare (Workers AI) to
                produce the suggestion; Cloudflare does not use it to train models. We do not knowingly collect data
                from children; {P} is for adults acting for companies.
              </p>
            </Section>

            <Section n={3} title="Consent, and taking it back">
              <p>
                We ask for your consent at sign-up with a clear, unticked box, and record when you gave it and which
                version of this notice you saw. You can withdraw consent at any time, as easily as you gave it, by
                closing your account in Account settings or writing to <Mailto to={COMPANY.email.privacy} />. Withdrawing
                does not affect processing already done, and we will stop processing your data unless the law requires
                us to keep it (see retention below). Closing your account means we can no longer provide the service.
              </p>
            </Section>

            <Section n={4} title="Your rights">
              <List
                items={[
                  "Access: a summary of the personal data we hold about you and how we use it, and who we have shared it with.",
                  "Correction, completion and updating: most details can be edited directly in Account settings.",
                  "Erasure: we delete your personal data when you close your account, except what the law requires us to keep.",
                  "Grievance redressal: a quick, free way to complain to us (below).",
                  "Nomination: you can name another person to exercise your rights if you die or become unable to.",
                ]}
              />
              <p>
                Write to <Mailto to={COMPANY.email.privacy} /> from your account email. We may need to confirm your
                identity. We respond within {GRIEVANCE_SLA.dataRequestDays} days. You must not file false or frivolous
                requests or impersonate someone else, as the DPDP Act requires.
              </p>
              <p>
                If you are not satisfied with our answer, you may complain to the Data Protection Board of India after
                using our grievance process.
              </p>
            </Section>

            <Section n={5} title="Who we share data with">
              <p>
                Only the service providers below, under contracts that limit them to providing their service to us,
                and authorities where Indian law requires it (for example a valid order or a CERT-In direction). Other
                people see your workspace data only if you or your workspace owner invite them.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[32rem] text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-fg-muted">
                      <th className="py-2 pr-3 font-medium">Provider</th>
                      <th className="py-2 pr-3 font-medium">What for</th>
                      <th className="py-2 font-medium">Where</th>
                    </tr>
                  </thead>
                  <tbody className="align-top">
                    {SUB_PROCESSORS.map((s) => (
                      <tr key={s.name} className="border-b border-line/60">
                        <td className="py-2 pr-3">{s.name}</td>
                        <td className="py-2 pr-3">{s.purpose}</td>
                        <td className="py-2">{s.location}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Push notifications, if you switch them on, are delivered through your browser maker&apos;s push service
                (for example Google, Apple or Mozilla), which sees only an encrypted message.
              </p>
            </Section>

            <Section n={6} title="Where your data is stored">
              <p>
                Our database and application servers are in <strong>Singapore</strong>, and files are stored with
                Cloudflare. Some providers above are in the United States. The DPDP Act allows transfer outside India
                except to countries the Government of India restricts; none of these locations is restricted today. We
                will update this notice and, if the law changes, move data as required.
              </p>
            </Section>

            <Section n={7} title="How long we keep data">
              <List
                items={[
                  "Account data: while your account is open. When you close your account in Account settings, your name, email, phone, sign-in methods and memberships are erased straight away, apart from the items below.",
                  "Deleted files: kept in Deleted for 30 days so you can restore them, then purged.",
                  "Statutory company records (registers, minutes, allotment and filing records) in a workspace: kept for at least 8 years, as the Companies Act, 2013 requires, unless the workspace owner moves them elsewhere. Your name stays on records where the law requires it.",
                  "Invoices and payment records: 8 years, as GST and income-tax law require.",
                  "Security and sign-in records in the audit log: at least 180 days, as the CERT-In Directions of April 2022 require. After an account is closed these entries keep only an anonymous id, not your name or email.",
                ]}
              />
            </Section>

            <Section n={8} title="How we protect it">
              <p>
                Encryption in transit (TLS with HSTS) and at rest; sensitive fields additionally encrypted with
                AES-256-GCM; passwords hashed with salted scrypt; optional two-step sign-in; least-privilege roles so
                each person sees only the companies they are invited to; malware and file-type checks on uploads; and a
                tamper-evident, hash-chained audit log of sensitive actions. Access by our staff is limited to what is
                needed to run and support the service.
              </p>
            </Section>

            <Section n={9} title="If there is a breach">
              <p>
                If a personal data breach affects you, we will tell you without delay, in plain language: what
                happened, when, the likely impact, what we are doing about it, what you can do, and who to contact. We
                will inform the Data Protection Board of India as the DPDP Rules require (including a detailed report
                within 72 hours), and report cyber security incidents to CERT-In within 6 hours of noticing them.
              </p>
            </Section>

            <Section n={10} title="Cookies">
              <p>
                We use only the cookies needed to sign you in and keep you secure, and a few settings stored in your
                browser. No advertising or third-party tracking cookies. See the{" "}
                <Link href="/cookie-policy" className="underline">Cookie Policy</Link>.
              </p>
            </Section>

            <Section n={11} title="Contact and grievances" id="grievance">
              <p>
                For privacy questions or to exercise your rights: <Mailto to={COMPANY.email.privacy} />.
                {COMPANY.dpdpContact ? ` The person who answers on our behalf is ${COMPANY.dpdpContact}.` : ""} For
                complaints, our Grievance Officer:
              </p>
              <GrievanceBlock />
            </Section>

            <Section n={12} title="Changes to this notice">
              <p>
                We will post changes here with a new effective date. If a change affects how we use your data in a
                significant way, we will tell you by email or in the app before it applies and, where needed, ask for
                your consent again.
              </p>
            </Section>
          </>
        )}

        {kind === "refund-policy" && (
          <>
            <Section n={1} title="Free trial">
              <p>
                Every new workspace gets a 3-day free trial without payment details. It is never charged. When it
                ends without a plan, the workspace becomes read-only; nothing is deleted and you can still export
                everything.
              </p>
            </Section>
            <Section n={2} title="Cancelling">
              <p>
                Cancel any time from{" "}
                <Link href="/billing" className="underline">Plans & billing</Link>. Cancelling stops automatic renewal
                and cancels the recurring payment mandate. You keep paid access until the end of the month you have
                paid for, and are not charged again. You can also cancel the mandate from your bank or UPI app; we
                then treat the plan as cancelled at the end of the paid month.
              </p>
            </Section>
            <Section n={3} title="Refunds">
              <List
                items={[
                  <>
                    <strong>First payment, 14 days:</strong> if {P} is not right for you, ask within 14 days of your
                    first paid charge for a full refund.
                  </>,
                  <>
                    <strong>Upgrades:</strong> the new plan starts at once and we automatically refund the unused part
                    of your current month, with a credit note.
                  </>,
                  <>
                    <strong>Downgrades and cancellations</strong> take effect at the end of the paid month, so there is
                    nothing to refund. Apart from the cases on this page, we do not refund part-used months.
                  </>,
                  <>
                    <strong>Duplicate or wrong charges</strong>, or a charge after you cancelled, are refunded in full
                    once checked.
                  </>,
                ]}
              />
            </Section>
            <Section n={4} title="How refunds are paid">
              <p>
                Email <Mailto to={COMPANY.email.billing} /> with your invoice number. We reply within 2 business days.
                Approved refunds are sent through Razorpay to the original payment method (card, UPI or bank account)
                and usually reach you in 5 to 7 business days, depending on your bank. Any GST charged is refunded with a credit
                note.
              </p>
            </Section>
            <Section n={5} title="Not satisfied?">
              <p>
                Contact our Grievance Officer through the{" "}
                <Link href="/contact#grievance" className="underline">Contact & grievances</Link> page. This policy does
                not affect your rights under the Consumer Protection Act, 2019.
              </p>
            </Section>
          </>
        )}

        {kind === "shipping-policy" && (
          <>
            <Section title="Nothing is shipped">
              <p>
                {P} is online software. There are no physical goods and nothing is shipped or delivered by post or
                courier, so no shipping charges apply.
              </p>
            </Section>
            <Section title="How you receive the service">
              <List
                items={[
                  "Your workspace is available as soon as you create an account, and paid features unlock within a few minutes of a successful payment.",
                  "Tax invoices are available in Plans & billing right after each payment, and sent to your billing email.",
                  "Documents you create (registers, resolutions, filing packs) are downloaded from the app as PDF or Word files.",
                ]}
              />
              <p>
                If a paid feature has not unlocked within 1 hour of payment, email <Mailto to={COMPANY.email.billing} />{" "}
                with your payment reference and we will fix it or refund you.
              </p>
            </Section>
          </>
        )}

        {kind === "cookie-policy" && (
          <>
            <Section title="What we use">
              <p>
                {P} uses only what it needs to work. We do not use advertising, analytics or third-party tracking
                cookies, so we do not need to ask before setting these.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-fg-muted">
                      <th className="py-2 pr-3 font-medium">Name</th>
                      <th className="py-2 pr-3 font-medium">Type</th>
                      <th className="py-2 pr-3 font-medium">Why</th>
                      <th className="py-2 font-medium">How long</th>
                    </tr>
                  </thead>
                  <tbody className="align-top">
                    {[
                      ["stakethread_session", "Cookie, strictly necessary", "Keeps you signed in", "Until you sign out, up to 12 hours"],
                      ["stakethread_mfa_pending", "Cookie, strictly necessary", "Holds a sign-in while you enter your 6-digit code", "A few minutes"],
                      ["stakethread_google_oauth", "Cookie, strictly necessary", "Protects Sign in with Google from forgery", "A few minutes"],
                      ["stakethread-theme and other UI settings", "Browser storage", "Remembers light or dark mode, dismissed tips and tours", "Until you clear it"],
                    ].map(([n, t, w, h]) => (
                      <tr key={n} className="border-b border-line/60">
                        <td className="py-2 pr-3 font-mono">{n}</td>
                        <td className="py-2 pr-3">{t}</td>
                        <td className="py-2 pr-3">{w}</td>
                        <td className="py-2">{h}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
            <Section title="Payments">
              <p>
                When you open Razorpay checkout to pay, Razorpay may set its own cookies to process the payment and
                prevent fraud. They are covered by Razorpay&apos;s privacy policy.
              </p>
            </Section>
            <Section title="Your choices">
              <p>
                You can block or delete cookies in your browser settings. If you block the session cookies, you will not
                be able to sign in. If we ever add optional cookies, we will ask first and you will be able to say no.
              </p>
            </Section>
          </>
        )}

        {kind === "contact" && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-line p-5 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-fg">
                  <Mail className="h-4 w-4" />
                  <span>Support and billing</span>
                </div>
                <p className="text-xs">Help with your account, plans, invoices and refunds. We reply within 1 business day.</p>
                <p className="text-xs">
                  Support: <Mailto to={COMPANY.email.support} />
                  <br />
                  Billing: <Mailto to={COMPANY.email.billing} />
                </p>
              </div>
              <div className="rounded-2xl border border-line p-5 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-fg">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Privacy and security</span>
                </div>
                <p className="text-xs">Data requests under the DPDP Act, and responsible disclosure of security issues.</p>
                <p className="text-xs">
                  Privacy: <Mailto to={COMPANY.email.privacy} />
                  <br />
                  Security: <Mailto to={COMPANY.email.security} />
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-line p-5 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-fg">
                <Phone className="h-4 w-4" />
                <span>Phone</span>
              </div>
              <p className="text-xs">
                <a href={COMPANY.phoneHref} className="underline">
                  {COMPANY.phone}
                </a>{" "}
                · {COMPANY.supportHours}
              </p>
            </div>

            <Section title="Grievances" id="grievance">
              <p>
                Under the Information Technology Act, 2000 and the rules made under it, the Consumer Protection
                (E-Commerce) Rules, 2020, and the DPDP Act, 2023, you can raise a complaint about the service, content on
                it, billing, or how we handle your personal data with our Grievance Officer. Give your name, account
                email, what happened, and any invoice or reference number. You will get a complaint number when we
                acknowledge it.
              </p>
              <GrievanceBlock />
            </Section>

            <Section title="Company information">
              <CompanyFacts />
            </Section>
          </>
        )}

        <p className="border-t border-line pt-5 text-xs text-fg-muted">
          {P} is a product of {C}. Questions about this page: <Mailto to={COMPANY.email.legal} />.
        </p>
      </div>
    </div>
  );
}
