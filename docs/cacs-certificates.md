# CA/CS work: assignment, drafting, certificates

Built for the "Compliance Platform: Feature Requirements" spec (4 Dec 2026), CA/CS slice.

## What is where

- `src/lib/cacs/rules.ts`: task modes (platform, invite, hire), statuses, urgency (overdue, urgent within 7 days, pending), the firm's pending table, premium check. Pure, tested.
- `src/lib/cacs/store.ts`: `cacs_tasks` (one live task per calendar item) and `cacs_links` (which CA/CS firm works for which company). Created at runtime.
- `src/lib/cacs/mca.ts`: CIN lookup. Sandbox MCA Company Master Data when `SANDBOX_API_KEY` and `SANDBOX_API_SECRET` are set; otherwise it says so and only decodes the CIN locally.
- `src/lib/cacs/certificates.ts`: the five certificates (shareholding pattern, directors, existing loans, turnover, net worth).
- `src/app/api/cacs/route.ts`: one route, GET `?view=company|firm|position|cin|cert|invite`, POST with an `action`.
- UI: `src/components/cacs/` (assign dialog, firm dashboard, drafting, certificates), wired into `/calendar` and `/practice`.

## Access rules

- A company assigns from its own calendar (ops write in the secretarial area). It sees who has each task, never invite tokens.
- A CA/CS firm sees only tasks assigned to it for companies that are not its clients. Working those tasks is free (no plan check).
- Drafting, e-signing, sharing and certificates need a paid or trial firm plan, and only work on the firm's own clients.
- "Hire a CA/CS" requests go to `CACS_HIRE_EMAIL` (default the support address) and show to platform admins (`PLATFORM_ADMIN_EMAILS`) on the Practice dashboard, where they assign a firm by its owner's email.

## Certificate wording: needs CA/CS sign-off before first real use

The wording is a neutral first draft written for Stakethread. It is **not** an ICAI or ICSI prescribed format and has not been reviewed by a practising professional. Before a firm relies on it, a CA and a CS should check:

1. The opening ("We have examined ... and the information and explanations given to us") and the use restriction paragraph, against the ICAI Guidance Note on Reports or Certificates for Special Purposes and the ICSI equivalent.
2. Shareholding pattern: whether percentages should count preference shares with equity, and whether requesters (banks, SEBI formats for listed companies) need category-wise tables instead of holder-wise.
3. Directors: whether to add PAN/DIN status and KMP.
4. Existing loans: the "no borrowings" wording, and whether to add the ROC charge ID column.
5. Turnover: whether to say "audited" or "provisional" and whether to include other income.
6. Net worth: the working follows the heads of section 2(57) of the Companies Act, 2013 as read by us. Banks, embassies and tenders often use their own definitions.
7. UDIN: the app asks for it and logs it in the firm's UDIN log, but does not generate or verify it with ICAI/ICSI.

Each certificate shows these checks on screen as "Check before you sign"; they never print.
