import type { Metadata } from "next";
import { doorForProfile } from "@/lib/books/door";
import { requirePageOpsAccess, listAccessibleStartupIds } from "@/lib/access/server";
import { listFinanceTransactions } from "@/lib/ops/store";
import { fmtMoney } from "@/lib/ops/templates";
import { listStartups } from "@/lib/queries";
import { RetiredBooks } from "@/components/capital/retired-books";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Earlier cash records",
  robots: { index: false },
};

/** The old cash & profit ledger, kept read-only. New entries go in Books. */
export default async function FinanceArchivePage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const access = await requirePageOpsAccess(company, "/finance", "finance");
  const [transactions, visible, door] = await Promise.all([
    listFinanceTransactions(access.companyId),
    listAccessibleStartupIds(access.ctx.user.id),
    doorForProfile(access.ctx.user.id, access.companyId),
  ]);
  const slug = (await listStartups([...visible]))[0]?.slug;
  return (
    <RetiredBooks
      title="Earlier cash records"
      capitalHref={slug ? `/capital/${slug}` : "/capital"}
      door={door}
      rows={transactions.map((t) => ({
        id: t.id,
        date: t.txDate,
        party: t.partyName,
        detail: [t.txType === "pay_in" ? "In" : "Out", t.category, t.description].filter(Boolean).join(" · "),
        amount: fmtMoney(t.amountInr),
        status: t.commissionStatus === "pending" ? `Commission ${fmtMoney(t.commissionAmountInr)} pending` : undefined,
      }))}
    />
  );
}
