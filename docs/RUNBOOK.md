# Stakethread operations runbook

What to do when something breaks. Written for the setup that is actually live: one Cloudflare
Worker (free plan) at https://stakethread.mldynamic.com, a Neon Postgres database (free plan,
Singapore), and an R2 bucket for uploaded files. Last checked 2026-12-03.

Quick links: Cloudflare dashboard > Workers & Pages > `india-captable-governance` ·
Neon console > project `ancient-tooth-86333087` · GitHub > Actions (Uptime check, Database backup).

## 1. Where customer data lives

| Data | Where | Protection | How it comes back after loss |
| --- | --- | --- | --- |
| Companies, cap tables, registers, users, audit log | Neon Postgres, `aws-ap-southeast-1` | TLS in transit, Neon disk encryption at rest, tenant checks on every API route (`requirePermission`), tamper-evident audit chain | Neon instant restore (last 6 hours), pre-migration branches, nightly encrypted backup in R2 (30 days) |
| PAN, addresses, review notes, TOTP secrets | Same database, sealed column by column | AES-GCM under `ENCRYPTION_MASTER_KEY` (Worker secret) | Same as above, **plus the master key** |
| Uploaded files | R2 bucket `sutraledger-files`, key `v1/<company>/<file>/<version>` | Encrypted under `ENCRYPTION_MASTER_KEY`; deleting a file is a soft delete with a retention period | R2 keeps 11 nines of durability. Not in the nightly backup (see Known gaps) |
| Nightly backups | Same R2 bucket, `backups/<date>/` | Each table encrypted with a fresh AES-256 key wrapped by `BACKUP_PUBLIC_KEY` (RSA-4096). Only the offline private key can open them | Lifecycle rule deletes them after 30 days |
| Secrets | Cloudflare Worker secrets | Never sent to the browser (checked: no secret names or key patterns in the client JS) | Cannot be read back from Cloudflare. **Keep copies in a password manager** |

Keys you must keep outside Cloudflare (password manager, plus a second copy offline):
`ENCRYPTION_MASTER_KEY`, `SESSION_SECRET`, and the backup private key. Without the master key a
restored database still opens, but PAN, addresses and every uploaded file stay unreadable.

## 2. Site is down or erroring

The hourly **Uptime check** workflow emails the repo owner when `/api/health/live`,
`/api/health/ready?light=1` or `/auth` fail twice in a row. GitHub delays scheduled workflows a lot
(in Dec 2026 it ran about every 6 to 9 hours), so the Worker also runs its own **hourly watchdog**
(cron `41 * * * *`, `cloudflare/watchdog.ts`). It emails `OPS_ALERT_EMAIL` (default info@mldynamic.com)
through Resend when the database check fails, the last backup is over 36 hours old, or
`RESEND_API_KEY` is missing; it repeats every 6 hours and sends one all-clear on recovery. It can't
report the Worker itself being down. For that there is an **outside check** (`cloudflare/uptime.ts`), a
separate Worker that opens `/api/health/live` and `/auth` every 10 minutes and emails when the site goes
down and when it is back. It needs neither GitHub nor Resend. To set it up, once:

```sh
npm run uptime:deploy
npx wrangler secret put ALERT_TO --config cloudflare/uptime.wrangler.jsonc   # verified Email Routing addresses
```

GitHub Actions has not run since 20 Dec 2026 (account locked over billing), so don't rely on the workflow.
Check by hand:

```sh
curl -i https://stakethread.mldynamic.com/api/health/ready?light=1
```

1. **Was there a deploy in the last hour?** Roll back first, investigate after:
   ```sh
   npm run cf:rollback              # previous version; takes effect in seconds
   npm run cf:rollback -- <id>      # or a specific version from the list it prints
   ```
   This changes code only. Data and migrations stay as they are. It can't go back past the release that
   added Books' daily pages: see "Going back past Books" in section 3.
2. **Health says the database is down** (`ready` fails, `live` works): check Neon status
   (https://neonstatus.com) and the Neon console. Common causes: the free plan's monthly compute
   hours ran out, or the database password changed and the `DATABASE_URL` Worker secret is stale
   (fix: `npx wrangler secret put DATABASE_URL` with the pooled connection string).
3. **Worker errors** (`Error 1102` = CPU limit, `1101` = crash): Cloudflare dashboard > the Worker >
   Logs / Metrics. Browser-side errors are reported to `/api/client-error` and show in the same logs.
4. **Cloudflare itself is down** (https://www.cloudflarestatus.com): nothing to do but wait and
   tell customers. Data is safe in Neon, which is a separate company. There is no standby copy of
   the app on another host on the free plan, and `/status` is served by the same Worker, so it is
   down too. Post updates from your email / social accounts instead.

## 3. Bad deploy

1. `npm run cf:rollback` (above). Confirm `/auth` and a company page load.
2. If the deploy ran a migration, see section 4 before rolling the database.
3. Fix forward on a branch, run `npm test`, then redeploy:
   `npm run cf:build && npm run check:worker-size && npx opennextjs-cloudflare deploy`.

**Going back past Books.** The release that added Books' daily pages also added Worker migration `v3` (a Durable
Object for each person's open sessions, in memory only). Cloudflare never rolls back to a version from before such a
migration, so `cf:rollback` fails for those and the site keeps the version it had. Rolling back between newer
versions still works. To undo the release:

- **Only Books is wrong:** switch the company off. It takes effect at once, needs no deploy and keeps the connection:
  `DATABASE_URL=... DB_DRIVER=neon-http NODE_USE_ENV_PROXY=1 npx tsx scripts/books-switch.ts off <slug>`
- **Everything is wrong:** deploy the older code as a new version. Check out the older commit on a branch, and keep these
  from today's code: `migrations` (`v1`, `v2`, `v3`) and `durable_objects` in `wrangler.jsonc`, `cloudflare/books-sessions.ts`,
  and its `export { BooksSessions }` line in `cloudflare/worker.ts`. Without the class Cloudflare refuses the deploy too.
  Then build and deploy as in step 3.

This follows Cloudflare's rules and hasn't been tried on the live Worker.

## 4. Restore data

Pick the newest copy from before the problem.

**A. Within the last 6 hours (fastest, about a minute).** Neon console > Branches > `main` >
Restore, choose a time. Or, safer, create a branch from that time, check it, then restore.
Tested 2026-12-03: branch at "1 hour ago" was ready in under 2 seconds and every table checked
in 40 seconds.

**B. A migration went wrong.** `npm run cf:migrate` now saves a Neon branch called
`pre-migrate-<time>` first (needs `NEON_API_KEY` and `NEON_PROJECT_ID` in the shell; the 3 newest
are kept). Neon console > Branches > `main` > Restore > from branch `pre-migrate-...`.
Migrations are not reversible on their own (no down migrations), so this branch is the undo.

**C. Older than 6 hours: nightly encrypted backup.**
```sh
# 1. Make a scratch branch with the current schema (Neon console > Branches > New branch,
#    "Schema only"), copy its connection string.
# 2. Restore and check (downloads from R2, decrypts, verifies checksums, loads, compares counts):
BACKUP_PRIVATE_KEY_FILE=~/secure/stakethread-backup-private.pem \
TARGET_DATABASE_URL='postgres://...scratch branch...' \
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... \
npm run backup:restore -- --date 2026-12-04
# 3. Look at the data in the scratch branch. Then either point the Worker at it
#    (npx wrangler secret put DATABASE_URL) or copy back only the rows you need.
```
`--verify-only` decrypts and checks a backup without writing. `--dir <folder>` restores from
files you downloaded earlier. Tested 2026-12-03: 56 tables / 1,333 rows restored in 30 seconds,
every table byte-for-byte identical to live.

**D. Neon project lost entirely.** Create a new Neon project, run `npm run cf:migrate` against it,
then C into it, then `wrangler secret put DATABASE_URL`.

Backups run at 02:30 IST (cron `0 21 * * *`, `cloudflare/backup.ts`). The uptime check fails if
the newest good backup is older than 36 hours. See the last one at
`/__internal/backup-status`. A second, optional copy with `pg_dump` runs in GitHub Actions
(`db-backup.yml`) once `NEON_BACKUP_DATABASE_URL` and `BACKUP_PASSPHRASE` repo secrets are set.

Rehearse C into a scratch branch once a month and note the time here.

## 5. Security incident or data leak

Follow `docs/SECURITY_AND_COMPLIANCE.md` "Incident response": contain (sign everyone out by
rotating `SESSION_SECRET`, rotate exposed keys with `wrangler secret put`), report to CERT-In
within **6 hours**, tell affected users and the Data Protection Board without delay (detailed
report within 72 hours), and record it in the audit log.

## 6. Telling customers

Say what is affected, that data is safe (if it is), and when the next update comes. Example:

> Stakethread is currently unavailable because of a problem on our side / at our hosting
> provider. Your data is safe and nothing has been lost. We are working on it and will update
> you by HH:MM IST. — Stakethread support, info@mldynamic.com

After: one short note on what happened, how long, whether any data was affected, and what
changed so it does not repeat.

## 7. Known gaps on the free plans

- Uploaded files in R2 have no second copy. R2 is highly durable, and deletes in the app are soft,
  but a mistaken bulk delete straight in R2 cannot be undone.
- Instant restore covers only 6 hours (Neon free). Older restores use the nightly backup, so up to
  24 hours of changes can be lost if the database is lost late in the day.
- No standby app: during a Cloudflare outage the site is down.
- The nightly backup exports each table in one query. Fine to roughly 50,000 rows per table; past
  that, move to the `pg_dump` workflow or split exports.
