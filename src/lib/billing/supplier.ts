import { isStateCode, validateGstin } from "./gst";
import type { PartySnapshot } from "./store";
import { OPERATOR, REGISTERED_OFFICE_ONE_LINE } from "@/lib/legal/company";

/**
 * The seller printed on every tax invoice. Configure with environment variables:
 *   BILLING_SUPPLIER_NAME, BILLING_SUPPLIER_GSTIN, BILLING_SUPPLIER_ADDRESS,
 *   BILLING_SUPPLIER_STATE_CODE (only needed when there is no GSTIN),
 *   BILLING_SAC_CODE (defaults to 997331, software licensing; confirm with your CA),
 *   BILLING_INVOICE_PREFIX (defaults to "SL").
 * Without a valid GSTIN the documents are issued as plain invoices without GST
 * registration, and the billing page says so.
 */
export interface Supplier extends PartySnapshot {
  sac: string;
  registered: boolean;
  invoicePrefix: string;
  creditNotePrefix: string;
}

export function getSupplier(): Supplier {
  const name = process.env.BILLING_SUPPLIER_NAME?.trim() || OPERATOR.legalName;
  const gstinRaw = process.env.BILLING_SUPPLIER_GSTIN?.trim() || OPERATOR.gstin || "";
  const gstin = gstinRaw ? validateGstin(gstinRaw) : null;
  const envState = process.env.BILLING_SUPPLIER_STATE_CODE?.trim() || "";
  const stateCode = gstin?.ok ? gstin.stateCode : isStateCode(envState) ? envState : OPERATOR.registeredOffice.stateCode;
  const prefix = (process.env.BILLING_INVOICE_PREFIX?.trim() || "SL").replace(/[^A-Za-z0-9]/g, "").slice(0, 4) || "SL";
  return {
    name,
    gstin: gstin?.ok ? gstin.gstin : null,
    stateCode,
    address: process.env.BILLING_SUPPLIER_ADDRESS?.trim() || REGISTERED_OFFICE_ONE_LINE,
    email: process.env.BILLING_SUPPORT_EMAIL?.trim() || OPERATOR.emails.billing,
    sac: process.env.BILLING_SAC_CODE?.trim() || "997331",
    registered: Boolean(gstin?.ok),
    invoicePrefix: prefix,
    creditNotePrefix: `${prefix.slice(0, 3)}C`,
  };
}
