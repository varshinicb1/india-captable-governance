# Subscription billing

Organisations (a CA/CS firm, a group, or a startup's own workspace) are billed monthly through
Razorpay Subscriptions. All prices are in rupees per month, **before 18% GST**. GST is added at
checkout and shown on every tax invoice (CGST + SGST inside the seller's state, IGST outside).

> **Not GST-registered yet (5 Dec 2026).** M L Dynamic Solutions has no GSTIN (DPIIT-recognised startup,
> below the registration threshold). While `NEXT_PUBLIC_COMPANY_GSTIN` is unset, no GST is added anywhere:
> the list price is what Razorpay charges, invoices are plain "Invoice" with no tax lines and a note that the
> supplier is not GST-registered (an unregistered person may not collect GST, CGST Act s.32). Setting the
> GSTIN (a build-time variable, then redeploy) switches prices, checkout, top-ups and invoices to +18% GST;
> new Razorpay plans are created automatically because the amount is part of the plan key. Existing
> subscriptions keep their old amount, so tell customers 30 days ahead and move them to the new plan.

**Free trial:** every new workspace gets 3 days of every feature (up to 10 companies, 10 team
members), with no card. Workspaces created before launch (4 Dec 2026) count their 3 days from launch.
When the trial ends without a plan, the workspace is **read-only**: everything stays visible and
exportable, but any write answers 402 until a plan is chosen. Picking a plan during the trial
authorises the payment method and charges nothing until the trial ends.

| Family            | Plan            | Price / month (+GST)             | Includes                                                         |
| ----------------- | --------------- | -------------------------------- | ---------------------------------------------------------------- |
| One company       | Starter         | ₹399 (₹471 with GST)             | Cap table, ESOPs, registers, calendar, MCA packs, data room; 100 stakeholders, 3 team |
|                   | Growth          | ₹999 (₹1,179)                    | + waterfall, FEMA, investor reporting, audit export; 10 team     |
|                   | Scale           | ₹2,499 (₹2,949)                  | + client/investor portal, bulk actions, priority support; unlimited team |
| Several companies | Group Starter   | ₹999 (₹1,179)                    | Starter features, up to 3 companies, 5 team                      |
|                   | Group Growth    | ₹2,499 (₹2,949)                  | Growth features, up to 5 companies, 15 team                      |
|                   | Group Scale     | ₹4,999 (₹5,899)                  | Scale features, up to 10 companies, unlimited team               |
| CA / CS firms     | Practice        | ₹1,499 for 5 clients, +₹199 each  | Main features, 5 team                                           |
|                   | Practice Pro    | ₹4,999 for 25 clients, +₹149 each | Every feature except priority support, 15 team                  |
|                   | Practice Scale  | ₹9,999 for 75 clients, +₹99 each  | Every feature, unlimited team                                   |

Plans, limits and features live in `src/lib/billing/catalog.ts`. Change prices there; a matching
Razorpay plan is created automatically for each price point on its first checkout. Old plan codes
(`startup`, `firm`) are read as `starter` and `practice`.

## Setting it up

1. Create a Razorpay account and switch the dashboard to **Test Mode** (no KYC needed).
2. Settings → API Keys → generate a test key. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
3. Settings → Webhooks → add `https://<your-domain>/api/billing/webhook` with a secret of your
   choice, and set the same value as `RAZORPAY_WEBHOOK_SECRET`. Tick these events:
   `subscription.authenticated`, `subscription.activated`, `subscription.charged`,
   `subscription.pending`, `subscription.halted`, `subscription.cancelled`,
   `subscription.completed`, `subscription.updated`, `refund.processed`, `refund.failed`, and for
   signing balance top-ups `payment.captured` and `order.paid`.
4. Set the seller details printed on invoices: `BILLING_SUPPLIER_NAME`, `NEXT_PUBLIC_COMPANY_GSTIN` (set this one, not
   only `BILLING_SUPPLIER_GSTIN`, so the prices shown match what is charged),
   `BILLING_SUPPLIER_ADDRESS`. Confirm the SAC code (`BILLING_SAC_CODE`, default 997331) with your CA.
5. For live payments, complete Razorpay KYC, enable Subscriptions on the live account, and swap in
   the `rzp_live_` keys and a live webhook. Nothing else changes.

Test cards and UPI IDs: https://razorpay.com/docs/payments/payments/test-card-upi-details/

## How it works

- **Trials.** Automatic, 3 days from workspace creation (see above). There is no "start trial" step;
  `POST /api/billing/trial` answers 409 `trial_automatic`. A workspace that has paid once never gets
  the trial back after cancelling.
- **Checkout.** `POST /api/billing/checkout` creates a Razorpay subscription; the browser opens
  Razorpay Checkout; `POST /api/billing/confirm` verifies the checkout signature
  (`HMAC(payment_id|subscription_id, key_secret)`) and syncs the subscription.
- **Practice pricing.** Base price covers the included clients; each extra client adds a fixed amount.
  Each total is its own Razorpay plan (quantity 1), keyed `plan:period:amount-with-GST`.
- **Plan changes.** Razorpay can't change the plan of card or UPI subscriptions in India, so a change
  creates a new subscription:
  - Upgrades start immediately. Once the new subscription is authorised, the old one is cancelled
    and the unused part of its last payment is refunded, with a GST credit note. Settlement is
    claimed once per subscription, so a refund can never be issued twice.
  - Downgrades and renewals start when the current period ends; the old subscription is set to
    cancel at the end of the cycle.
- **Renewals and dunning.** Razorpay charges renewals and retries failed payments, emailing the
  customer. While it retries (`pending`), access continues and the billing page links to
  Razorpay's page to update the payment method. When retries run out (`halted`), the workspace
  becomes read-only until it pays. Data is never deleted.
- **Cancellation** keeps access until the end of the paid period. Trials end immediately.
- **Webhooks** are verified with the webhook secret over the raw body, deduplicated by
  `X-Razorpay-Event-Id`, processed in a transaction, and ignored if older than the last event
  applied to that subscription. A failure releases the event id so Razorpay's retry runs again.
- **GST invoices.** Every captured subscription payment gets a tax invoice with a consecutive number
  per financial year (`SL/2627/000001`), CGST + SGST when the buyer is in the seller's state and IGST
  otherwise. The buyer's GSTIN is validated including its check digit, and its state is the place
  of supply. Invoices are printable at `/billing/documents/<id>` and only visible to the
  organisation's members.
- **Plan limits.** Three layers, all answering 402 with `upgradeTo`:
  1. `requirePermission` (`src/lib/access/guard.ts`) blocks every write permission while the
     workspace is read-only (trial over, cancelled or halted).
  2. `src/lib/billing/gates.ts` blocks going over a limit: companies, stakeholders, data room links,
     team seats (org members + open invitations; company-only roles are free).
  3. `gateFeature` blocks paid features, e.g. FEMA filing packs below Growth / Practice Pro.
  Existing data always stays visible and exportable.
- **Who can change billing.** `billing:manage` (owners and billing admins) for checkout,
  cancellation and billing details; `billing:read` to view. See `src/lib/billing/context.ts`.

## Complimentary access

Design partners can be given a plan for free from the server:

```
npm run billing:comp -- <firm-id> practice_pro 40 6   # Practice Pro, 40 clients, 6 months
npm run billing:comp -- <firm-id> none          # remove
```

The seeded synthetic demo firm gets Practice Scale automatically outside production
(`BILLING_DEMO_COMP=on` turns that on in production too).

## Access codes (full access without the trial lock)

Anyone can sign up. Whoever enters a valid access code, at sign-up or later under Settings → Billing
("Have an access code?"), gets the same top plan as the comp allowlist (Practice Scale, 75 companies)
on their own workspace. Codes are never stored: only a SHA-256 hash is kept in `access_codes`, and each
redemption is recorded in `access_code_redemptions` and the audit log. Each code can have a maximum number
of uses, an expiry date and a fixed number of days of access, and can be revoked. Attempts are limited to
10 an hour per network and per person. Invitations ignore the code (the invited person joins someone else's
workspace).

```bash
# Run against production over HTTPS (port 5432 is blocked from cloud containers)
export DATABASE_URL=... DB_DRIVER=neon-http NODE_USE_ENV_PROXY=1
npx tsx scripts/access-codes.ts create --label "Launch partners" --max-uses 50 --expires 2027-03-31
npx tsx scripts/access-codes.ts list
npx tsx scripts/access-codes.ts revoke ac_... [--remove-access]
```

`create` prints the code once. It can't be shown again, so copy it somewhere safe and never commit it.

## Signing balance (Aadhaar eSign, DSC, e-stamp)

Leegality signatures are paid by each company from a prepaid **signing balance**; the simple
e-signature stays free. Code: `src/lib/esign/wallet/`, API `/api/startups/<slug>/signing-balance`.

- **Prices** (before GST, `src/lib/esign/wallet/prices.ts`): Aadhaar eSign ₹35 per signer, DSC ₹25 per
  signer, e-stamp paper ₹75 per paper plus the state's stamp duty at cost. Leegality's Basic Plan costs us
  ₹25, ₹15 and ₹45 (+ ₹500 per stamp order).
- **Top-up**: a one-time Razorpay order for the amount + 18% GST; the balance is credited with the
  amount before GST. Confirmed by the browser (`order_id|payment_id` signature) and by the webhook
  (`payment.captured` / `order.paid`); credit is keyed by payment id, so it happens once. The payment
  must match the order we created (amount, currency). Each top-up gets a GST tax invoice to the
  organisation (its billing profile, or the company's name and state if there is none yet).
- **Charging**: the price is shown before sending and taken from the balance before the document goes
  to Leegality (one charge per agreement). Too little balance answers 402 and nothing is sent. If
  Leegality refuses the document, the charge is reversed. Withdrawing an agreement returns the
  signature price for each signer who had not signed; e-stamp paper and duty are not returned.
- Every movement is a row in `signing_wallet_ledger` with the balance after it, shown under
  "Show history" in the Agreements tab with links to the GST invoices.
- `LEEGALITY_MONTHLY_SIGNER_CAP` is now an optional safety limit (unset = no limit).
