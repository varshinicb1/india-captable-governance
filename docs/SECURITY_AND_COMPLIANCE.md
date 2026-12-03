# Security and compliance

How SutraLedger protects company data, and how that maps to OWASP Top 10 (2021) and India's Digital Personal Data Protection Act, 2023 (DPDP Act). Everything here uses free software or free tiers.

## File storage

| Concern | What happens |
| --- | --- |
| Where bytes live | Cloudflare R2 (free tier: 10 GB, 1M writes and 10M reads a month, no egress fees). On Cloudflare Workers, bind the bucket as `FILES` in `wrangler.jsonc` (`"r2_buckets": [{ "binding": "FILES", "bucket_name": "sutraledger-files" }]`). On a Node host, set `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` instead. In local development files go to `./.data/files`; a self-hosted server can opt into disk with `FILE_STORAGE_DIR`. Production without any of these refuses uploads rather than losing files. |
| Encryption at rest | Every version is encrypted in the app before it is stored: AES-256-GCM with a per-version key derived by HKDF-SHA256 from the company key, which is derived from `ENCRYPTION_MASTER_KEY`. Company and version ids are bound as authenticated data, so a copied object will not decrypt. Storage never sees plaintext. In production, uploads are refused until `ENCRYPTION_MASTER_KEY` is set. |
| Integrity | SHA-256 of the plaintext is recorded at upload and checked on every download. |
| Accepted types | PDF, DOCX, XLSX, PPTX, CSV, TXT, PNG, JPEG, WebP. The extension must match the file's magic bytes. HTML, SVG, scripts, archives and executables are rejected. |
| Size | 10 MB per file on Cloudflare Workers and 25 MB elsewhere by default (`FILE_MAX_UPLOAD_BYTES`, capped at 100 MB). Checked from `Content-Length` before the body is read, then again on the bytes. |
| Active content | Rejected: Office macros (`vbaProject.bin`), ActiveX, embedded programs, PDF JavaScript, launch actions, embedded files, XFA, spreadsheet formulas in CSV (CSV injection), and markup in text files. Executable headers (MZ, ELF, Mach-O) are rejected under any extension. |
| Malware scanning | Every file passes the content rules above. On self-hosted Node servers, ClamAV (free, open source) can also scan each upload through `CLAMAV_HOST`/`CLAMAV_PORT`; it cannot run on Cloudflare Workers. Infected files are rejected and logged. If ClamAV is configured but unreachable, uploads fail closed unless `CLAMAV_FAIL_OPEN=true`. |
| File names | Stripped of paths and control or shell characters, length-limited. Storage keys are random ids, never user input. |
| Downloads | Always `Content-Disposition: attachment`, `nosniff`, a sandboxing CSP and `no-store`, so a file can never run as a page on our origin. |
| Access | Listing and downloading need `documents:read`; uploading, new versions and signed links need `documents:write`; deleting, restoring and legal hold need `documents:delete`. Deleted files are visible only to people who can manage files. |
| Signed links | `POST /api/files/:id/link` issues an HMAC-SHA256 link to one version, valid 1 minute to 24 hours (default 15 minutes). It stops working as soon as the file is deleted. |
| Data-room links | Recipients of an active whole-room share link can download the current version of each file. Tokens are 192-bit random values. |
| Versioning | Every upload of an existing file adds an immutable version. Older versions stay downloadable. Concurrent uploads of the same file are detected. |
| Deletion and retention | Delete moves a file to Deleted, where it can be restored for 30 days (`FILE_DELETED_RETENTION_DAYS`). After that the stored bytes are purged; the database row stays, marked purged, so the audit log still resolves. Incorporation, board, shareholder, register, filing and financial records are kept for at least eight years from upload (Companies Act 2013 s.128(5) and the registers under s.88) and cannot be purged earlier. Legal hold blocks deletion and purge. |
| Audit | Uploads, new versions, downloads (with route: workspace, signed link or share link), link issuance, renames, legal holds, deletions, restores, purges and blocked uploads are written to the hash-chained audit log. |
| Rate limits | 20 uploads a minute per user (`RATE_LIMIT_UPLOADS_PER_MIN`), on top of the per-IP API limit. |

## OWASP Top 10 (2021)

| Risk | Controls |
| --- | --- |
| A01 Broken access control | Every `/api` request without a session is rejected at the edge proxy (public allowlist: sign-in, health, share links, signed downloads, billing webhook and status, invitations). Each route then checks the session and the role's permission for the specific company. Share and download links are unguessable, expiring and revocable. |
| A02 Cryptographic failures | AES-256-GCM with HKDF-derived keys and AAD binding for secrets, review notes and files; HSTS with preload; Secure, HttpOnly, SameSite cookies in production. |
| A03 Injection | Drizzle parameterised queries throughout; Zod validation of request bodies; CSV formula injection blocked on upload. |
| A04 Insecure design | Least-privilege roles, fail-closed scanning, retention and legal hold designed in, not bolted on. |
| A05 Security misconfiguration | Strict CSP, `X-Frame-Options: DENY`, `nosniff`, COOP/CORP same-origin, restrictive `Permissions-Policy`, `poweredByHeader` off, no directory listing. |
| A06 Vulnerable components | `npm audit` on every PR and weekly, Dependabot for npm and GitHub Actions. |
| A07 Identification and authentication | scrypt password hashing, lockout after repeated failures, TOTP MFA, session revocation, constant-time comparisons. |
| A08 Software and data integrity | SHA-256 hash-chained audit log with verification; file hashes checked on download; lockfile-pinned installs in CI. |
| A09 Logging and monitoring | Structured JSON logs with request ids, Prometheus metrics (signed-in users or `METRICS_TOKEN`), security-block counters. |
| A10 SSRF | No user-supplied URLs are fetched; outbound calls go only to fixed provider endpoints. |

Secrets are scanned on every push with gitleaks. To report a vulnerability, see [SECURITY.md](../SECURITY.md).

## DPDP Act 2023

| Obligation | How the product supports it |
| --- | --- |
| Notice and consent (s.5, s.6) | Privacy policy at `/privacy-policy`, linked from sign-up. |
| Purpose and storage limitation (s.8(7)) | Deleted files are purged after the recovery window unless the law requires longer retention. |
| Reasonable security safeguards (s.8(5)) | Encryption at rest and in transit, access control, audit logging, malware scanning. |
| Breach notification (s.8(6)) | The audit log and request ids give the timeline needed to notify the Data Protection Board and affected people. |
| Right to access (s.11) | Account data export (`/api/account/export`). |
| Right to correction and erasure (s.12) | Profile editing and account deletion. On erasure, the person's name and email are removed from file records (`eraseUserFiles`), and a company's non-statutory files can be erased (`eraseCompanyFiles`); statutory records and files under legal hold are kept, as s.12(3) allows when retention is required by law. |
| Grievance redressal (s.13) | Grievance contact on the privacy policy and in `/.well-known/security.txt`. |
