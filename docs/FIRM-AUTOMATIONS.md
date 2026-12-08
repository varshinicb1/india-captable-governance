# CA/CS firm automations

What runs on its own for a CA/CS practice, from `/practice?tab=auto` (Automations), `/practice?tab=fees`
(Fees) and the Team workload tab.

| Automation | What it does | Who hears about it |
| --- | --- | --- |
| Recurring document requests | A rule (monthly, quarterly or yearly, on a day 1-28) creates a document request for all clients or picked clients, titled with the period (for example "Bank statements · Dec 2026"). It only sends within 14 days of its date, so a missed run never floods clients with old periods. A rule saved after this period's date starts next period; "Send for <period>" sends this one now. | The client company's own users (in-app now, email in the daily catch-up) |
| Chasers for overdue requests | Off until the firm turns it on. Every N days after the due date, until the client answers or the cap is reached (manual reminders count). | Client users |
| Escalation | When a request is N days late (0 = never), the client's lead (or reviewer) gets one alert. | The lead only |
| Team digest | Off, every morning, or Monday mornings. Each person gets counts for the clients they lead or review: filings overdue and due this week, requests overdue, answers to review, DSCs expiring in 30 days, fees overdue. Owners and admins with no clients of their own get the whole practice. Quiet days send nothing. | Firm staff (not viewers or billing admins), respecting per-member client limits |
| Client fee reminders | Fees recorded on the Fees tab are shown on the client's `/requests` page and reminded 3 days before, on the day, then 1, 14 and 30 days late, until marked paid or written off. A reminder list, not an invoice. | Client users |
| Give clients a lead | Gives every client without a lead to the eligible person with the fewest clients. Existing leads never move; people limited to some clients are left out. | — |
| Status report | CSV with one row per client: lead, reviewer, open/overdue requests, answers to review, oldest overdue date, DSCs expiring, onboarding checklist. Logged on the audit trail (`practice_status`) before it is saved. | — |

## How it runs

- The Worker's 08:00 IST cron calls `/api/notifications/cron`, which calls `runFirmAutomations` for up to
  3 firms per call (`claimFirmsForRun` marks a firm as run for the day atomically, so overlapping calls never
  double-process). The cron keeps calling while `more` is true (max 10 calls).
- A firm joins the daily run once it saves settings, a rule or a fee (`firm_auto_settings` row).
- Rule sends are guarded by a conditional update of `last_period`, so two runs can't both send a period.
- Every alert has a dedupe key (`docreq:chase:<id>:<n>`, `docreq:esc:<id>`, `fee:<id>:<stage>`,
  `firm:digest:<firm>:<date>`), so re-runs repeat nothing.
- Email: at most 3 immediate emails per step; the rest go through the daily catch-up, inside the Resend
  free-plan budget (optional mail is capped at 70%/90% of the day's budget).

## Code

- Pure rules: `src/lib/firm/automations.ts` (periods, chasers, fee stages, balancing, digest, CSV).
- Tables and queries: `src/lib/firm/automation-store.ts` (`firm_auto_settings`, `firm_auto_rules`, `firm_fees`).
- Daily runner: `src/lib/firm/automation-run.ts`.
- API: `src/app/api/firm/automations/route.ts` (GET + POST action switch). Permissions: settings `org:update`,
  rules `documents:write`, fees `finance:read`/`finance:write`, balance `members:manage`.
- UI: `src/components/firm/automations-panel.tsx`, `fees-panel.tsx` (loaded on demand), Workload in
  `practice-workspace.tsx`; client fee list in `client-requests.tsx`.
- Tests: `src/lib/firm/automations.test.ts` (rules + a full run, and an outsider firm that can't see or touch
  any of it).

## Tenant isolation

Every query filters on the caller's firm id. Client ids are checked with `startupsInFirm` before a rule or
fee is stored, and again when a rule sends. A member limited to some clients only sees and edits rules and
fees for those clients, can't make "all clients" rules and can't balance. Client users see only fees of the
firm that manages their company today.

## Needs CA/CS sign-off before relying on it

1. **Fee reminders are not invoices.** A CA/CS firm that is GST-registered must still raise a proper tax
   invoice from its own books. Confirm the wording "a reminder list, not an invoice" is enough, and whether
   reminders should quote an invoice number.
2. **Reminder cadence to clients.** Chaser defaults (every 3 days, at most 5) and fee reminders (3 days
   before, on the day, 1/14/30 days late) are product choices, not ICAI/ICSI rules. Confirm they're acceptable
   for professional conduct (no harassment; client communication norms).
3. **Request presets** (bank statements, invoices, salary and contractor payments, board papers, year-end audit
   documents) are generic checklists, not statutory formats. A CA should confirm the wording and the default
   days to answer.
4. **Digest counts** use the firm's compliance calendar (`ops_compliance_deadlines`) matched to clients by
   company name, and DSC expiry from the director register. They're only as right as those records.

## Not built (and why)

- **Email-to-task intake** (forward a client's email to create a request): needs Cloudflare Email Routing on a
  receiving address and parsing of attachments into the vault. Free, but needs a DNS/MX decision by the person.
- **Live MCA data and the desktop app** are separate threads.
