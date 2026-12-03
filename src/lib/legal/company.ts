/**
 * The company that operates this product, as published on mldynamic.com (terms, privacy,
 * refund and contact pages). One place for the legal identity shown on the legal pages,
 * the site footer, structured data, security.txt and the default seller on tax invoices.
 *
 * CIN and GSTIN are not published on mldynamic.com, so they come from environment
 * variables (NEXT_PUBLIC_COMPANY_CIN, NEXT_PUBLIC_COMPANY_GSTIN). Rule 26 of the Companies
 * (Incorporation) Rules, 2014 asks a company's website to show its CIN: set it in each deploy.
 */

function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

export const OPERATOR = {
  legalName: "M L Dynamic Solutions Private Limited",
  shortName: "ML Dynamic",
  website: "https://mldynamic.com",
  incorporation: "a company incorporated under the Companies Act, 2013",
  registeredOffice: {
    line1: "606, 6th Floor, Gowra Fountainhead",
    line2: "Patrika Nagar, Madhapur, Hi-Tech City",
    city: "Hyderabad",
    state: "Telangana",
    /** GST state code for Telangana. */
    stateCode: "36",
    postalCode: "500081",
    country: "India",
    countryCode: "IN",
  },
  phone: "+91 93939 77222",
  phoneHref: "tel:+919393977222",
  emails: {
    general: env("NEXT_PUBLIC_SUPPORT_EMAIL") || "info@mldynamic.com",
    legal: env("NEXT_PUBLIC_LEGAL_EMAIL") || "legal@mldynamic.com",
    privacy: env("NEXT_PUBLIC_PRIVACY_EMAIL") || "privacy@mldynamic.com",
    billing: env("NEXT_PUBLIC_BILLING_EMAIL") || "billing@mldynamic.com",
  },
  /** Corporate Identification Number. Empty until configured. */
  cin: env("NEXT_PUBLIC_COMPANY_CIN"),
  /** GST registration number. Empty until configured. */
  gstin: env("NEXT_PUBLIC_COMPANY_GSTIN"),
  /** Name of the Grievance Officer / Data Protection Officer, if one has been named. */
  grievanceOfficer: env("NEXT_PUBLIC_GRIEVANCE_OFFICER") || "Grievance Officer and Data Protection Officer",
  dpiitRecognised: true,
  jurisdictionCity: "Hyderabad",
  supportHours: "Monday to Friday, 9:00 am to 6:00 pm IST",
} as const;

export const REGISTERED_OFFICE_ONE_LINE = [
  OPERATOR.registeredOffice.line1,
  OPERATOR.registeredOffice.line2,
  `${OPERATOR.registeredOffice.city}, ${OPERATOR.registeredOffice.state} ${OPERATOR.registeredOffice.postalCode}`,
  OPERATOR.registeredOffice.country,
].join(", ");

/** Version of the Terms and Privacy Policy. Recorded with each sign-up as proof of consent. */
export const LEGAL_VERSION = "2026-12-03";
export const LEGAL_EFFECTIVE_DATE = "3 December 2026";

/**
 * Service providers that process personal data for us. Kept in code so the privacy policy
 * and any data processing addendum list the same names.
 */
export const SUB_PROCESSORS: ReadonlyArray<{ name: string; purpose: string; location: string }> = [
  { name: "Cloudflare, Inc.", purpose: "Hosting, content delivery, file storage (R2), security and AI text polishing (Workers AI)", location: "Global edge network" },
  { name: "Neon (Databricks, Inc.)", purpose: "Managed Postgres database", location: "Singapore (AWS ap-southeast-1)" },
  { name: "Razorpay Software Private Limited", purpose: "Payments and subscriptions (card, UPI, net banking)", location: "India" },
  { name: "Resend, Inc.", purpose: "Sign-in, verification, reminder and billing emails", location: "United States" },
  { name: "Google LLC", purpose: "Optional “Continue with Google” sign-in", location: "Global" },
  { name: "Your browser's push service (Google, Apple or Mozilla)", purpose: "Deadline reminders, only if you turn on notifications", location: "Global" },
  { name: "Sarvam AI, OpenAI, Anthropic or Google (Gemini)", purpose: "Optional draft polishing, only when we switch that provider on; the text of the draft only", location: "India or United States" },
];
