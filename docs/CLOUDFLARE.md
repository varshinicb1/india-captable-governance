# Hosting on Cloudflare

The app runs on Cloudflare: a small Worker in front, a Next.js container behind
it, and every static file served straight from Cloudflare's edge.

```
browser ─┬─ /_next/static/*, /mascot/*, /brand/*, /scenes/*  → Cloudflare edge (free, cached, never wakes the container)
         ├─ scanner junk (/wp-admin, *.php, /.env, …)          → Worker answers 404 (container stays asleep)
         └─ everything else                                     → Worker → Next.js container (sleeps after 5 min idle)
```

## What changed to cut cost

| Change | Why it saves money |
| --- | --- |
| Static files served by Workers Static Assets (`.cf-assets/`) | Before, every JS/CSS chunk and mascot image (about 6 MB per cold visit) went through the container, keeping it awake and billed. Static asset requests are free and don't invoke the Worker. |
| Long-lived cache headers (`_headers`) | Hashed `_next/static` files cache for a year in the browser and at the edge, so repeat visits download almost nothing. |
| Worker blocks scanner/bot paths and odd HTTP methods | Background internet noise no longer wakes the container. |
| Live status stream pauses when the tab is hidden or idle 15 min | The stream holds a connection open; one forgotten tab used to keep the container awake 24/7. Now it can actually go to sleep. |
| Container image is runtime-only (`Dockerfile.cloudflare`) | Built from the same `npm run build` as the edge files, so file names always match. Deploys skip a second full build inside Docker. |
| `max_instances: 1` | The Worker only ever routes to one instance; this caps spend if something misbehaves. |

## Rough monthly cost

Cloudflare bills containers only while they are awake. Check current rates on
the [Containers pricing page](https://developers.cloudflare.com/containers/platform/pricing/).
With the `basic` instance (1 GiB memory, 1/4 vCPU):

- **Workers Paid plan:** $5/month, required for Containers. It includes a monthly allowance of container memory, CPU and disk.
- **Low traffic (awake a few hours a day):** mostly inside the included allowance, so about **$5–6/month total**.
- **Awake 24/7 (the old worst case, e.g. a tab left open):** roughly **$11–13/month**.
- **Static files, the Worker and scanner blocking:** inside the free/included request quotas at this app's size.

## One-time setup (you need to do this)

1. **Cloudflare account on the Workers Paid plan** ($5/month). Containers need it.
2. **App secrets** (run once from your machine after `npx wrangler login`):
   ```bash
   npx wrangler secret put SESSION_SECRET          # openssl rand -hex 32
   npx wrangler secret put ENCRYPTION_MASTER_KEY   # openssl rand -hex 32
   # optional
   npx wrangler secret put DATABASE_URL            # see "Data" below
   npx wrangler secret put APP_BASE_URL            # e.g. https://app.example.com
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
3. **GitHub Actions deploys** (optional, recommended). In the repo's
   *Settings → Secrets and variables → Actions*, add:
   - `CLOUDFLARE_ACCOUNT_ID`: from the Cloudflare dashboard sidebar.
   - `CLOUDFLARE_API_TOKEN`: create one from the **Edit Cloudflare Workers**
     template, and add **Account → Containers → Edit** if it isn't included.

   After that, every push to `main` deploys automatically
   (`.github/workflows/deploy-cloudflare.yml`). Until the token is set, the
   workflow skips itself.
4. **Custom domain** (optional): Workers & Pages → `india-captable-governance`
   → Settings → Domains & Routes.

## Deploying by hand

Needs Docker running locally.

```bash
npm ci
npm run cf:deploy   # next build → stage .cf-assets/ + .cf-image/ → wrangler deploy
```

## Data: set `DATABASE_URL` before real use

Without `DATABASE_URL`, the app uses embedded PGlite on the container's disk.
**That disk is wiped whenever the container sleeps or is redeployed**, so the
workspace resets to the demo seed. That's fine for a demo, not for real
customer data.

For real data, point `DATABASE_URL` at a managed Postgres. A serverless one
that also scales to zero (for example Neon's free tier) keeps the bill near
zero. The Worker turns on the container's outbound internet automatically when
`DATABASE_URL` is set.
