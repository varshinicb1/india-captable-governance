# Live MCA data for CA/CS firms

Researched 2026-12-07. Code: `src/lib/mca/` (providers, paste parser, sync plan, service), route
`/api/firm/mca`, screen `/practice?tab=mca` (`src/components/firm/mca-panel.tsx`). The drafting screen's CIN
lookup (`/api/cacs?view=cin`) uses the same service.

## What is genuinely available

| Source | Gives | Cost | Terms | Used |
| --- | --- | --- | --- | --- |
| MCA "Company Master Data" on data.gov.in (resource `4dbe5667-7b6b-41d7-82af-211562424d9a`) | Name, status, class, category, ROC, capital, incorporation date, address, NIC | Free API key | Government Open Data Licence - India; use the API (robots.txt disallows crawling the site) | Yes, default (`DATA_GOV_IN_API_KEY`) |
| MCA V3 portal "View company / LLP master data" | Master data plus Director/Signatory Details (DIN, appointment, cessation) and Index of Charges | Free for a signed-in MCA user | Interactive use by a person; automated access is not offered, so we never script it | Yes: the CA/CS copies the page and pastes it; we parse the text they give us |
| Sandbox (sandbox.co.in) `POST /kyc/mca/company/master-data` | Same master fields as OGD | Paid | Commercial API | Optional fallback (`SANDBOX_API_KEY`, `SANDBOX_API_SECRET`) |
| Surepass, Infyner, Karza/Perfios, Signzy etc. | Directors, charges, filed documents, financials | Paid only (e.g. Infyner: prepaid packs from ₹10,000, directors 2 credits, charges 3, documents 3) | Commercial; check each vendor's source claims | Not wired. A provider can be added in `src/lib/mca/providers/` |
| Scraping MCA, Zauba-style sites, Apify "scrapers" | Varies | Varies | Breaks site terms or resells scraped data | Never |

There is no free official API for directors, charges or filing status. Filing status (which forms are filed)
needs either the paid "View public documents" on MCA or a paid vendor.

## How it behaves

- Provider chain: `MCA_PROVIDERS` (default `ogd,sandbox`); only providers with keys are used.
- Cache: table `mca_snapshots`, one row per firm + CIN + source. A firm never sees another firm's lookups.
  Fresh for 7 days (OGD is refreshed about monthly); "Fetch again" skips the cache.
- Limits: 120 outside lookups per firm and 40 per person per hour (`auth_throttle` counters, shared across
  Worker isolates). "Check all clients" does 15 at a time.
- Fallback: provider down or limit hit -> last saved copy, marked; nothing saved -> the CIN decoded locally.
  Nothing is ever made up; every screen says the source and its date.
- Audit: each outside lookup and paste (`mca.lookup`, `mca.pasted`), and each register change (per-company audit
  chain, `secretarial.*` with `source: "mca"`).
- Registers: the person ticks proposed changes (add/update directors and KMP, charges, profile: paid-up
  capital, incorporation date, last AGM). Ours are never deleted; mismatches become notes. A director or charge
  seen on MCA gets `onMcaAsOf`, which stops the desk raising DIR-12 (appointment) and CHG-1 for it, and CHG-4
  once MCA shows the charge satisfied. PANs in pasted text are dropped.
- Alerts: MCA status such as strike off / dormant, "ACTIVE non-compliant" (Rule 25A), and an MCA name that
  doesn't match the client's name.

## Setup

1. Sign up at data.gov.in, copy the API key from My Account.
2. `npx wrangler secret put DATA_GOV_IN_API_KEY`
3. Optional: `DATA_GOV_IN_MCA_RESOURCE` if MCA republishes the dataset under a new id.

Open question: data.gov.in did not answer from our build container (connection reset), so the live call is
tested with a mocked answer in `src/lib/mca/mca.test.ts`; confirm one real lookup after the key is set.
