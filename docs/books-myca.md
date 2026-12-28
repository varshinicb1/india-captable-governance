# Books from MyCA

Stakethread shows a company's books, GST, TDS and PF dates from MyCA. MyCA keeps the books and works out the tax.
Stakethread signs a short pass, asks, and prints the answer. It works out no tax and stores no books data.

The calls are fixed by the "Contract for the builders" tab of the plan: https://claude.ai/artifact/J8EHUGfJy7wprHXH3SQsBr

## Switches

Two things must both be true before anyone sees anything:

1. The settings below are present. Without them the feature costs nothing and shows nothing.
2. The company is switched on: `npx tsx scripts/books-switch.ts on <company-slug>`. Every company starts off.

| Setting | What it is |
| --- | --- |
| `MYCA_API_URL` | MyCA's address. Must be https (plain http only for localhost). |
| `MYCA_LINK_PRIVATE_KEY` | RSA private key, PKCS#8 PEM. Signs the passes. A Worker secret, never in the repository. |
| `MYCA_LINK_NEXT_KEY` | Optional. The key to change to next. Its public half is published early so MyCA already knows it. |
| `MYCA_PRIVACY_NOTICE_URL`, `MYCA_PRIVACY_NOTICE_VERSION` | MyCA's own notice. Nobody can connect books until both are set. |
| `MYCA_PRIVACY_NOTICE_DOCUMENT` | The document name MyCA records with the agreement. Default `privacy`. |

To change keys: set the new key as `MYCA_LINK_NEXT_KEY`, deploy, wait a day, move it to `MYCA_LINK_PRIVATE_KEY`.

## Where things are

- `src/lib/books/pass.ts` signs the pass (RS256, 60 seconds, one use). Public keys: `/.well-known/jwks.json`.
- `src/lib/books/roles.ts` is the contract's role table. `access.ts` works out who may open which books, every time.
- `src/lib/books/client.ts` is the only code that talks to MyCA. Server only, never logs a pass or token.
  Pages wait 4 seconds, saves 8, and papers going up or down 20.
- `src/lib/books/store.ts` holds `books_links`: company, MyCA business id, status, and the day it was linked.
- `src/lib/books/today.ts` swaps our GST, TDS and PF dates for MyCA's on Today.
- `src/lib/ops/company-link.ts` ties a company profile to its cap table by id (`company_letterheads.startup_id`).

## How Today chooses dates

- MyCA's date replaces ours for the same kind of return, and only for kinds MyCA sends.
- Rows with level `filed` or `nothing_due` are not shown as due or late, in Books or on Today. Our date for the same
  return and month goes too.
- Composition companies: our GSTR-1 and GSTR-3B go once MyCA sends CMP-08. GSTR-9 goes with them.
  Companies MyCA has with an empty `gstin` and no GST rows lose our GST dates from the day they were linked, and GSTR-9
  always. Older GSTR-1 and GSTR-3B rows stay, in case the registration was given up with returns still to file.
- "Today" is the day in India, also between midnight and 5:30 AM when the server is still on yesterday.
- Our dates from before the books were linked stay, because MyCA leaves those rows out.
- ROC, FEMA, income tax and advance tax dates are always ours.
- Setup not finished, or MyCA not answering: all dates are ours, and Today says nothing about MyCA being down.

## Agreed with MyCA's side

Reported by MyCA's builders on 26 December 2026 (their `docs/integration/STAKETHREAD-LINK.md`), and matched here.

- The setup answers go together at the top level of the `PUT`: `entityType` (proprietor, partnership, llp, company, huf, trust,
  other), `gstScheme` (regular, qrmp, composition, none), `deductsTds`, `tan` (needed when `deductsTds` is true), `pf`, `esi`.
- "Finish setup" and "Save setup" repeat the same `PUT` with mode `create`. MyCA answers 200 with the same business id.
  `ALREADY_LINKED` is only for a different pairing.
- A new person's first call is a session, then the agreement with the session token, then the overview.
- `gst.period` is the earliest GSTR-3B not yet filed, so it can be late. `toSort` counts invoices held in the GST review.
- `deadlines` carries `returnType`, `returnLabel`, `period`, `dueDate`, `daysUntil` and `level`, without `before_start` rows.
  Stakethread counts the days itself, in India time, so Today's rows all agree.

Found by running both drafts together with made-up companies, and matched here:

- `state` is the two-digit GST state code ("36"). A name gets 400 `INVALID_STATE_CODE`.
- A 400 carries a code, such as `INVALID_GSTIN`. The person is told what to fix (`refusedReason` in `setup.ts`).
- A 200 can carry `setupComplete: false` and `setupError`, such as `GST_SCHEME_CONFLICT`. The form stays open and says why.
- "Not registered for GST" sends `gstin: ""`, so a company can give up its number. Leaving `gstin` out keeps the old one.
- A 400 with a code we don't know shows MyCA's own `message`.
- `businessType` is the trade and is optional.
- Return types seen: `TDS_QUARTERLY` (the quarter's TDS statement), `PMT-06`, `CMP-08`.

Disconnect is not offered on any screen. Disconnecting and adding again makes new empty books and leaves the old ones
behind, so the button waits until MyCA can reconnect the old books. The route is kept for then.

## Where the contract still leaves room

| Contract | What was built |
| --- | --- |
| "Professional, when assigned to that company" | Assigned means lead or reviewer on the client, or the company is listed by name in their member access. A professional who can open every client gets no pass until assigned. |
| `pf` and `esi` have no stated type | Sent as true or false. |
| Privacy notice address, document name and version aren't given | They are settings. Connecting stays closed until they are set. |
| Consent needs a session, and a session needs the link | Order is link, session, consent. MyCA has the company's setup answers a moment before it records the agreement. The person has already ticked the box by then. |
| `attach` needs MyCA's business id, but no call finds it | Not built. Only new books can be connected. |
| The full list of `returnType` names isn't given | They are recognised by words in `returnType` (TDS, QUARTERLY, 24Q, 26Q, Form 138, PF, ESI, CMP-08, PMT-06). An unknown name is still shown, and replaces nothing of ours. |
| The pass lists three roles, but revoke uses `none` | `none` is sent to `/v1/link/revoke` only. |
| `amr: ["mfa"]` in the example | Sent only when the person has two-step sign-in set up and used it. Otherwise the list is empty. |
| The GST picture splits IGST, CGST and SGST | The overview has one total, so one total is shown. |
| The error body isn't shown | `{ "code": "..." }` or `{ "error": { "code": "..." } }` are both read. |

## Release 2: daily work and "Needs you"

Pages under `/books/<slug>`: `sales`, `purchases`, `bank`, `reports`, `needs-you`, `entry/<change>` (the three-step form)
and `draft/<id>`. All sit behind the same switch and the same role table.

- `names.ts` lists the MyCA names each page may read or propose. Any other name is refused before a call is made.
- `answers.ts` checks every answer against the shape in `contract/release-2.json` and drops fields we don't know.
- `change.ts` and `daily.ts` do preview, confirm and drafts. MyCA's preview token never reaches the browser: the page gets
  a sealed copy tied to the company and the person.
- "Posted" is shown only when MyCA says `posted: true`. A 200 with `blocked: true` shows MyCA's reasons.
- A draft is checked again when it is opened and again just before posting. If it is no longer open, the page says it is
  finished. If MyCA's figures changed, the new ones are shown and nothing is posted.
- "Needs you" loads one client's rows when that client is opened. The counts in the client list come from `needsYou` on
  `POST /v1/link/overview`, and are hidden when MyCA doesn't send them.
- MyCA allows 30 new sessions for each person in 10 minutes, and Cloudflare may send each request to another server. So
  sessions are kept in one Durable Object for each person (`cloudflare/books-sessions.ts`), in memory only, never in its
  storage. `readyBooks` opens one before several calls go out together. A CA who opens more than 30 different clients
  within 10 minutes still meets MyCA's limit.
- Books counts 120 requests a minute for each person, not for each internet address. The count is kept by each server.
- An unmatched bank line offers MyCA's suggestions first, then "Something else" with every way `match_bank_line` takes.
- A customer or supplier with no GSTIN needs a state (`partyState`), because the place of supply decides IGST or CGST and SGST.
- Bills go up as PDF, JPG or PNG to 5 MB, checked by their first bytes in the browser and again on the server. A stored
  paper comes back as a download, typed by its first bytes and never as a web page.
- Refusals are said in Books' words: an older preview, a finished draft, a missing entry. 'Say "…"' lines meant for MyCA's
  own chat are left out.
- Anyone with a Books session can tick off a reminder. MyCA refuses only an agent.
- Bank has a part for the owner's money: what they put in, lent or took out, and the starting balance of each account.
  Owners and accountants see it, staff don't (`owner-money.ts` holds MyCA's role rules). A correction sends only what
  changed. Only an accountant marks entries as checked. The owner sets the address on invoices under Sales.
- Payroll here is labelled an estimate, and no longer posts to the old Finance page for a company with books.

Differences and gaps in the release 2 contract:

| Contract | What was built |
| --- | --- |
| Release 1 errors use `code` and `message`, release 2 uses `error` and `hint` | Both are read. |
| `collection_drafts` customer rows and `supplier_dues` bill rows have no example | Only the fields we are sure of are shown. |
| `list_invoices` has no amount still to pay | The list shows MyCA's status. The amount is on the invoice page. |
| A reminder's `createdBy` is only an id | Reminders show without a name. |
| A payment suggestion holds `billIds`, a list, and `match_bank_line` takes one `billId` | Each bill gets its own link, and one `billId` is sent. |
| `list_owner_entries` answers beside `ok`, not inside `data` | It is read there (`BESIDE_OK` in `answers.ts`). |
| Owner's money booked from a bank line can't be undone: `unmatch_bank_line` says to reverse the entry first, and `correct_owner_entry` says to open the line again | The form says to check before confirming. The correction isn't offered on such an entry. |
| `set_business_address` has no read of the address it holds | The form starts empty. An invoice that lacks the address says so. |

Going live: the Worker migration `v3` adds the session object. Cloudflare can't roll back to a version from before a
Durable Object migration, and `npm run cf:rollback` says so. What to do instead is in `docs/RUNBOOK.md`, "Going back past Books".

Payroll is not part of this. The PF ceiling here is ₹25,000 and MyCA's is still ₹15,000, so no salary figure crosses over.

## Trying it without MyCA

```
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out /tmp/link.pem
npx tsx scripts/fake-myca.ts &
MYCA_API_URL=http://127.0.0.1:4010 MYCA_LINK_PRIVATE_KEY="$(cat /tmp/link.pem)" \
MYCA_PRIVACY_NOTICE_URL=https://example.com/privacy MYCA_PRIVACY_NOTICE_VERSION=test npm run dev
```

The example answers both sides test against are in `src/lib/books/contract/`.
