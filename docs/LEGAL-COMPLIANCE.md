# Legal entity and Indian compliance

Company facts live in `src/lib/legal/company.ts`. The legal pages, site footer, app footer, tax
invoices and email footers all read from it.

## Entity details

| Field | Value | Source / status |
| --- | --- | --- |
| Legal name | M L Dynamic Solutions Private Limited | mldynamic.com footer and policies |
| CIN | U62099TS2025PTC197309 | Public MCA master-data listing. **Confirm against the certificate of incorporation.** |
| Registered office | 606, 6th Floor, Gowra Fountainhead, Patrika Nagar, Madhapur, Hi-Tech City, Hyderabad, Telangana 500081 | mldynamic.com Terms, Refund and Privacy pages |
| Phone | +91 93939 77222 | mldynamic.com |
| Emails | info@, billing@, privacy@, legal@mldynamic.com | mldynamic.com |
| GSTIN | not set | **Needed.** Set `NEXT_PUBLIC_COMPANY_GSTIN` (also used for invoices). Without it invoices say "Not registered under GST" and no GST is charged. |
| Grievance Officer name | not set | **Needed.** Set `NEXT_PUBLIC_GRIEVANCE_OFFICER`. IT Rules 2021 r.3(2) and E-Commerce Rules 2020 r.4(4) ask for the name. |

The letterhead values used earlier (CIN U62013KA2026PTC198421, GSTIN 29AABCM1234F1Z5, HSR Layout
Bengaluru, +91 80 4123 9800) were samples and are not the company's details.

## What the software side covers

- DPDP Act 2023 / DPDP Rules 2025: standalone notice, itemised purposes, consent with an unticked
  box (password sign-up) or notice beside "Continue with Google", consent recorded with policy
  version in the audit log, withdrawal by account deletion, rights (access, correction, erasure,
  grievance, nomination), sub-processors and locations, retention, breach notice (Board + users,
  72-hour report), right to complain to the Data Protection Board.
- IT Act 2000 + Intermediary Rules 2021: rule 3(1)(b) prohibited content list in the Terms,
  Grievance Officer with 24-hour acknowledgement and 15-day resolution.
- CERT-In Directions (April 2022): 6-hour incident reporting commitment; audit log kept at least
  180 days.
- Consumer Protection (E-Commerce) Rules 2020: legal name, CIN, address, contact, grievance officer
  and timelines, refund and cancellation terms on the site.
- Companies Act 2013 s.12(3)(c): name, CIN, registered office, phone, email, website in the site
  footer, contact page, emails and tax invoices.
- GST invoices: supplier name, address, GSTIN, state, CIN; buyer GSTIN; place of supply; SAC;
  CGST/SGST or IGST; reverse charge; credit notes for refunds.
- RBI e-mandate rules: AFA on first payment, pre-debit notice 24 h before each renewal, ₹15,000
  limit, cancel any time.
- Razorpay merchant pages: Terms, Privacy, Refunds, Delivery (`/shipping-policy`), Contact.
- Cookies: only strictly necessary cookies, listed on `/cookie-policy`.

## For a lawyer or CS to verify before launch

1. CIN and registered office against the incorporation certificate and MCA master data.
2. GSTIN, and the SAC code (default 997331; 998314/998315 are alternatives your CA may prefer).
3. Name of the Grievance Officer (and whether a separate DPDP contact is wanted).
4. Hosting outside India (Singapore, US providers): acceptable under DPDP s.16 today, but check
   sector rules for any regulated customers, and RBI storage rules do not apply as no payment data
   is stored.
5. CERT-In log rule asks for ICT logs to be kept **within India** for 180 days. Our audit log is in
   Singapore and Cloudflare request logs are short-lived. Decide whether to add an India-hosted log
   archive.
6. Commitments added to the Terms: 30 days' notice of price changes, pro-rata refund if a paid plan
   is materially reduced, 15 days' notice of material Terms changes, liability cap of 12 months'
   fees, Hyderabad courts.
7. Invoices say "computer-generated, needs no signature"; GST Rule 46(q) asks for a signature or
   digital signature. Your CA may want a DSC applied.
8. Seeded "ML Dynamic" letterhead in existing databases still holds the sample values; edit it in
   Letterhead studio (the seed only fixes new databases).
