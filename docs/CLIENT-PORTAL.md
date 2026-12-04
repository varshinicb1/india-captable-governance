# Client portals and document storage

CA/CS firms add any client (company, LLP, partnership, individual, HUF, trust, society) under
**Practice → Client portals**. Each client gets a private page at `/<firm>/<client>` holding all of their
documents, organised in folders (Income tax, GST, ROC and MCA, Audit, Financial statements, Certificates,
Agreements, KYC, Sent by you, Other).

## Who can open a portal

- Only the emails and mobile numbers the firm lists for that client (up to 10). There are no accounts and no
  new user type.
- Sign-in: a 6-digit code by email (Resend), by SMS once a provider is configured, or "Continue with Google"
  when the verified Google email is on the list.
- Signed out, the page shows only a sign-in box: never the client's name, and the same answers for
  addresses that don't exist, so the portal can't be used to discover a firm's clients.
- Codes: 10 minutes, single use, 5 wrong tries kill the code; 3 codes per 15 minutes and 10 per day per
  email/number; 30 sign-in calls per hour per IP.
- Sessions: 8 hours, ended after 1 hour idle; removing a contact or archiving the client ends them at once.

## Storage

- Cloudflare R2 bucket `FILES` (already bound, never public). Keys: `cp1/<firm>/<client>/<file>`.
- Every file is encrypted in the Worker with AES-256-GCM under a key derived for that client and file (from
  `ENCRYPTION_MASTER_KEY`), with firm, client and file ids as associated data, and checked against its
  SHA-256 on every read.
- Uploads pass the vault's content rules (type sniffing; no executables, macros, PDF scripts; 10 MB on
  Workers) and ClamAV when `CLAMAV_HOST` is set.
- Downloads use 5-minute signed links that only work for the session (portal or firm member) they were
  issued to. Every sign-in attempt, upload, download and change is in the portal's activity log (with IP and
  country) and in the hash-chained audit trail.

## Plans

Client portals and storage come with Practice Pro (25 GB) and Practice Scale (100 GB), and the trial (1 GB).
On other plans existing portals stay readable and access can still be removed, but nothing new can be added.
Quotas live in `STORAGE_QUOTA_BYTES` in `src/lib/client-portal/rules.ts`.

R2 cost (Standard): first 10 GB-month, 1M writes and 10M reads a month free, then $0.015 per GB-month,
$4.50 per million writes, $0.36 per million reads; egress is free.

## Configuration

| Variable | Needed for |
| --- | --- |
| `RESEND_API_KEY` | Email codes (already set) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in (uses the existing `/api/auth/google/callback`) |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | SMS codes via Twilio Verify |
| or `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` | SMS codes via MSG91 (needs TRAI DLT registration and an approved OTP template with `##OTP##`) |

Code: `src/lib/client-portal/`, API `src/app/api/firm/portal/` (firm side) and `src/app/api/client-portal/`
(portal side), UI `src/components/client-portal/`, page `src/app/[firm]/[client]/page.tsx`. Tests:
`src/lib/client-portal/client-portal.test.ts`.
