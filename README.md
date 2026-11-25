# SutraLedger — India Cap-Table & Secretarial Governance

> **Synthetic Demo & Illustrative Modeling Platform — Not Legal, Tax, or Secretarial Advice.**
> All seeded companies, CIN-format placeholders, stakeholders, valuations, cap tables, secretarial drafts, and data-room documents are **fictional synthetic demo data**. All secretarial outputs (board notices, board/shareholder resolutions, minutes skeletons, and MCA checklists) are **unexecuted drafts** requiring mandatory review by a qualified Company Secretary (CS), Chartered Accountant (CA), or corporate lawyer. Nothing in this application executes corporate actions or submits MCA / RBI / FEMA filings.

SutraLedger is an India-first cap-table, dilution/waterfall simulator, and secretarial-workflow platform designed for **multi-client CA/CS practices** and **startup founders**. It runs out of the box with zero configuration using embedded **PGlite** (PostgreSQL in-process) while supporting any external PostgreSQL server via `DATABASE_URL`.

---

## Key Capabilities

1. **Dual Workspace Views (`CA/CS Firm` & `Founder View`)**
   - **CA/CS Firm Multi-Client Dashboard (`/`)**: Portfolio overview across 5 fictional Indian startups (Bengaluru, Chennai, Mumbai, Pune, Hyderabad) with search, stage filters, synthetic valuations, pending human-review drafts, and active data-room links.
   - **Startup Founder View (`/founder/[slug]`)**: Executive founder dashboard showing founder/investor ownership, ESOP pool vesting health, interactive quick dilution preview (Pre-Money vs. Post-Money ESOP toggle), pending CS drafts, and instant data-room link revocation.
   - **Full Startup Governance Workspace (`/startups/[slug]`)**: Tabbed workspace covering Cap Table, Round Modeler, Exit Waterfall, Secretarial Drafts, and Data Room.

2. **India-First Securities & Cap-Table Ledger (Full Interactive CRUD)**
   - Models **Equity Shares**, **CCPS** (Compulsorily Convertible Preference Shares with conversion ratio, seniority, participating/non-participating preferences, and caps), **CCDs** (Compulsorily Convertible Debentures with simple annual interest, discount, and valuation cap), **iSAFE-style notes** (valuation cap and/or discount), **ESOP pools** (unallocated, granted, vested, and unvested), **Phantom units** (cash-settled appreciation rights), and **Revenue-Share agreements** (contractual repayment caps).
   - Tracks authorised share capital headroom and supports adding, editing, deleting, filtering, and CSV-exporting instruments.

3. **Round Modeler & Exit Waterfall Simulator**
   - **Priced Round Modeler**: Models pre/post-money valuations, **Pre-Money ESOP Shuffle vs. Post-Money ESOP Expansion** (with live side-by-side founder dilution comparison), automatic CCD/iSAFE conversion (lowest of round price, discount, or valuation cap), and authorised capital headroom alerts (referencing MCA Form SH-7).
   - **Exit Waterfall Simulator**: Interactive exit equity proceeds slider, stacked payout visualization, multi-scenario comparison matrix, debt-like revenue-share seniority, senior/pari-passu CCPS liquidation preferences, rational preference-vs-conversion election, participation caps, in-the-money option exercise (net of strike), and phantom cash settlement.

4. **Secretarial Draft Workflow (Mandatory Human Review)**
   - Generates structured drafts for **Board Meeting Notices** (s.173(3) / SS-1), **Board Resolutions**, **Shareholder Resolutions** (Special / Ordinary for EGM/AGM), **Board Meeting Minutes Skeletons**, and **MCA & FEMA Filing Checklists** referencing forms such as **PAS-3, PAS-4, PAS-5, MGT-14, SH-7, SH-4, and FC-GPR** where appropriate.
   - Tracks review status (`Draft` → `In CA/CS Review` → `Reviewed by Qualified Professional`, enforcing a reviewer name before sign-off), supports optional LLM prose polishing (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY`) with automatic fallback to deterministic local templates, and includes copy, `.txt` export, and print-ready styles.

5. **Data-Room Sharing Simulator (`/share/[token]`)**
   - Generates mock expiring links with role-based access levels (**Founder**, **CA / CS**, **Investor**, **Auditor**), instant revocation, re-enabling (+7 days), and visible diagonal watermark overlays in the recipient preview route.

---

## Quick Start (Zero-Config Local Dev)

```bash
npm install
npm run db:seed     # Optional: auto-seeds on first request if empty
npm run dev         # Starts on http://localhost:3000
```

No secrets or external database are required. By default, Drizzle ORM runs migrations against an embedded PGlite database stored in `.data/pglite` (gitignored) and seeds the demo CA/CS firm with 5 synthetic Indian startups automatically.

---

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production bundle |
| `npm run start` | Run production server |
| `npm run test` | Run Vitest unit & API integration tests |
| `npm run typecheck` | Run TypeScript strict type-checking (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across the repository |
| `npm run db:generate` | Generate Drizzle SQL migrations from `src/db/schema.ts` |
| `npm run db:seed` | Idempotently seed the demo firm & 5 synthetic startups |
| `npm run db:reset` | Wipe local `.data` PGlite directory and re-seed fresh |

---

## Architecture Overview

- **Framework**: Next.js 16 App Router, React 19, TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), Tailwind CSS v4, Radix UI (`@radix-ui/react-dialog`, `@radix-ui/react-tabs`), Zod v4.
- **Database**: Drizzle ORM (`src/db/schema.ts`) with PostgreSQL dialect; auto-switches between embedded `@electric-sql/pglite` (default) and `pg` Pool when `DATABASE_URL` is configured (`src/db/index.ts`).
- **Domain Math Module (`src/lib/domain/`)**: Pure, zero-I/O TypeScript modules (`math.ts`, `captable.ts`, `round.ts`, `waterfall.ts`) covered by deterministic Vitest unit tests (`domain.test.ts`).
- **Secretarial Templates & Optional AI Adapter (`src/lib/drafts.ts`, `src/lib/ai.ts`)**: Deterministic template renderer with optional OpenAI/Anthropic/Gemini prose polishing that enforces preservation of the mandatory human-review disclaimer.
- **REST API Routes (`src/app/api/`)**:
  - `GET /api/health`
  - `GET /api/startups`, `GET /api/startups/[slug]`
  - `POST /api/startups/[slug]/instruments`, `PATCH|DELETE /api/instruments/[id]`
  - `POST /api/startups/[slug]/drafts`, `PATCH|DELETE /api/drafts/[id]`
  - `POST /api/startups/[slug]/links`, `PATCH|DELETE /api/links/[id]`
  - `GET /api/share/[token]`

---

## Calculation Assumptions & Rounding Rules

All assumptions are surfaced directly in the Round Modeler and Exit Waterfall UIs:

1. **Rounding Rules (`src/lib/domain/math.ts`)**:
   - **INR Monetary Amounts**: Rounded half away from zero to **2 decimal places (INR paise)**. Waterfall paise rounding residuals are explicitly reported.
   - **Price Per Share**: Rounded half away from zero to **4 decimal places**.
   - **Newly Issued Shares**: Rounded **down** to whole shares (`Math.floor` with floating-point guard) — no fractional shares are issued.
2. **Fully Diluted Capitalisation (`captable.ts`)**:
   - Includes Equity shares, CCPS (as-converted via `conversionRatio`), granted ESOP options, and unallocated ESOP pool shares.
   - Excludes unconverted CCD/iSAFE notes (until converted in a round), cash-settled phantom units, and contractual revenue-share agreements.
3. **Round Modeler (`round.ts`)**:
   - **Pre-Money ESOP Shuffle (`pre_money`)**: Pool top-up and converting notes sit inside the pre-money share denominator; existing holders bear 100% of pool expansion dilution.
   - **Post-Money ESOP Expansion (`post_money`)**: Share price is struck before the pool top-up, so both existing holders and the new investor share pool dilution pro rata.
   - **Note Conversion**: Conversion price is the lowest of round price, discounted round price, and `valuationCap / existingBaseFD`. CCD accrued interest uses simple annual interest (`principal × rate × years`).
4. **Exit Waterfall (`waterfall.ts`)**:
   - Exit value represents net equity proceeds available after debt, transaction fees, escrow, and company-level taxes.
   - Revenue-share contracts are settled first as debt-like obligations up to their remaining unpaid cap.
   - CCPS preference tiers are paid by ascending seniority rank (equal rank = pari passu pro rata to preference amount). Each preferred holder rationally elects conversion when as-converted value exceeds preference (or capped participation).
   - Granted ESOP options and phantom units participate only when implied common share price exceeds strike/base price, with payouts shown net of strike (assuming full exit vesting acceleration).

---

## Environment Variables

Copy `.env.example` to `.env.local` if you want to connect PostgreSQL or enable optional LLM draft polishing. Never commit `.env` or `.env.local`.

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | No | PostgreSQL connection string. If omitted, uses local PGlite in `.data/pglite`. |
| `PGLITE_DIR` | No | Custom local directory for embedded PGlite storage. |
| `AI_PROVIDER` | No | Optional explicit provider (`openai`, `anthropic`, or `gemini`). |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | No | Optional OpenAI key & model (default `gpt-4o-mini`). |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | No | Optional Anthropic key & model (default `claude-3-5-haiku-latest`). |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | No | Optional Gemini key & model (default `gemini-1.5-flash`). |

---

## Legal Disclaimer & Demo Limitations

- **Synthetic Data Only**: All seeded entities (`Kaveri Agritech Pvt Ltd`, `Nilgiri Health Labs Pvt Ltd`, `Sutra Payments Pvt Ltd`, `Orbital Loom Robotics Pvt Ltd`, `Dhanu Climate Solutions Pvt Ltd`), CIN strings, names, and financials are fictional.
- **No Legal / Regulatory Filing Capability**: This software does not connect to the MCA21 portal, RBI FIRMS, or Income Tax portals, does not verify statutory timelines, and does not constitute legal, secretarial, valuation, or tax advice. Qualified CA/CS/legal human review is mandatory.
- **Data-Room Simulator Only**: Document rows are synthetic metadata placeholders; no real binary file upload, object storage, or external link authentication is performed.
- **Single-Tenant Demo Authentication**: Workspace role switching (`CA/CS Firm` vs. `Founder View`) is a UI view switcher for demonstration; production deployment would require multi-tenant authentication, RBAC enforcement, and audit logging.
