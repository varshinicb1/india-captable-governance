/**
 * The legal entity that operates the product, in one place. Every legal page, the site
 * footer, tax invoices and email footers read from here, so a correction is one edit.
 *
 * Sources (checked 3 Dec 2026):
 *  - Name, registered office, phone and emails: the company's own site, mldynamic.com
 *    (Terms of Use, Privacy Policy, Refund Policy and Contact pages).
 *  - CIN: public MCA master-data listing for "M L DYNAMIC SOLUTIONS PRIVATE LIMITED"
 *    (U62099TS2025PTC197309, Telangana ROC). Confirm against the certificate of incorporation.
 *
 * Set by environment variable:
 *  - NEXT_PUBLIC_COMPANY_GSTIN       GST registration number. Not registered as of 5 Dec 2026 (owner: below the
 *                                    threshold, DPIIT-recognised startup). Until it is set, no GST is charged or
 *                                    shown anywhere (an unregistered seller may not collect GST, CGST Act s.32).
 *                                    Setting it switches prices, checkout and invoices to +18% GST.
 *  - NEXT_PUBLIC_GRIEVANCE_OFFICER   Name of the Grievance Officer (IT Rules 2021 r.3(2),
 *                                    Consumer Protection (E-Commerce) Rules 2020 r.4(4)); defaults to the owner's choice
 *  - NEXT_PUBLIC_DPDP_CONTACT_NAME   Person who answers DPDP questions, if different
 */

export const COMPANY = {
  legalName: "M L Dynamic Solutions Private Limited",
  shortName: "ML Dynamic",
  cin: process.env.NEXT_PUBLIC_COMPANY_CIN?.trim() || "U62099TS2025PTC197309",
  incorporatedUnder: "the Companies Act, 2013",
  registeredOffice: {
    lines: ["606, 6th Floor, Gowra Fountainhead", "Patrika Nagar, Madhapur, Hi-Tech City", "Hyderabad, Telangana 500081", "India"],
    city: "Hyderabad",
    state: "Telangana",
    stateCode: "36",
    pin: "500081",
  },
  website: "https://mldynamic.com",
  phone: "+91 93939 77222",
  phoneHref: "tel:+919393977222",
  email: {
    general: "info@mldynamic.com",
    support: process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "info@mldynamic.com",
    billing: process.env.NEXT_PUBLIC_BILLING_EMAIL?.trim() || "billing@mldynamic.com",
    privacy: process.env.NEXT_PUBLIC_PRIVACY_EMAIL?.trim() || "privacy@mldynamic.com",
    legal: process.env.NEXT_PUBLIC_LEGAL_EMAIL?.trim() || "legal@mldynamic.com",
    security: process.env.NEXT_PUBLIC_SECURITY_EMAIL?.trim() || "legal@mldynamic.com",
  },
  gstin: process.env.NEXT_PUBLIC_COMPANY_GSTIN?.trim() || null,
  // Named by the owner on 5 Dec 2026. Public by law (IT Rules 2021 r.3(2)).
  grievanceOfficer: process.env.NEXT_PUBLIC_GRIEVANCE_OFFICER?.trim() || "Varshini CB",
  dpdpContact: process.env.NEXT_PUBLIC_DPDP_CONTACT_NAME?.trim() || null,
  dpiitRecognised: true,
  supportHours: "Monday to Friday, 9:00 am to 6:00 pm IST, except public holidays",
  jurisdiction: "Hyderabad, Telangana",
} as const;

/** True once the company has a GSTIN. Decides whether 18% GST is added to prices, checkout and invoices. */
export const GST_REGISTERED = Boolean(COMPANY.gstin);

export const REGISTERED_OFFICE_ONE_LINE = COMPANY.registeredOffice.lines.join(", ");

/** Bump these when a policy changes in substance; signup records which version was accepted. */
export const POLICY_VERSIONS = {
  terms: "2026-12-03",
  privacy: "2026-12-03",
} as const;

export const LEGAL_EFFECTIVE_DATE = "3 December 2026";

/** Grievance timelines we commit to (IT Rules 2021 r.3(2): acknowledge in 24 h, resolve in 15 days). */
export const GRIEVANCE_SLA = {
  acknowledgeHours: 24,
  resolveDays: 15,
  dataRequestDays: 30,
} as const;

/**
 * Where data is processed. Keep this in step with wrangler.jsonc and docs/CLOUDFLARE.md:
 * a change of hosting region must be reflected in the Privacy Policy.
 */
export const SUB_PROCESSORS = [
  {
    name: "Cloudflare, Inc.",
    purpose: "Application hosting, content delivery, file storage (R2), DDoS protection, and the AI model used to polish drafts (Workers AI)",
    location: "Global edge network; application compute placed in Singapore",
  },
  {
    name: "Neon, Inc. (on Amazon Web Services)",
    purpose: "Primary database",
    location: "Singapore (AWS ap-southeast-1)",
  },
  {
    name: "Razorpay Software Private Limited",
    purpose: "Payments, subscriptions and refunds",
    location: "India",
  },
  {
    name: "Resend, Inc.",
    purpose: "Transactional email (sign-in links, reminders, receipts)",
    location: "United States",
  },
  {
    name: "Google LLC",
    purpose: "Sign in with Google, only if you choose it",
    location: "United States",
  },
] as const;
