# Stakethread — India Cap-Table & Secretarial Governance

> **Proprietary. All rights reserved.** This code is visible but not open source: see [LICENSE](LICENSE). No permission is granted to use, copy, modify or redistribute it. "Stakethread" and "Dhaagu" are trade marks of M L Dynamic Solutions Private Limited.

> **Synthetic Demo & Illustrative Modeling Platform — Not Legal, Tax, or Secretarial Advice.**
> All seeded companies, CIN-format placeholders, stakeholders, valuations, cap tables, secretarial drafts, and data-room documents are **fictional synthetic demo data**. All secretarial outputs (board notices, board/shareholder resolutions, minutes skeletons, and MCA checklists) are **unexecuted drafts** requiring mandatory review by a qualified Company Secretary (CS), Chartered Accountant (CA), or corporate lawyer. Nothing in this application executes corporate actions or submits MCA21 / RBI / FEMA filings.

Stakethread is an India-first cap-table, dilution/waterfall simulator, and secretarial-governance platform built for **multi-client CA/CS practices** and **startup founders**—hardened with defense-in-depth cryptography, tamper-evident hash-chained auditing, read-replica circuit breakers, real-time SSE streaming, and a Spotlight (`⌘K`) Apple-inspired workspace. It runs zero-config locally on embedded **PGlite** and scales to Multi-AZ PostgreSQL 16 + PgBouncer in production.

---

## Key Capabilities

1. **Dual Workspace Views (`CA/CS Firm` & `Founder View`) + Spotlight (`⌘K`)**
   - **CA/CS Firm Multi-Client Dashboard (`/`)**: Portfolio overview across 5 fictional Indian startups (Bengaluru, Chennai, Mumbai, Pune, Hyderabad) with search, stage filters, synthetic valuations, pending human-review drafts, and active data-room links.
   - **Startup Founder View (`/founder/[slug]`)**: Executive founder dashboard showing founder/investor ownership, ESOP vesting health, interactive quick dilution preview (Pre-Money vs. Post-Money ESOP toggle), pending CS drafts, and instant data-room link revocation.
   - **Full Governance Workspace (`/startups/[slug]`)**: Tabbed workspace covering Cap Table, Round Modeler, Exit Waterfall, Secretarial Drafts, and Data Room.
   - **Global Spotlight Command Palette (`⌘K` / `Ctrl+K`)**: Keyboard-first navigation across all 5 startups, modules, Compliance Center, Audit Chain, Security Console, and Light/Dark mode.

2. **India-First Cap-Table, Round Modeler & Exit Waterfall**
   - Models **Equity Shares**, **CCPS**, **CCDs**, **iSAFE-style notes**, **ESOP pools** (unallocated / granted / vested / unvested), **Phantom units**, and **Revenue-Share agreements** with full CRUD and CSV export.
   - **Priced Round Modeler**: Pre/post-money valuations, **Pre-Money ESOP Shuffle vs. Post-Money ESOP Expansion** comparison, automatic CCD/iSAFE conversion, and authorised-capital SH-7 alerts.
   - **Exit Waterfall Simulator**: Interactive exit equity slider, stacked payout bar, 6-scenario payout matrix, revenue-share seniority, senior/pari-passu CCPS liquidation preferences, rational conversion thresholds, participation caps, and net-of-strike ESOP/phantom settlements.

3. **Secretarial Draft Workflow (Mandatory Human CA/CS Review)**
   - Generates structured drafts for **Board Meeting Notices**, **Board Resolutions**, **Shareholder Resolutions (EGM/AGM)**, **Minutes Skeletons**, and **MCA & FEMA Filing Checklists** (PAS-3, PAS-4, PAS-5, MGT-14, SH-7, SH-4, FC-GPR).
   - Enforces a mandatory reviewer name before marking `reviewed_by_human`, encrypts `reviewNotes` at rest via AES-256-GCM, supports optional circuit-breaker-guarded LLM polishing (Cloudflare Workers AI on the free plan by default via the `AI` binding; optionally `SARVAM_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`) failing fast to deterministic local templates, and provides copy, `.txt` export, and print styles.

4. **Defense-in-Depth Security & Auditability (`/audit`, `/auth`)**
   - **Envelope AES-256-GCM Encryption at Rest**: Per-startup **HKDF-SHA256** derived 256-bit DEKs, 96-bit random IVs, and strict **AAD binding (`startupId|recordId`)** protecting draft review notes, confidential instrument notes, and MFA secrets.
   - **Tamper-Evident SHA-256 Audit Ledger (`/audit`)**: Cryptographically chained `prevHash → entryHash` log for every cap-table mutation, draft sign-off, link revocation, erasure drill, and auth event, with live chain verification (`POST /api/audit/verify`).
   - **Hardened Workspace Auth & RFC 6238 TOTP MFA (`/auth`)**: Salted `scrypt`, constant-work anti-enumeration, progressive brute-force lockout, HMAC-SHA256 HttpOnly sessions, 160-bit Base32 TOTP MFA enrollment/verification, and global session revocation (`sessionVersion`), while keeping zero-friction local demo access intact.
   - **Zero-Trust HTTP & Edge Proxy (`next.config.ts`, `src/proxy.ts`)**: Strict CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, COOP/CORP `same-origin`, `Permissions-Policy`, `x-request-id`, sliding-window rate limiting (`X-RateLimit-*` + `Retry-After`), and same-origin **CSRF Origin enforcement (HTTP 403)**.

5. **India Corporate & Privacy Compliance Center (`/compliance`)**
   - Technical readiness telemetry across **Companies Act 2013**, **FEMA / RBI FC-GPR Draft Awareness**, **India DPDP Act 2023 & GDPR** (including a synthetic Right-to-Erasure simulator), and **SOC 2 Type II / ISO 27001** controls, plus a downloadable **Governance & DPDP Readiness Pack** (`GET /api/compliance/report?format=markdown|json`).

6. **High Redundancy, Real-Time SSE & Cloud-Native HA**
   - **Read-Replica Failover**: Optional `DATABASE_READ_REPLICA_URL` guarded by a 3-state circuit breaker failing over automatically to primary DB.
   - **Real-Time SSE Bus (`/api/stream`)**: Live sanitized workspace updates with pulsing header indicator.
   - **Probes & Observability**: `/api/health/live`, `/api/health/ready`, Prometheus `/api/metrics`, structured JSON logger, standalone `Dockerfile`, `docker-compose.yml`, Multi-AZ K8s manifests (`deploy/k8s/`), GitHub Actions CI, and `scripts/load-test.ts`.

---

## Design system

All UI follows [`DESIGN.md`](DESIGN.md): colour tokens, type, buttons, icons, layout patterns, Dhaagu rules and a do/don't list.

## Quick Start (Zero-Config Local Dev)

```bash
npm install
npm run db:seed     # Optional: auto-seeds on first request if empty
npm run dev         # Starts on http://localhost:3000
```

To run the hardened standalone production bundle locally:

```bash
npm run build
PORT=3012 node .next/standalone/server.js
```

Seeded synthetic operator credentials for testing `/auth` + TOTP MFA: `cs.lead@sutraledger.demo` / `DemoSecure#2026`.

---

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start Next.js 16 development server |
| `npm run build` | Build standalone production bundle (`.next/standalone/server.js`) |
| `npm run start` | Start Next.js server |
| `npm run test` | Run Vitest domain, draft, API, and security hardening tests |
| `npm run typecheck` | Run TypeScript strict typecheck (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across the repository |
| `npm run db:generate` | Generate Drizzle SQL migrations from `src/db/schema.ts` |
| `npm run db:seed` | Idempotently seed the demo firm, 5 synthetic startups, user, and audit chain |
| `npm run db:reset` | Wipe local `.data` PGlite directory and re-seed fresh |
| `npx tsx scripts/load-test.ts` | Run concurrent HTTP load test against a running server |

---

## Calculation Assumptions & Rounding Rules

All assumptions are surfaced directly in the Round Modeler and Exit Waterfall UIs:

1. **Rounding (`src/lib/domain/math.ts`)**: INR monetary amounts round half away from zero to **2 decimal places (INR paise)** with residuals explicitly reported; share prices round to **4 decimal places**; newly issued shares round **down** to whole shares (`wholeSharesDown`).
2. **Fully Diluted Capitalisation (`captable.ts`)**: Includes Equity, CCPS (as-converted), granted ESOP options, and unallocated ESOP pool; excludes unconverted CCD/iSAFE notes, phantom units, and revenue-share contracts.
3. **Round Modeler (`round.ts`)**: Supports both **Pre-Money ESOP Shuffle** (existing holders absorb 100% of pool top-up) and **Post-Money ESOP Expansion** (shared pro rata with new investor). Notes convert at lowest of round price, discount price, or `valuationCap / baseFD`; CCD interest is simple annual interest.
4. **Exit Waterfall (`waterfall.ts`)**: Revenue-share caps pay first as debt-like obligations; CCPS preferences pay by ascending seniority rank (pari passu within rank) with rational preference-vs-conversion election; options/phantom pay net of strike only when in the money (assuming exit vesting acceleration).

---

## Security, HA/DR & Environment Variables

- See [`docs/SED.md`](docs/SED.md) for the Security Engineering Design and threat model.
- See [`docs/HA_DR_RUNBOOK.md`](docs/HA_DR_RUNBOOK.md) for Multi-AZ failover, probes, Prometheus alerts, and RPO/RTO procedures.
- Copy `.env.example` to `.env.local` to configure PostgreSQL, `DATABASE_READ_REPLICA_URL`, `ENCRYPTION_MASTER_KEY`, `SESSION_SECRET`, rate limits, or optional AI providers. Never commit `.env` or `.env.local`.

---

## Legal Disclaimer & Demo Limitations

- **Synthetic Data Only**: All 5 entities, CIN placeholders, names, cap tables, drafts, and data-room items are fictional.
- **Not Legal Advice / No Regulatory Filings**: Does not connect to MCA21, RBI FIRMS, or Income Tax portals. Qualified CA/CS/legal human review is mandatory before any statutory or transactional action.
- **Data-Room Simulator Only**: Document rows are synthetic metadata placeholders with no real binary file upload or external file hosting.
