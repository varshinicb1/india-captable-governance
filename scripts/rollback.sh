#!/usr/bin/env bash
# One-command rollback of the live Worker to the previous version (or a version you name).
#
#   npm run cf:rollback                    # back to the version before the current one
#   npm run cf:rollback -- <version-id>    # back to a specific version (see the list it prints)
#
# Needs CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID (or `npx wrangler login`). Takes effect
# worldwide in a few seconds. It rolls back CODE only: database rows and migrations stay as they
# are, so if the bad deploy also changed data, follow docs/RUNBOOK.md "Restore data".
#
# It can't go back past the release that added Books' daily pages (Worker migration v3): Cloudflare
# refuses a version from before a Durable Object migration. See docs/RUNBOOK.md "Going back past Books".
set -euo pipefail
SITE="${SITE:-https://stakethread.mldynamic.com}"

echo "Recent deployments (newest last):"
npx wrangler deployments list 2>/dev/null | grep -E "^Created:|\(100%\)" | tail -10 || true
echo

if ! npx wrangler rollback ${1:+"$1"} --yes --message "rollback via npm run cf:rollback"; then
  cat >&2 <<'HELP'

NOT ROLLED BACK. The site still runs the version it had.
If the version is from before Books' daily pages (Worker migration v3), Cloudflare will always refuse it.
Do one of these instead (docs/RUNBOOK.md, "Going back past Books"):
  1. If only Books is wrong, switch the company off:  npx tsx scripts/books-switch.ts off <slug>
  2. Otherwise deploy the older code as a new version, keeping today's "migrations" and BooksSessions.
HELP
  exit 1
fi

echo
echo "Checking the site..."
for i in 1 2 3 4 5 6; do
  sleep 5
  if curl -fsS -m 15 -o /dev/null "$SITE/api/health/live" && curl -fsS -m 15 -o /dev/null "$SITE/auth"; then
    echo "OK: $SITE is answering after the rollback."
    exit 0
  fi
done
echo "WARNING: $SITE still fails after the rollback. See docs/RUNBOOK.md (Site is down)." >&2
exit 1
