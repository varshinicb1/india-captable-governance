# Can filings be automated? (December 2026)

Short answer: **we can automate everything up to the final submit, but not the submit itself** for MCA/ROC filings. Tax and payroll returns can be submitted by API only through licensed intermediaries, which are paid and need extra licensing or per-client consent. This page explains what is possible, what we built, and what would come next.

## What each government system allows

| Filing | Can a third-party app submit it by API? | Why |
| --- | --- | --- |
| **MCA / ROC** (PAS-3, MGT-14, SH-7, DIR-12, AOC-4, MGT-7, ADT-1, DPT-3, MSME-1, DIR-3 KYC) | **No.** | MCA21 V3 has no public filing API. Each e-form is filled on the portal (web forms since V3) and signed with the director's or professional's DSC on their own machine. MCA publishes company master data, but not a submission API. |
| **RBI FIRMS** (FC-GPR, FC-TRS) | **No.** | Filed by the company's AD bank on the FIRMS portal. |
| **GST** (GSTR-1, GSTR-3B) | **Yes, through a GSP.** | GSTN only exposes filing APIs to licensed GST Suvidha Providers (GSPs). An app can file through a GSP (e.g. ClearTax, Masters India, Sandbox) as an ASP, with the taxpayer's OTP consent each session. Paid per call or per GSTIN; no useful free tier. |
| **TDS returns** (24Q, 26Q) | **Partly, through a provider.** | Returns are prepared as FVU files and uploaded on the income tax portal or via TIN-FC. Providers such as Sandbox.co.in offer prepare-and-file APIs that act on the deductor's credentials. Paid. |
| **Income tax returns** | **Only as an ERI.** | Registering as an e-Return Intermediary with the Income Tax Department unlocks APIs. A formal registration, not a sign-up. |
| **EPFO / ESIC** (ECR) | **No public API.** | ECR files are uploaded on the employer portal. |

Data lookups are different: **free or cheap** sources exist for company master data (data.gov.in's MCA datasets, with a free API key), and paid APIs (Sandbox, Signzy, Surepass, Setu) verify GSTIN, PAN, CIN and DIN for roughly ₹1–5 per call.

## What we built in this release (free, no new accounts)

1. **Every deadline, filled in for you.** New Indian companies now get their recurring statutory calendar automatically: TDS deposits and quarterly returns, advance tax, AOC-4, MGT-7, ADT-1, DPT-3, MSME-1, DIR-3 KYC (now every 3 years), the AGM, ITR-6, and GST and PF/ESI when they apply. Event filings (PAS-3, MGT-14, FC-GPR, FC-TRS, SH-7, FLA) were already generated from the cap table.
2. **Ready-to-file packs** (already live): each MCA/RBI filing comes prefilled from the registers, with the allottee table, the attachment checklist and the gaps to fix before filing. The CA/CS copies values into the portal and signs with their DSC.
3. **Reminders that find you**: a bell with pop-ups in the app, email (switches on when the email key is set), and push alerts on phones and computers, even when the app is closed. Reminders arrive N days before (you choose 3/7/14/30), the day before, and if a filing goes overdue. A daily job at 8 AM IST sends them.
4. **Team activity alerts**: when someone marks a filing prepared or filed, everyone else on that company hears about it.
5. **Installable app**: add it to the home screen or dock on Android, iPhone, Mac and Windows.

## What we'd add next (in order of value)

1. **Paid GST filing through a GSP** (as an add-on plan): the cleanest real "file for me" flow. Needs a GSP contract and per-GSTIN fees.
2. **TDS return preparation** via Sandbox.co.in: generate the FVU from payroll and contractor payments, then file. Needs a paid account.
3. **Company lookup by CIN** to prefill new companies (data.gov.in free key, or a paid MCA data API for fresher data).
4. **SRN status tracking**: MCA does not offer a status API, so this stays a manual "paste the SRN" step.

None of this is legal advice: packs and calendars are working drafts for a CA/CS to review, and due dates can move when the government extends them.

## Turning the channels on (operators)

- **In-app alerts and the calendar** work as soon as this is deployed. Tables are created on first use; no migration.
- **Push**: run `npx tsx scripts/vapid-keys.ts`, then `npx wrangler secret put VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. Without them, the push switch says "not switched on yet".
- **Email**: set `RESEND_API_KEY` and `EMAIL_FROM` (Resend free: 3,000 emails a month). Until then, email preferences are saved but nothing is sent.
- **Daily job**: the cron trigger in `wrangler.jsonc` (02:30 UTC = 08:00 IST) calls `/api/notifications/cron` with a token derived from `SESSION_SECRET`. Nothing else to set.
