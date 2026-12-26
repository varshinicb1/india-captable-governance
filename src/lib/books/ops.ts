import { resolveCompany } from "@/lib/ops/company-link";
import { getBooksLink } from "./store";

/** Whether an operations profile (company_letterheads.id) belongs to a company whose books are connected. */
export async function opsCompanyHasBooks(opsCompanyId: string): Promise<boolean> {
  const { startupId } = await resolveCompany(opsCompanyId);
  return startupId !== null && (await getBooksLink(startupId)).status === "linked";
}
