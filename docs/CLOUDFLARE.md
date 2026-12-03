# Hosting on Cloudflare (free plan)

Live at **https://india-captable-governance.cbvarshini1.workers.dev**.

The Next.js app runs directly in a Cloudflare Worker using [OpenNext](https://opennext.js.org/cloudflare).
There is no container, so it fits the **Workers Free** plan. Data lives in a **Neon** Postgres database
(free tier), reached over Neon's HTTP driver.

| Piece | Where | Cost |
| --- | --- | --- |
| App (SSR + API routes) | Cloudflare Worker `india-captable-governance` | Workers Free: 100k requests/day |
| Static files (`_next/static`, images, fonts) | Workers static assets | Free, unlimited, never runs the Worker |
| Database | Neon Postgres (`aws-ap-southeast-1`) | Neon Free |

## How it works

- `npm run cf:build` sets `CF_WORKERS_BUILD=1` and runs `opennextjs-cloudflare build`. In that mode
  `next.config.ts` swaps embedded PGlite for a stub (`src/db/pglite-stub.ts`) so the Worker stays
  under the free plan's 3 MiB (gzipped) size limit.
- On Workers, `src/db/index.ts` uses `drizzle-orm/neon-http` and does **not** run migrations or the seed.
- `cloudflare/worker.ts` is the entry point: it turns away scanner paths and odd methods before
  Next.js runs, then hands off to `.open-next/worker.js`.
- The live-status pill pauses its SSE stream when the tab is hidden or idle, so idle tabs don't
  hold Worker connections open.

## Deploying

```sh
export CLOUDFLARE_API_TOKEN=...   # Workers Scripts: Edit
export CLOUDFLARE_ACCOUNT_ID=...
DATABASE_URL=postgres://... ENCRYPTION_MASTER_KEY=... npm run cf:migrate   # migrations + first-run seed, over HTTPS
npm run cf:deploy
```

Run `cf:migrate` whenever a PR adds a file under `drizzle/`. The GitHub Actions workflow
(`.github/workflows/deploy-cloudflare.yml`) does both on every push to `main` once the
`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL` and `ENCRYPTION_MASTER_KEY` repository secrets exist.

## Worker secrets

Set once with `npx wrangler secret put NAME` (already set on the live Worker):

- `DATABASE_URL`: Neon connection string (pooled).
- `SESSION_SECRET`: `openssl rand -hex 32`.
- `ENCRYPTION_MASTER_KEY`: `openssl rand -hex 32`. **Keep a copy somewhere safe.** Encrypted fields
  can't be read without it.
- `APP_BASE_URL`: the public URL.
- Optional: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, AI provider keys.

## Free-plan limits to know

- **10 ms CPU per request.** Ordinary page loads fit. Password sign-in (scrypt) is the heaviest
  request; if Cloudflare starts returning error 1102 on login, lower `SCRYPT_N` or move to Workers Paid.
- **Realtime events** use an in-memory bus, so they only reach tabs served by the same Worker
  isolate. The app works without them; they are best-effort on Workers.
- Neon Free scales to zero after 5 minutes idle; the first query after that takes ~0.5 s longer.
