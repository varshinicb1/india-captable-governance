import { getFirmOverview } from "@/lib/queries";
import {
  getLetterhead,
  listFinanceTransactions,
  listHrEmployees,
  listOpsDocuments,
} from "@/lib/ops/store";
import { computeIndianMonthlyPayroll } from "@/lib/ops/templates";
import { FirmDashboard, type CompanyOsOverview } from "@/components/firm-dashboard";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ firm, clients }, letterhead, employees, documents, transactions] = await Promise.all([
    getFirmOverview(),
    getLetterhead(),
    listHrEmployees(),
    listOpsDocuments(),
    listFinanceTransactions(),
  ]);

  const monthlyGrossPayroll = employees.reduce(
    (sum, e) => sum + computeIndianMonthlyPayroll(e.annualCtcInr).monthlyGross,
    0,
  );
  const totalPayIn = transactions.filter((t) => t.txType === "pay_in").reduce((s, t) => s + t.amountInr, 0);
  const totalPayOut = transactions.filter((t) => t.txType === "pay_out").reduce((s, t) => s + t.amountInr, 0);
  const pendingCommissions = transactions
    .filter((t) => t.commissionStatus === "pending")
    .reduce((s, t) => s + t.commissionAmountInr, 0);

  const companyOs: CompanyOsOverview = {
    companyName: letterhead.companyName,
    letterheadStyle: letterhead.templateStyle,
    employeeCount: employees.length,
    monthlyGrossPayroll,
    vaultDocCount: documents.length,
    signedDocCount: documents.filter((d) => d.status === "signed").length,
    netProfitInr: totalPayIn - totalPayOut,
    pendingCommissionsInr: pendingCommissions,
  };

  return <FirmDashboard firm={firm} clients={clients} companyOs={companyOs} />;
}
