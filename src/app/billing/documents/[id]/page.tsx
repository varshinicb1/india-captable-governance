import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getPlan } from "@/lib/billing/catalog";
import { resolveBillingContext } from "@/lib/billing/context";
import { formatInrExact, GST_STATES } from "@/lib/billing/gst";
import { billingDb, getDocument } from "@/lib/billing/service";
import { PrintButton } from "@/components/billing/print-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invoice", robots: { index: false } };

const d = (x: Date | null) => (x ? x.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "");

/** Printable invoice (GST tax invoice once registered) or credit note. Only members of the organisation that owns it can open it. */
export default async function BillingDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^bdoc_[a-f0-9]{20}$/.test(id)) notFound();
  const h = await headers();
  const ctx = await resolveBillingContext(new Request("http://internal/billing", { headers: h }), "billing:read");
  if (!ctx.ok) {
    if (ctx.response.status === 401) redirect(`/auth?next=${encodeURIComponent(`/billing/documents/${id}`)}`);
    notFound();
  }
  const doc = await getDocument(await billingDb(), ctx.actor.orgId, id);
  if (!doc) notFound();

  const isCredit = doc.kind === "credit_note";
  const title = !doc.supplier.registered ? (isCredit ? "Credit note" : "Invoice") : isCredit ? "Credit note" : "Tax invoice";
  const plan = getPlan(doc.planCode);
  const gst = doc.supplier.registered;
  // An unregistered seller charges no GST and prints no tax lines (CGST Act s.32).
  const rows: Array<[string, number]> = !gst
    ? []
    : doc.cgstPaise || doc.sgstPaise
      ? [["CGST @ 9%", doc.cgstPaise], ["SGST @ 9%", doc.sgstPaise]]
      : [["IGST @ 18%", doc.igstPaise]];

  return (
    <div className="page max-w-3xl space-y-4 print:p-0">
      <div className="flex justify-end print:hidden">
        <PrintButton />
      </div>
      <article className="surface-card rounded-2xl p-8 space-y-8 text-[13px] text-fg print:shadow-none print:border-0">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
            <p className="font-mono">{doc.number}</p>
            <p className="text-fg-muted">Date: {d(doc.issuedAt)}</p>
          </div>
          <div className="text-right space-y-0.5">
            <p className="font-semibold">{doc.supplier.name}</p>
            {doc.supplier.address && <p className="text-fg-secondary whitespace-pre-line">{doc.supplier.address}</p>}
            {doc.supplier.gstin ? <p>GSTIN: <span className="font-mono">{doc.supplier.gstin}</span></p> : <p className="text-fg-muted">Not registered under GST</p>}
            <p className="text-fg-muted">State: {GST_STATES[doc.supplier.stateCode ?? ""] ?? ""} ({doc.supplier.stateCode})</p>
            {doc.supplier.cin && <p className="text-fg-muted">CIN: <span className="font-mono">{doc.supplier.cin}</span></p>}
            {doc.supplier.email && <p className="text-fg-muted">{doc.supplier.email}</p>}
          </div>
        </header>

        <section className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-0.5">
            <p className="text-xs text-fg-muted">Billed to</p>
            <p className="font-semibold">{doc.customer.name}</p>
            {doc.customer.address && <p className="text-fg-secondary whitespace-pre-line">{doc.customer.address}</p>}
            {doc.customer.gstin && <p>GSTIN: <span className="font-mono">{doc.customer.gstin}</span></p>}
          </div>
          <div className="space-y-0.5 sm:text-right">
            <p className="text-xs text-fg-muted">Place of supply</p>
            <p>{GST_STATES[doc.placeOfSupply] ?? doc.placeOfSupply} ({doc.placeOfSupply})</p>
            {doc.periodStart && doc.periodEnd && !isCredit && (
              <p className="text-fg-muted">Service period: {d(doc.periodStart)} to {d(doc.periodEnd)}</p>
            )}
            {isCredit && doc.relatedDocumentId && <p className="text-fg-muted">Against the original invoice for this subscription</p>}
            {gst && <p className="text-fg-muted">Reverse charge: No</p>}
          </div>
        </section>

        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-line text-xs text-fg-muted">
              <th className="py-2 font-medium">Description</th>
              <th className="py-2 font-medium">SAC</th>
              <th className="py-2 font-medium text-right">{gst ? "Taxable value" : "Amount"}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line">
              <td className="py-3 pr-4">
                {doc.description}
                <span className="block text-xs text-fg-muted">{doc.subscriptionId || isCredit ? `${plan.name} plan` : "Prepaid signing balance"}</span>
              </td>
              <td className="py-3 font-mono">{doc.supplier.sac}</td>
              <td className="py-3 text-right font-num tabular-nums">{formatInrExact(doc.taxablePaise)}</td>
            </tr>
          </tbody>
          <tfoot className="text-right">
            {rows.map(([label, v]) => (
              <tr key={label}>
                <td colSpan={2} className="pt-2 text-fg-secondary">{label}</td>
                <td className="pt-2 font-num tabular-nums">{formatInrExact(v)}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={2} className="pt-3 font-semibold">{isCredit ? "Total credited" : "Total"}</td>
              <td className="pt-3 font-semibold font-num tabular-nums">{formatInrExact(doc.totalPaise)}</td>
            </tr>
          </tfoot>
        </table>

        <footer className="space-y-1 text-xs text-fg-muted border-t border-line pt-4">
          <p>
            {isCredit
              ? doc.status === "refunded"
                ? "Refunded to the original payment method through Razorpay."
                : "Refund in progress to the original payment method."
              : `Paid through Razorpay${doc.rzpPaymentId ? ` (payment ${doc.rzpPaymentId})` : ""}.`}
          </p>
          {!gst && <p>The supplier is not registered under GST, so no GST has been charged on this {isCredit ? "credit note" : "invoice"}.</p>}
          <p>This is a computer-generated document and needs no signature.</p>
        </footer>
      </article>
    </div>
  );
}
