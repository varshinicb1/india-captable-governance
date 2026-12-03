import Link from "next/link";
import { BrandMark, Wordmark } from "./brand";
import { SITE } from "@/lib/site";
import { COMPANY, REGISTERED_OFFICE_ONE_LINE } from "@/lib/legal/company";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#product", label: "Cap table & ESOP" },
      { href: "/#product", label: "Statutory registers" },
      { href: "/#product", label: "Filing packs" },
      { href: "/#cross-border", label: "India + US entities" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Who it's for",
    links: [
      { href: "/#founders", label: "Founders" },
      { href: "/#firms", label: "CA & CS firms" },
      { href: "/#faq", label: "FAQ" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/contact", label: "Contact & support" },
      { href: "/terms", label: "Terms of service" },
      { href: "/privacy-policy", label: "Privacy policy" },
      { href: "/refund-policy", label: "Refunds" },
      { href: "/shipping-policy", label: "Delivery" },
      { href: "/cookie-policy", label: "Cookies" },
      { href: "/contact#grievance", label: "Grievance Officer" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <BrandMark size={30} />
            <Wordmark />
          </div>
          <p className="max-w-xs text-sm text-fg-muted">
            One ledger for who owns your company, and the paperwork that proves it.
          </p>
          <p className="text-xs text-fg-faint">Made in Hyderabad.</p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <p className="mb-3 text-xs font-medium tracking-wide text-fg-muted uppercase">{col.title}</p>
            <ul className="space-y-2.5">
              {col.links.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-sm text-fg-secondary transition-colors hover:text-fg">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-fg-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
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
          </div>
          <p className="max-w-md sm:text-right">
            Drafts and filing packs are prepared for review by a qualified CA, CS or lawyer before filing.
          </p>
        </div>
      </div>
    </footer>
  );
}
