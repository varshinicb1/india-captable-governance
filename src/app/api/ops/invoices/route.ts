import { invoiceSchema } from "@/lib/ops/input";
import { saveOnce } from "@/lib/save-once";
import { NextResponse } from "next/server";
import { refuseFields, readJson } from "@/lib/access/http";
import { logger } from "@/lib/logger";
import { requireOpsAccess, requireOpsRecordAccess } from "@/lib/access/ops-guard";
import { BILLING_NO_STORE_HEADERS, enforceBillingMutationGuard } from "@/lib/billing/core";
import { createInvoice, listInvoices, markInvoicePaid } from "@/lib/ops/extended-store";
import { appendAuditEntry } from "@/lib/security/audit-chain";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const g = await requireOpsAccess(req, "read", new URL(req.url).searchParams.get("company"), "finance");
    if (!g.ok) return g.response;
    const companyId = g.ctx.companyId;
    const invoices = await listInvoices(companyId);
    return NextResponse.json({ invoices }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to load invoices", { error: err instanceof Error ? err.message : String(err) }), "Failed to load invoices") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function POST(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body as Record<string, unknown>;
    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "finance");
    if (!g.ok) return g.response;
    return await saveOnce(req, g.ctx.userId, "invoice", read.body, async () => {
      const parsed = invoiceSchema.safeParse(body);
      if (!parsed.success) return refuseFields(parsed.error);
      const invoice = await createInvoice({ companyId: g.ctx.companyId, ...parsed.data });

      await appendAuditEntry({
        actor: g.ctx.actor,
        action: "CLIENT_INVOICE_ISSUED",
        resourceType: "ops_invoice",
        resourceId: invoice.id,
        summary: `Issued invoice ${invoice.invoiceNumber} to ${invoice.clientName} (${invoice.totalAmount.toLocaleString("en-US")})`,
        metadata: { companyId: invoice.companyId, invoiceNumber: invoice.invoiceNumber, totalAmount: invoice.totalAmount },
      }).catch(() => {});

      const invoices = await listInvoices(invoice.companyId);
      return NextResponse.json({ invoice, invoices }, { status: 201, headers: BILLING_NO_STORE_HEADERS });
    });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to issue invoice", { error: err instanceof Error ? err.message : String(err) }), "Failed to issue invoice") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}

export async function PATCH(req: Request) {
  const guard = enforceBillingMutationGuard(req);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status, headers: BILLING_NO_STORE_HEADERS });
  }
  try {
    const read = await readJson(req);
    if (!read.ok) return read.response;
    const body = read.body;
    const invoiceId = typeof body.invoiceId === "string" ? body.invoiceId.trim() : "";
    if (!invoiceId) {
      return NextResponse.json({ error: "Missing invoiceId." }, { status: 400, headers: BILLING_NO_STORE_HEADERS });
    }
    const g = await requireOpsRecordAccess(req, "write", "ops_invoices", invoiceId, "finance");
    if (!g.ok) return g.response;
    const result = await markInvoicePaid(invoiceId);
    if (!result) {
      return NextResponse.json({ error: "Invoice not found or already paid." }, { status: 404, headers: BILLING_NO_STORE_HEADERS });
    }

    await appendAuditEntry({
      actor: g.ctx.actor,
      action: "CLIENT_INVOICE_PAID",
      resourceType: "ops_invoice",
      resourceId: result.invoice.id,
      summary: `Invoice ${result.invoice.invoiceNumber} marked paid — auto-posted Pay-In ${result.financeTx.id} to Finance Ledger`,
      metadata: { companyId: result.invoice.companyId, financeTxId: result.financeTx.id },
    }).catch(() => {});

    const invoices = await listInvoices(result.invoice.companyId);
    return NextResponse.json({ ...result, invoices }, { headers: BILLING_NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      { error: (logger.error("Failed to settle invoice", { error: err instanceof Error ? err.message : String(err) }), "Failed to settle invoice") },
      { status: 500, headers: BILLING_NO_STORE_HEADERS },
    );
  }
}
