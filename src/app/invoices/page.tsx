import type { Metadata } from "next";
import { requirePageOpsAccess, listAccessibleStartupIds } from "@/lib/access/server";
import { listInvoices } from "@/lib/ops/extended-store";
import { fmtMoney } from "@/lib/ops/templates";
import { listStartups } from "@/lib/queries";
import { RetiredBooks } from "@/components/capital/retired-books";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Earlier invoices",
  robots: { index: false },
};

/** The old invoicing screen, kept read-only. Invoicing now lives in the accounting app. */
export default async function InvoicesArchivePage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/invoices", "finance");
  const [invoices, visible, startups] = await Promise.all([
    listInvoices(access.companyId),
    listAccessibleStartupIds(access.ctx.user.id),
    listStartups(),
  ]);
  const slug = startups.find((s) => visible.has(s.id))?.slug;
  return (
    <RetiredBooks
      title="Earlier invoices"
      capitalHref={slug ? `/capital/${slug}` : "/capital"}
      accountingUrl={process.env.NEXT_PUBLIC_ACCOUNTING_APP_URL ?? ""}
      accountingName={process.env.NEXT_PUBLIC_ACCOUNTING_APP_NAME ?? ""}
      rows={invoices.map((i) => ({
        id: i.id,
        date: i.issueDate,
        party: i.clientName,
        detail: [i.invoiceNumber, i.description].filter(Boolean).join(" · "),
        amount: fmtMoney(i.totalAmount),
        status: i.status === "paid" ? "Paid" : i.status === "sent" ? "Sent" : "Draft",
      }))}
    />
  );
}
