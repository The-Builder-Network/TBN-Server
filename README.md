# TBN-Server

API for The Builder Network — a MyBuilder-style marketplace connecting UK homeowners with verified tradespeople.
NestJS 11 · Prisma 7 (Postgres on Neon) · Socket.IO · Stripe Checkout · Resend · S3/CloudFront.

## How the marketplace works

1. **Homeowner posts a job for a trade** (trade, title, description, answers, photos, postcode). The service is derived from the trade.
   Tradespeople within their work radius who offer that trade get a lead; if fewer than 10 verified ones match, related trades in the
   same service get one too (see [LEAD_MATCHING.md](LEAD_MATCHING.md)). Invited trades ("Request a quote") are flagged.
2. **Trade expresses interest** — free to send; the job's lead fee (per-trade credits, copied onto the job when posted) is **held**. Only verified (`APPROVED`) trades can respond; others can preview.
3. **Homeowner shortlists** (max 5) — contact details are exchanged, chat opens and the held credits are **charged**. Declining, withdrawing, not being selected or expiry **releases** them.
4. **Hire → complete → review** (reviews require a hired trade, 365-day window). Trades can ask for a review and request credits back (admin-reviewed).
5. Credits: 20 welcome credits, packs bought via Stripe Checkout; every movement is an append-only row in `credit_transactions`.

Admin endpoints live under `/api/v1/admin/*` (ADMIN role) and back the separate TBN-Admin-Web app.

## Taxonomy (services & trades)

112 services and 672 trades. Every trade belongs to exactly one service; jobs, tradesperson profiles, lead fees and Q&A all hang off
the **trade**, and the service is always derived from it.

- **Master file:** `prisma/data/taxonomy.json` (`services: [{slug,name,sortOrder}]`, `trades: [{slug,name,serviceSlug,leadFeeCredits}]`).
  `prisma/data/taxonomy-legacy.json` maps old (v1) service/trade slugs to the new ones (used by the web app for redirects).
- **Seed:** `npx prisma db seed` creates missing services/trades and keeps names, order and service in step with the master file.
  It never overwrites a trade's fee once it exists: fees are owned by admins (Admin › Lead fees). Edit names/slugs only in the master file.
- **Web copy:** `pnpm taxonomy:sync` copies both files to `TBN-Web/src/data/taxonomy/`; `pnpm taxonomy:check` fails if they differ.
  Never hand-edit the web copies.

### Main taxonomy-aware endpoints (`/api/v1`)

| Endpoint | Notes |
|---|---|
| `GET /taxonomy` | Public. `{ services: [{slug,name,sortOrder}], trades: [{slug,name,serviceSlug,leadFeeCredits}] }` |
| `POST /jobs` (multipart) | `tradeSlug` required; `serviceSlug` optional and must match the trade's service (else 400). Fee = the trade's current fee |
| `GET /jobs`, `GET /jobs/:id` | Jobs carry `tradeSlug`, `serviceSlug`, `trade {slug,name}`, `service {slug,name}`; responses list `tradesperson.trades` + `offersJobTrade` |
| `POST /jobs/:id/invites` | `{ username }` → `{ leadId, alreadyInvited, tradeMatch }` (inviting a non-matching trade is allowed) |
| `GET /leads`, `GET /leads/:id` | Lead + `matchType` (`TRADE`/`SERVICE`), trade/service refs at top level and in `job`. Filters: `serviceSlug`, `tradeSlug` |
| `GET /users/me/profile`, `GET /users/:username` | `trades: [{slug,name,serviceSlug,serviceName}]`; `relatedLeads` on `me` only |
| `PUT /users/me/trades` | `{ tradeSlugs }` replaces the set (0 allowed) and backfills leads → `{ trades, relatedLeads, leadsCreated }` |
| `PATCH /users/me/profile` | Accepts `relatedLeads: boolean` |
| `POST /auth/register` | Optional `tradeSlugs` for tradespeople. Tradespeople send their chosen `username` (400 if invalid or reserved, 409 if taken, race-safe); without one it is derived from the name (`johnsmith`, `johnsmith2`, …) |
| `POST /auth/register`, `PATCH /users/me`, `POST /auth/check-phone` `phone` | UK numbers only. Accepts `07911 123456`, `01/02/03` landlines, `+44 …`, `+44 (0)…`, `0044…` with spaces; stored and returned as E.164 (`+447911123456`). Freephone/premium/personal/pager ranges and non-UK numbers get 400. Rules in `src/common/uk-phone.ts` |
| `GET /auth/username-available?username=` | Public, throttled. `{ available, username, reason? }` with `username` normalised to lowercase. Rules: 3–30 chars, `a-z 0-9 -`, no leading/trailing/double hyphen, not reserved (see `src/modules/auth/username.ts`), unique across all accounts (case-insensitive). Usernames are permanent: there is no endpoint to change one |
| `GET /search/tradespeople` | `service`, `trade`, `postcode`, `q`, `guarantee`; results include `trades` |
| `POST /questions`, `GET /questions` | Optional `tradeSlug` (service derived); list filters `service`, `trade`; questions carry `trade`/`service` refs |
| `POST /questions` `hideAuthorName` | `true` masks the asker as `Anonymous` (no `authorAvatar`/`authorId`) on `GET /questions`, `GET /questions/:id` for everyone except the asker (`isMine: true`, own name still returned) and admins. `?authorId=` never returns someone else's anonymous questions |
| `GET /admin/stats/jobs-by-service` | Admin only. `{ total, services: [{slug,name,count,last30Days}] (top 10 by job count), other: {services,count,last30Days} }` for the dashboard card |
| `GET /admin/trades?q=&service=` | `{ data: [{slug,name,serviceSlug,serviceName,leadFeeCredits}] }` |
| `PATCH /admin/trades/:slug` | `{ leadFeeCredits }` (audit-logged `trade.lead_fee`) |
| `POST /admin/services/:slug/lead-fee` | `{ leadFeeCredits }` for every trade in the service (audit-logged `service.lead_fee_bulk`) |
| `GET /admin/services` | Services with `tradeCount` |

Unknown trade/service slugs on writes return 400. Fee changes only affect jobs posted afterwards.

## Setup

```bash
pnpm install
cp .env.example .env            # fill in values (see below)
npx prisma migrate deploy       # uses DIRECT_URL (non-pooled)
npx prisma db seed              # services + trades from prisma/data/taxonomy.json (never overwrites fees)
pnpm tsx scripts/create-admin.ts   # admin@thebuildernetwork.com; password → .admin-credentials (git-ignored)
pnpm start:dev                  # http://localhost:3000
```

Key environment variables: `DATABASE_URL` (pooled), `DIRECT_URL`, `JWT_SECRET`, `FRONTEND_URL`, `ADMIN_URL`
(both are added to CORS), `RESEND_API_KEY`, `EMAIL_FROM`, `AWS_*`/`CLOUDFRONT_URL`, `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `WELCOME_CREDITS` (default 20).

### Stripe webhooks locally

```bash
docker run --rm -e STRIPE_API_KEY stripe/stripe-cli listen --print-secret   # → STRIPE_WEBHOOK_SECRET
docker run --rm -e STRIPE_API_KEY stripe/stripe-cli listen \
  --forward-to host.docker.internal:3000/api/v1/payments/webhook
```

In production, add a webhook endpoint at `https://<api-host>/api/v1/payments/webhook` for
`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
`checkout.session.expired` and `charge.refunded`, and use its signing secret.

## Production (EC2)

One Amazon Linux 2023 host runs everything: nginx serves `~/TBN-Web/dist` (site) and `~/TBN-Admin-Web/dist` (admin), proxies `/api/` to the API on :3000, and PM2 runs the API as `the-builder-network-server`. Local dev and production share one Neon database, so migrations must be additive.

```bash
# TBN-Server, on the EC2
git pull --ff-only && pnpm install --frozen-lockfile
pnpm exec prisma generate && pnpm exec prisma migrate deploy && pm2 restart the-builder-network-server
```

**Never run `vite build` on the EC2** (2 GB RAM, it freezes the host and takes the site down). Build TBN-Web and TBN-Admin-Web on your machine with the production values (`VITE_API_URL=/api/v1` and `VITE_TAXONOMY_IMAGE_BASE=<CloudFront URL>` for the web, `VITE_API_URL=https://thebuildernetwork.com` for the admin), tar the `dist/` folder, `scp` it up and swap it for `~/<repo>/dist`. `git pull` those two repos on the server too so it matches. Back up each `.env` before changing it.

Service and trade photos: `node scripts/upload-taxonomy-images.mjs <services|trades> <folder>` uploads `<slug>.webp` files to S3 (`taxonomy/<kind>/`) and updates the web manifest (commit it, then rebuild the web).

## Checks

```bash
pnpm lint
npx tsc -p tsconfig.build.json --noEmit
pnpm taxonomy:check               # web copy of the taxonomy is in sync
node scripts/smoke-lifecycle.mjs   # full lifecycle incl. trade matching, fees, search, Q&A against a running dev server (never on prod)
```

## Notes

- Emails are sent via Resend from `noreply@thebuildernetwork.com`; the domain must be verified in Resend or sends fail (logged, never thrown).
- Hourly crons expire leads (7 days) and listings (30 days) under a Postgres advisory lock, so multiple instances are safe.
