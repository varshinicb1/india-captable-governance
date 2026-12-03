import Link from "next/link";
import { BrandMark, Wordmark } from "./brand";
import { SITE } from "@/lib/site";
import { COMPANY, REGISTERED_OFFICE_ONE_LINE } from "@/lib/legal/company";

/** Two short rows instead of a wall of columns. Legal links stay visible (payment-gateway requirement). */
const PRIMARY = [
  { href: "/pricing", label: "Pricing" },
  { href: "/switch-from-pulley", label: "Switch from Pulley" },
  { href: "/contact", label: "Contact and support" },
];

const LEGAL = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy-policy", label: "Privacy" },
  { href: "/refund-policy", label: "Refunds" },
  { href: "/shipping-policy", label: "Delivery" },
  { href: "/cookie-policy", label: "Cookies" },
  { href: "/contact#grievance", label: "Grievance Officer" },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-12 sm:px-8 md:flex-row md:items-end md:justify-between">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <BrandMark size={30} />
            <Wordmark />
          </div>
          <p className="max-w-xs text-sm text-fg-muted">
            One ledger for who owns your company, and the paperwork that proves it. Made in Hyderabad.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6 gap-y-3">
            {PRIMARY.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-[14.5px] font-medium text-fg-secondary transition-colors hover:text-fg">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-fg-muted sm:flex-row sm:items-start sm:justify-between sm:gap-8 sm:px-8">
          <div className="space-y-1">
            <p>
              © {new Date().getFullYear()} {COMPANY.legalName}. {SITE.name} is a product of {COMPANY.legalName}.
            </p>
            <p>
              CIN {COMPANY.cin}
              {COMPANY.gstin ? ` · GSTIN ${COMPANY.gstin}` : ""} · Registered office: {REGISTERED_OFFICE_ONE_LINE} ·{" "}
              <a href={COMPANY.phoneHref} className="hover:text-fg">{COMPANY.phone}</a> ·{" "}
              <a href={`mailto:${COMPANY.email.general}`} className="hover:text-fg">{COMPANY.email.general}</a>
            </p>
            <p>Drafts and filing packs are prepared for review by a qualified CA, CS or lawyer before filing.</p>
          </div>
          <ul className="flex shrink-0 flex-wrap gap-x-4 sm:max-w-xs sm:justify-end">
            {LEGAL.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="inline-block py-1 text-[13px] hover:text-fg">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
