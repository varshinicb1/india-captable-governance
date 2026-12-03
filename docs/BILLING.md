# Subscription billing

SutraLedger bills organisations (a CA/CS firm or a startup's own workspace) through
Razorpay Subscriptions. All prices are in rupees and exclusive of GST.

| Plan    | Who it's for          | Price                                                   | Billed  |
| ------- | --------------------- | ------------------------------------------------------- | ------- |
| Free    | Founders              | ₹0, 1 company, 25 stakeholders                           | never   |
| Startup | Funded startups       | ₹40,000                                                  | yearly  |
| Growth  | Series A and later    | ₹1,50,000, up to 3 group companies                       | yearly  |
| Firm    | CA and CS practices   | ₹500 per client company, ₹250 for each company above 50  | monthly |

Plans, limits and features live in `src/lib/billing/catalog.ts`. Change prices there;
the matching Razorpay plans are created automatically the next time someone checks out.

## Setting it up

1. Create a Razorpay account and switch the dashboard to **Test Mode** (no KYC needed).
2. Settings → API Keys → generate a test key. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
3. Settings → Webhooks → add `https://<your-domain>/api/billing/webhook` with a secret of your
   choice, and set the same value as `RAZORPAY_WEBHOOK_SECRET`. Tick these events:
   `subscription.authenticated`, `subscription.activated`, `subscription.charged`,
   `subscription.pending`, `subscription.halted`, `subscription.cancelled`,
   `subscription.completed`, `subscription.updated`, `refund.processed`, `refund.failed`.
4. Set the seller details printed on invoices: `BILLING_SUPPLIER_NAME`, `BILLING_SUPPLIER_GSTIN`,
   `BILLING_SUPPLIER_ADDRESS`. Confirm the SAC code (`BILLING_SAC_CODE`, default 997331) with your CA.
5. For live payments, complete Razorpay KYC, enable Subscriptions on the live account, and swap in
   the `rzp_live_` keys and a live webhook. Nothing else changes.

Test cards and UPI IDs: https://razorpay.com/docs/payments/payments/test-card-upi-details/

## How it works

- **Trials.** Every paid plan has a 14-day trial, once per organisation, no card needed. Subscribing
  during a trial authorises the payment method now and starts billing when the trial ends.
- **Checkout.** `POST /api/billing/checkout` creates a Razorpay subscription; the browser opens
  Razorpay Checkout; `POST /api/billing/confirm` verifies the checkout signature
  (`HMAC(payment_id|subscription_id, key_secret)`) and syncs the subscription.
- **Firm pricing.** One Razorpay plan of ₹250 + GST per unit. A client company is 2 units up to 50
  companies and 1 unit above that, so `quantity = 2n` for n ≤ 50, else `n + 50`.
- **Plan changes.** Razorpay can't change the plan of card or UPI subscriptions in India, so a change
  creates a new subscription:
  - Upgrades start immediately. Once the new subscription is authorised, the old one is cancelled
    and the unused part of its last payment is refunded, with a GST credit note. Settlement is
    claimed once per subscription, so a refund can never be issued twice.
  - Downgrades and renewals start when the current period ends; the old subscription is set to
    cancel at the end of the cycle.
- **Renewals and dunning.** Razorpay charges renewals and retries failed payments, emailing the
  customer. While it retries (`pending`), access continues and the billing page links to
  Razorpay's page to update the payment method. When retries run out (`halted`), the organisation
  falls back to Free limits. Data is never deleted.
- **Cancellation** keeps access until the end of the paid period. Trials end immediately.
- **Webhooks** are verified with the webhook secret over the raw body, deduplicated by
  `X-Razorpay-Event-Id`, processed in a transaction, and ignored if older than the last event
  applied to that subscription. A failure releases the event id so Razorpay's retry runs again.
- **GST invoices.** Every captured subscription payment gets a tax invoice with a consecutive number
  per financial year (`SL/2627/000001`), CGST + SGST when the buyer is in the seller's state and IGST
  otherwise. The buyer's GSTIN is validated including its check digit, and its state is the place
  of supply. Invoices are printable at `/billing/documents/<id>` and only visible to the
  organisation's members.
- **Plan limits.** `src/lib/billing/gates.ts` returns a 402 response when an action would exceed
  the plan (new company, stakeholder, data room link, or a paid feature). Existing data stays
  visible and editable.
- **Who can change billing.** `billing:manage` (owners and billing admins) for checkout,
  cancellation and billing details; `billing:read` to view. See `src/lib/billing/context.ts`.

## Complimentary access

Design partners can be given a plan for free from the server:

```
npm run billing:comp -- <firm-id> firm 40 6     # Firm plan, 40 companies, 6 months
npm run billing:comp -- <firm-id> none          # remove
```

The seeded synthetic demo firm gets the Firm plan automatically outside production
(`BILLING_DEMO_COMP=on` turns that on in production too).
