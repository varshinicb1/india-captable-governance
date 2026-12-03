import { Suspense } from "react";
import type { Metadata } from "next";
import { requirePageOpsAccess } from "@/lib/access/server";
import { getLetterhead} from "@/lib/ops/store";
import { listInvoices } from "@/lib/ops/extended-store";
import { InvoicesStudio } from "@/components/ops/invoices-studio";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Client Invoicing & AR Studio (India GST & US) — SutraLedger OS",
  description:
    "Issue watermarked India GST Tax Invoices and US Net-15 SaaS invoices with 1-click Pay-In & commission posting to Finance.",
};

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string }>;
}) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/invoices", "finance");
  const companyId = access.companyId;
  const [activeCompany, companies, invoices] = await Promise.all([
    getLetterhead(companyId),
    Promise.resolve(access.companies),
    listInvoices(companyId),
  ]);

  return (
    <Suspense fallback={<div className="p-8 text-xs text-fg-muted">Loading Invoicing Studio…</div>}>
      <InvoicesStudio
        key={activeCompany.id}
        activeCompany={activeCompany}
        companies={companies}
        initialInvoices={invoices}
      />
    </Suspense>
  );
}
