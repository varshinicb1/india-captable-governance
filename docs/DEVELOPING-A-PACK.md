# Developing a jurisdiction pack

A **pack** holds everything that changes with the country (or state/province) a company is registered in. The shared engine (ledger, cap table maths, vesting, dilution, waterfall, data room, board, e-sign, approvals) never hard-codes country rules: it asks the company's pack.

- Interface: [`src/jurisdictions/types.ts`](../src/jurisdictions/types.ts) (`JurisdictionPack`)
- Worked example: [`src/jurisdictions/in/index.ts`](../src/jurisdictions/in/index.ts) (India, tier `full`)
- Fallback for every other country: [`src/jurisdictions/basic/index.ts`](../src/jurisdictions/basic/index.ts) (tier `basic`)
- Registry and lazy loading: [`src/jurisdictions/registry.ts`](../src/jurisdictions/registry.ts)
- Contract checks: [`src/jurisdictions/validate.ts`](../src/jurisdictions/validate.ts), run by `jurisdictions.test.ts`

## How a company gets its pack

Each company row stores `country` (ISO 3166-1 alpha-2, e.g. `US`) and `jurisdiction` (pack code, e.g. `us-de`). `resolvePackCode()` picks:

1. the stored `jurisdiction` if that pack is registered;
2. else the country's only registered pack (if it has exactly one);
3. else `basic-<country>`;
4. else India (every row created before countries existed).

Changing a company's country later is a re-domiciliation, not a toggle: the records are legal history.

## Pack codes

Lower-case ISO alpha-2, plus a sub-jurisdiction where company law differs inside the country:

| Country | Codes |
|---|---|
| India | `in` |
| United States | `us-de` (Delaware); other states later as `us-<state>` |
| United Kingdom | `gb` (England & Wales, Scotland and NI share the Companies Act 2006; put differences in rules, not separate packs) |
| Canada | `ca` (federal CBCA); provinces later as `ca-on`, `ca-bc`, ... |

## Steps to add a pack

1. **Create** `src/jurisdictions/<code>/index.ts` that `export default`s a `JurisdictionPack`. Copy the India pack's shape. Put big tables (deadline rules, fee tables, form field lists) in sibling files in the same folder.
2. **Register** it in `registry.ts`: add a `PACKS` entry with the summary (code, country, name, tier, version, locale, features) and `load: () => import("./<code>").then((m) => m.default)`. The test checks the summary matches the pack.
3. **Start at tier `beta`.** Only a pack signed off by a local lawyer or company secretary becomes `full`, with `reviewer` set.
4. **Run** `npx vitest run src/jurisdictions`. `packProblems()` must return nothing. Add your own `<code>/<code>.test.ts` with worked examples from the regulator's own guidance (a known deadline, a known late fee).
5. **Keep it lazy.** Import only from your folder, `../types`, `../rules`, `../countries` and pure helpers in `src/lib`. Never import a pack from UI code directly; go through `loadPack()` so it stays in its own chunk.

## Rules of the road

- **Pure functions only.** No database, network, `Date.now()` or `process.env` in a pack. Dates come in as arguments.
- **Every legal rule cites a primary source** (`Source.url`, https): the statute, regulation or regulator page. Not a blog.
- **Rules that change over time** use `Rule<T>` with `effectiveFrom` / `effectiveTo`, picked with `ruleAt()` / `valueAt()`, so an old financial year is computed with the rule in force then. `ruleProblems()` flags overlaps and missing sources.
- **Say how sure you are.** Late fees return `certainty: "rule" | "estimate" | "verify"`. When the law gives discretion, return `null` and `verify`.
- **Deadlines** must have stable `key`s (same deadline, same key), ISO `dueDate`s, and fall inside the `from`/`to` window asked for.
- **Identifiers**: `validate("")` returns `{status:"empty"}`; your `example` must validate. Mark tax/national ids `sensitive: true` so exports and agents mask them.
- **No invented numbers.** If you don't know a fee, deadline or rate from a primary source, leave it out and add a `notes` line.
- **Copy**: plain English, no legal advice voice. `copy.disclaimer` shows under every legal output.
- **Templates**: `templates.set` names a template set. Until a set exists for your country, leave it `null` and the app will not show Indian-law documents. Coordinate template wording with the template library owners; don't edit `templates/src` from a pack PR.

## What the engine reads from a pack today

| Field | Used by |
|---|---|
| `locale` (currency, locale, compact, time zone, fiscal year) | money, number and date formatting (`companyFormatter`) |
| `features` | which nav items and pages show (filings, FEMA, secretarial desk, stamp duty, payroll) |
| `entityTypes`, `identifiers`, `address` | sign-up and company settings forms |
| `filings.recurring`, `filings.lateFee` | compliance calendar and overdue costs |
| `registers`, `shareClasses` | register titles and instrument labels |
| `equityPlan`, `valuation` | equity tools, exercise tax |
| `esign`, `privacy`, `letterhead`, `payments`, `copy` | signing notes, privacy page, letterhead footer, billing route, labels |

## India must not change

`src/jurisdictions/in/india-snapshot.test.ts` freezes India's outputs (cap table, calendar, late fees, registers, filing packs, ESOP tax, share capital, payroll, every document template). If it fails after an engine change, the engine change is wrong. Update snapshots (`npx vitest run -u src/jurisdictions/in`) only for a deliberate legal change, and say so in the PR. Document templates are re-baselined automatically when their source changes (`UPDATE_INDIA_BASELINE=1` rewrites the file).

## Billing

India stays on Razorpay. `payments.provider` is `"none"` for other countries until the Paddle (or Stripe) adapter behind `src/lib/billing/service.ts` exists; until it does, companies outside India can use the trial but cannot check out, so nothing is charged in the wrong currency or without the right sales tax.
