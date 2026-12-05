"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Field, Input } from "@/components/ui/primitives";
import { GST_REGISTERED } from "@/lib/legal/company";
import { gstOn, rupees, type QuoteLine, type SigningQuote } from "@/lib/esign/wallet/prices";

interface LedgerEntry {
  id: string;
  kind: "topup" | "charge" | "refund" | "reversal";
  amountPaise: number;
  balanceAfter: number | null;
  description: string;
  lines: QuoteLine[];
  documentId: string | null;
  createdAt: string;
}

interface BalanceData {
  balancePaise: number;
  ledger: LedgerEntry[];
  prices: { aadhaarPerSigner: number; dscPerSigner: number; stampPaper: number };
  topup: { available: boolean; presets: number[]; minPaise: number; maxPaise: number };
  canTopUp: boolean;
}

type OrderResponse = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };

let checkoutScript: Promise<void> | null = null;
function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  checkoutScript ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      checkoutScript = null;
      reject(new Error("Couldn't load Razorpay. Check your connection and try again."));
    };
    document.body.appendChild(s);
  });
  return checkoutScript;
}

const when = (d: string) => new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

/**
 * The company's prepaid signing balance: what's left, adding money through Razorpay (GST invoice to the
 * organisation), and every top-up, charge and refund. Aadhaar eSign, DSC and e-stamp are paid from it;
 * the simple e-signature is free.
 */
export function SigningBalance({
  slug,
  open,
  onOpenChange,
  onChanged,
}: {
  slug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: (balancePaise: number) => void;
}) {
  const [data, setData] = useState<BalanceData | null>(null);
  const [amount, setAmount] = useState("1000");
  const [busy, setBusy] = useState(false);
  const [showLedger, setShowLedger] = useState(false);

  const load = useCallback(
    () =>
      fetch(`/api/startups/${slug}/signing-balance`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: BalanceData | null) => {
          if (j) {
            setData(j);
            onChanged(j.balancePaise);
          }
        })
        .catch(() => undefined),
    [slug, onChanged],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const rupeesIn = Number(amount) || 0;
  const credit = rupeesIn * 100;
  const valid = data ? Number.isInteger(rupeesIn) && credit >= data.topup.minPaise && credit <= data.topup.maxPaise : false;

  const pay = async () => {
    if (!data || !valid) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/startups/${slug}/signing-balance`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "topup", rupees: rupeesIn }),
      });
      const j = (await res.json().catch(() => ({}))) as {
        error?: string;
        keyId?: string;
        orderId?: string;
        totalPaise?: number;
        description?: string;
        prefill?: { name: string; email: string };
      };
      if (!res.ok || !j.orderId) {
        setBusy(false);
        return toast.error(j.error ?? "Couldn't start the payment.");
      }
      await loadCheckout();
      const rzp = new window.Razorpay!({
        key: j.keyId,
        order_id: j.orderId,
        amount: j.totalPaise,
        currency: "INR",
        name: "Stakethread",
        description: j.description,
        prefill: j.prefill,
        theme: { color: "#1f1f1f" },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (resp: OrderResponse) => {
          const c = await fetch(`/api/startups/${slug}/signing-balance`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "confirm", orderId: resp.razorpay_order_id, paymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature }),
          });
          const cj = (await c.json().catch(() => ({}))) as { error?: string };
          if (!c.ok) toast.error(cj.error ?? "Payment received; the balance will update in a few minutes.");
          else toast.success(`${rupees(credit)} added to the signing balance.`);
          setBusy(false);
          onOpenChange(false);
          void load();
        },
      });
      rzp.on("payment.failed", (r) => {
        toast.error(r.error?.description ?? "The payment didn't go through.");
        setBusy(false);
      });
      rzp.open();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't start the payment.");
      setBusy(false);
    }
  };

  if (!data) return null;

  return (
    <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-3" aria-label="Signing balance">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[13px] text-fg-muted">Signing balance</p>
          <p className="text-xl font-semibold text-fg font-num tabular-nums">{rupees(data.balancePaise)}</p>
        </div>
        {data.canTopUp && data.topup.available && !open && (
          <Button variant="secondary" size="sm" onClick={() => onOpenChange(true)}>
            Add money
          </Button>
        )}
      </div>
      <p className="text-[13px] text-fg-secondary">
        Aadhaar eSign {rupees(data.prices.aadhaarPerSigner)} and DSC {rupees(data.prices.dscPerSigner)} per signer, e-stamp paper {rupees(data.prices.stampPaper)} plus the
        state&apos;s stamp duty at cost. Taken from this balance when you send. If you withdraw an agreement, signatures nobody used come back. The simple e-signature is
        free.
      </p>
      {data.canTopUp && !data.topup.available && <p className="text-[13px] text-fg-muted">Adding money opens once online payments are switched on.</p>}

      {open && (
        <div className="space-y-3 border-t border-line pt-3">
          <div className="flex flex-wrap gap-2">
            {data.topup.presets.map((p) => (
              <Button key={p} size="sm" variant={credit === p ? "secondary" : "ghost"} aria-pressed={credit === p} onClick={() => setAmount(String(p / 100))}>
                {rupees(p)}
              </Button>
            ))}
          </div>
          <Field label="Amount (₹)" hint={`Between ${rupees(data.topup.minPaise)} and ${rupees(data.topup.maxPaise)}.`}>
            <Input inputMode="numeric" aria-label="Amount to add in rupees" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, "").slice(0, 7))} />
          </Field>
          {valid && (
            <p className="text-[13px] text-fg-secondary">
              {GST_REGISTERED ? (
                <>
                  {rupees(credit)} + {rupees(gstOn(credit))} GST = <span className="font-semibold text-fg">{rupees(credit + gstOn(credit))}</span>. A GST invoice is issued to your
                  organisation and linked in the history below.
                </>
              ) : (
                <>
                  You pay <span className="font-semibold text-fg">{rupees(credit)}</span>. No GST is charged because we are not registered under GST yet. An invoice is
                  issued to your organisation and linked in the history below.
                </>
              )}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-4">
            <button type="button" className="text-[13px] text-fg-secondary underline underline-offset-2 cursor-pointer" onClick={() => onOpenChange(false)}>
              Cancel
            </button>
            <Button size="sm" disabled={!valid || busy} onClick={() => void pay()}>
              {busy ? "Opening Razorpay…" : `Pay ${valid ? rupees(credit + gstOn(credit)) : ""}`}
            </Button>
          </div>
        </div>
      )}

      {data.ledger.length > 0 && (
        <div className="border-t border-line pt-3">
          <button type="button" className="text-[13px] text-fg-secondary underline underline-offset-2 cursor-pointer" aria-expanded={showLedger} onClick={() => setShowLedger((v) => !v)}>
            {showLedger ? "Hide history" : "Show history"}
          </button>
          {showLedger && (
            <ul className="mt-3 divide-y divide-line">
              {data.ledger.map((l) => (
                <li key={l.id} className="py-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] text-fg break-words">{l.description}</p>
                    <p className="text-xs text-fg-muted">
                      {when(l.createdAt)}
                      {l.lines.length > 0 && <> · {l.lines.map((x) => `${x.quantity} × ${x.label.split(" (")[0]} ${rupees(x.unitPaise)}`).join(", ")}</>}
                    </p>
                    {l.documentId && (
                      <a className="text-xs text-fg-secondary underline underline-offset-2" href={`/billing/documents/${l.documentId}`}>
                        {GST_REGISTERED ? "GST invoice" : "Invoice"}
                      </a>
                    )}
                  </div>
                  <div className="text-right">
                    <p className={`text-[13px] font-num tabular-nums ${l.amountPaise < 0 ? "text-fg" : "text-fg-secondary"}`}>
                      {l.amountPaise < 0 ? "−" : "+"}
                      {rupees(Math.abs(l.amountPaise))}
                    </p>
                    {l.balanceAfter !== null && <p className="text-xs text-fg-muted font-num tabular-nums">{rupees(l.balanceAfter)} left</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

/** The price of a send, shown under the signing method before anything is charged. */
export function SendPrice({ quote, balancePaise, onTopUp }: { quote: SigningQuote; balancePaise: number | null; onTopUp?: () => void }) {
  const short = balancePaise !== null && quote.totalPaise > balancePaise;
  return (
    <div className="text-[13px] text-fg-secondary space-y-1" aria-live="polite">
      <p>
        This costs <span className="font-semibold text-fg font-num">{rupees(quote.totalPaise)}</span> from the signing balance (
        {quote.lines.map((l) => `${l.quantity} × ${rupees(l.unitPaise)} ${l.key === "signer" ? "per signer" : l.key === "stamp_paper" ? "paper" : "duty"}`).join(" + ")}
        ){balancePaise !== null && <>. {rupees(balancePaise)} left</>}.
      </p>
      {short && (
        <p>
          Add at least {rupees(quote.totalPaise - (balancePaise ?? 0))} first
          {onTopUp && (
            <>
              {" "}
              <button type="button" className="underline underline-offset-2 cursor-pointer text-fg" onClick={onTopUp}>
                Add money
              </button>
            </>
          )}
          .
        </p>
      )}
    </div>
  );
}
