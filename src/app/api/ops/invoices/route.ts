import { NextResponse } from "next/server";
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
    const body = (await req.json()) as Record<string, unknown>;
    const g = await requireOpsAccess(req, "write", typeof body.companyId === "string" ? body.companyId : null, "finance");
    if (!g.ok) return g.response;
    const clientName = typeof body.clientName === "string" ? body.clientName.trim() : "";
    const subtotal = Number(body.subtotal ?? 0);
    if (clientName.length < 2 || subtotal <= 0) {
      return NextResponse.json(
        { error: "Client name and positive subtotal are required." },
        { status: 400, headers: BILLING_NO_STORE_HEADERS },
      );
    }
    const invoice = await createInvoice({
      companyId: g.ctx.companyId,
      clientName,
      clientTaxId: typeof body.clientTaxId === "string" ? body.clientTaxId : "",
      description: typeof body.description === "string" ? body.description : "Professional Services / SaaS License",
      subtotal,
      taxRatePct: Number(body.taxRatePct ?? 0),
      commissionRatePct: Number(body.commissionRatePct ?? 0),
      commissionAgent: typeof body.commissionAgent === "string" ? body.commissionAgent : null,
      dueDate: typeof body.dueDate === "string" ? body.dueDate : new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10),
    });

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
    const body = (await req.json()) as { invoiceId?: string };
    const invoiceId = body.invoiceId?.trim() ?? "";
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
