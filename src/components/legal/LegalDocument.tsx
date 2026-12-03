import Link from "next/link";
import { Building2, Mail, ShieldCheck } from "lucide-react";

export type LegalDocKind = "terms" | "privacy-policy" | "refund-policy" | "contact";

interface LegalDocumentProps {
  kind: LegalDocKind;
  productName: string;
}

const COMPANY = "ML Dynamic Solutions Private Limited";
const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@mldynamicsolutions.in";
const LEGAL_EMAIL = process.env.NEXT_PUBLIC_LEGAL_EMAIL || "legal@mldynamicsolutions.in";
const REGISTERED_OFFICE =
  process.env.NEXT_PUBLIC_REGISTERED_ADDRESS ||
  "ML Dynamic Solutions Private Limited, Bengaluru, Karnataka, India";
const COMPANY_GSTIN = process.env.NEXT_PUBLIC_COMPANY_GSTIN || "Available on tax invoice";

export function LegalDocument({ kind, productName }: LegalDocumentProps) {
  const effectiveDate = "November 29, 2026";

  const navItems: Array<{ href: string; id: LegalDocKind; label: string }> = [
    { href: "/terms", id: "terms", label: "Terms of Service" },
    { href: "/privacy-policy", id: "privacy-policy", label: "Privacy Policy" },
    { href: "/refund-policy", id: "refund-policy", label: "Refund & Cancellation" },
    { href: "/contact", id: "contact", label: "Contact & Support" },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-3 border-b border-current/12 pb-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-current/12 px-3 py-1 text-[11px] font-medium opacity-75">
          <Building2 className="h-3.5 w-3.5" />
          <span>{COMPANY} · {productName}</span>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight">
          {kind === "terms" && "Terms of Service"}
          {kind === "privacy-policy" && "Privacy Policy"}
          {kind === "refund-policy" && "Cancellation & Refund Policy"}
          {kind === "contact" && "Contact & Grievance Support"}
        </h1>

        <p className="text-xs opacity-65">
          Effective Date: {effectiveDate} · Legal Entity: {COMPANY}
        </p>

        <nav aria-label="Legal documents" className="flex flex-wrap gap-2 pt-2">
          {navItems.map((item) => (
            <Link
              key={item.id}
              href={item.href}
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
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">1. Agreement to Terms</h2>
            <p>
              These Terms of Service govern your access to and use of <strong>{productName}</strong>,
              operated by <strong>{COMPANY}</strong>. By creating an account, accessing the workspace,
              or purchasing a subscription, you agree to be bound by these Terms.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">2. Subscriptions, Pricing &amp; Taxes</h2>
            <p>
              Paid plans are billed in advance on a monthly or annual cycle in INR through Razorpay,
              plus 18% GST, with a GST tax invoice for every payment. Subscriptions renew
              automatically unless cancelled before the end of the current billing period from the
              Plans and billing page.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">3. Account Security &amp; Acceptable Use</h2>
            <p>
              You are responsible for safeguarding your login credentials, TOTP MFA keys, and API
              tokens. You agree not to misuse the platform, attempt unauthorized access, bypass rate
              limits, or transmit unlawful content.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">4. Intellectual Property &amp; Customer Data</h2>
            <p>
              You retain 100% ownership of all workspace data you submit to {productName}. {COMPANY}{" "}
              retains all intellectual property rights in the platform software, design system, and
              documentation.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">5. Governing Law &amp; Jurisdiction</h2>
            <p>
              These Terms are governed by the laws of India. Any disputes shall be subject to the
              exclusive jurisdiction of the competent courts in Bengaluru, Karnataka, India.
            </p>
          </section>
        </div>
      )}

      {kind === "privacy-policy" && (
        <div className="space-y-6 text-sm leading-relaxed opacity-85">
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">1. Information We Collect</h2>
            <p>
              {COMPANY} collects only the information necessary to provide {productName}: account
              profile details (name, email, OAuth identifier), workspace records you create, billing
              metadata (plan tier, invoice records, optional GSTIN), and security audit telemetry.
              Payment card and UPI credentials are processed directly by PCI-DSS compliant gateways
              (Razorpay) and are never stored on our servers.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">2. Encryption &amp; Security Controls</h2>
            <p>
              Sensitive workspace fields are protected with AES-256-GCM encryption at rest, all traffic
              is enforced over TLS with 2-year HSTS preload, passwords are hashed using salted{" "}
              <code>scrypt</code>, and administrative actions are recorded in a SHA-256 hash-chained
              audit ledger.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">3. DPDP Act (India) &amp; GDPR Rights</h2>
            <p>
              You may request access to, correction of, export of, or permanent erasure of your
              personal data at any time through your Account Portal or by emailing{" "}
              <a href={`mailto:${LEGAL_EMAIL}`} className="underline">
                {LEGAL_EMAIL}
              </a>
              . We respond to all verified data requests within 7 business days.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">4. Data Retention &amp; Sub-processors</h2>
            <p>
              We do not sell personal data. Infrastructure and payment sub-processors are strictly
              limited to cloud hosting (Google Cloud Platform) and payment processing (Razorpay).
            </p>
          </section>
        </div>
      )}

      {kind === "refund-policy" && (
        <div className="space-y-6 text-sm leading-relaxed opacity-85">
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">1. Anytime Cancellation</h2>
            <p>
              You can cancel your {productName} subscription at any time with one click from{" "}
              <Link href="/billing" className="underline">
                Plans &amp; Billing
              </Link>
              . Cancellation takes effect at the end of your current paid billing period, and you keep
              full paid access until that date. Every new workspace gets a 3-day free trial with no card,
              which is never charged. If no plan is chosen when the trial ends, the workspace becomes
              read-only: nothing is deleted, and you can still view and export all of it.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">2. Refunds</h2>
            <p>
              Your first paid subscription is eligible for a full refund within{" "}
              <strong>14 calendar days</strong> of the first charge if the platform does not meet your
              expectations. Duplicate or erroneous charges are refunded in full once verified.
            </p>
            <p>
              When you upgrade, the new plan starts at once and we automatically refund the unused part
              of your current plan, with a GST credit note. Downgrades take effect at the end of the
              period you have already paid for, so there is nothing to refund.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-base font-semibold opacity-100">3. Refund Processing Timeline</h2>
            <p>
              To request a refund, email{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">
                {SUPPORT_EMAIL}
              </a>{" "}
              with your invoice number (for example <code>SL/2627/000123</code>). Approved refunds are initiated
              within 2 business days and credited back to the original payment method (UPI, card, or
              bank account) within <strong>5–7 business days</strong> depending on your bank or
              payment network.
            </p>
          </section>
        </div>
      )}

      {kind === "contact" && (
        <div className="space-y-6 text-sm leading-relaxed opacity-85">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-current/12 p-5 space-y-2">
              <div className="flex items-center gap-2 font-semibold opacity-100">
                <Mail className="h-4 w-4" />
                <span>Customer Support &amp; Billing</span>
              </div>
              <p className="text-xs opacity-75">
                For subscriptions, GST invoices, refunds, or technical assistance (response within 24
                business hours):
              </p>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="block font-mono text-xs underline">
                {SUPPORT_EMAIL}
              </a>
            </div>

            <div className="rounded-2xl border border-current/12 p-5 space-y-2">
              <div className="flex items-center gap-2 font-semibold opacity-100">
                <ShieldCheck className="h-4 w-4" />
                <span>Security, Privacy &amp; Grievance Officer</span>
              </div>
              <p className="text-xs opacity-75">
                For vulnerability disclosure, DPDP/GDPR data requests, or formal grievances under
                Indian IT Rules:
              </p>
              <a href={`mailto:${LEGAL_EMAIL}`} className="block font-mono text-xs underline">
                {LEGAL_EMAIL}
              </a>
            </div>
          </div>

          <div className="rounded-2xl border border-current/12 p-5 space-y-2 text-xs">
            <p className="font-semibold text-sm opacity-100">Registered Corporate Entity</p>
            <p>
              <strong>Legal Name:</strong> {COMPANY}
            </p>
            <p>
              <strong>Registered Office:</strong> {REGISTERED_OFFICE}
            </p>
            <p>
              <strong>GSTIN:</strong> <span className="font-mono">{COMPANY_GSTIN}</span>
            </p>
            <p>
              <strong>Support Hours:</strong> Monday – Friday, 09:30 – 18:30 IST
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
