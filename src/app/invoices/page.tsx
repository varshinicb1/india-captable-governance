import type { Metadata } from "next";
import { doorForProfile } from "@/lib/books/door";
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

/** The old invoicing screen, kept read-only. New invoices go in Books. */
export default async function InvoicesArchivePage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/invoices", "finance");
  const [invoices, visible, door] = await Promise.all([
    listInvoices(access.companyId),
    listAccessibleStartupIds(access.ctx.user.id),
    doorForProfile(access.ctx.user.id, access.companyId, "/sales"),
  ]);
  const slug = (await listStartups([...visible]))[0]?.slug;
  return (
    <RetiredBooks
      title="Earlier invoices"
      capitalHref={slug ? `/capital/${slug}` : "/capital"}
      door={door}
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
