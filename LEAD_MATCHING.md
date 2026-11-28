# Lead matching (taxonomy v2)

Jobs are posted for a **trade** (e.g. Boiler Installer). Its **service** (e.g. Heating) is derived on the server.
Tradespeople pick the trades they offer. Matching is trade first, then service.

Code: `JobsService.createMatchedLeads` (on posting), `JobsService.inviteTradesperson` (invites) and
`JobsService.backfillLeadsForTradesperson` (later changes), in `src/modules/jobs/jobs.service.ts`.

## Who can get a lead at all

A tradesperson profile is eligible when **all** of these hold:

| Condition | Detail |
|---|---|
| Verification not `REJECTED` / `SUSPENDED` | Pending trades get leads so they can preview them; only `APPROVED` trades can express interest |
| Account `ACTIVE` | Suspended or deleted accounts never match |
| Work area saved | `latitude`/`longitude` set from their postcode |
| In radius | Haversine distance from the job ≤ their `workRadiusMiles` |

## Tiers

1. **Tier 1, exact trade (`matchType = TRADE`).** Every eligible, in-radius tradesperson who picked the job's trade.
2. **Tier 2, same service (`matchType = SERVICE`).** Only if tier 1 has fewer than **10 verified** (`APPROVED`) tradespeople
   (`TRADE_MATCH_TARGET`). Then every eligible, in-radius tradesperson who picked **any trade in the same service** and has
   `relatedLeads = true` ("Also send me related jobs in my service", on by default) gets one as well.

A tradesperson gets at most one lead per job (unique on job + tradesperson).

## Invites ("Request a quote")

The homeowner can invite any approved tradesperson to an open job (max 10 per job), whatever their distance or trades.
The lead is flagged `invited`, and `matchType` is `TRADE` if they offer the job's trade, else `SERVICE`.
The response includes `tradeMatch: boolean` so the web app can warn before sending to someone who doesn't list the trade.

## Backfill

Runs when a tradesperson replaces their trades (`PUT /users/me/trades`), changes postcode or radius, turns `relatedLeads` on,
gets approved by an admin, or refreshes leads. It applies the same rules to open (`ACTIVE`, unexpired) jobs they have no lead for yet:

- jobs for one of their trades → `TRADE` lead;
- with `relatedLeads` on, jobs for another trade in one of their services → `SERVICE` lead, but only while that job still has
  fewer than 10 verified `TRADE` leads.

Existing `SERVICE` leads are upgraded to `TRADE` when the tradesperson adds the job's trade. Backfill never removes leads.

## Fees

Each trade has `leadFeeCredits` (defaults from `prisma/data/taxonomy.json`, edited in Admin › Lead fees:
`PATCH /admin/trades/:slug` or `POST /admin/services/:slug/lead-fee` for every trade in a service, both audit-logged).
The fee is copied onto the job when it is posted and onto each lead (`creditCost`), so changes only affect new jobs.

Credits are **reserved** when the tradesperson expresses interest, **charged** when the homeowner shortlists them, and
**released** if they withdraw, are declined or not selected, or the lead expires.

## Expiry

Leads stay open for **7 days** (`LEAD_RESPONSE_DAYS`); listings for **30 days** (`JOB_LISTING_DAYS`). Hourly crons expire both.

## Notifications

Approved tradespeople are notified (in-app + email) about new leads, naming the trade:
"New Boiler Installer lead in Leeds: …". Related (`SERVICE`) leads say the job is related to their trades.
Pending tradespeople get the in-app notification only. Homeowners see "3 Kitchen Fitters are interested in …" once several respond.
