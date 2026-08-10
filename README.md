# Restaurant Deals — Scraper + Sync System

Automated weekly pipeline that scrapes **113 restaurant websites**, extracts
deals with **Claude AI**, scores/validates them in **TypeScript**, and keeps a
**Supabase** database in sync (insert / update / remove). Runs every Monday via
**GitHub Actions**.

```
seeds → upsert restaurants → scrape (Playwright) → extract (Claude AI)
      → validate + score (TypeScript) → two-way sync (Supabase) → logs + report
```

## Project layout

```
src/
  config/env.ts        # validated env/config (single source of truth)
  scraper/
    restaurants.ts     # ← the 113 restaurant URLs go here
    index.ts           # Playwright scraping (returns clean page text)
  extractor/index.ts   # Claude AI → structured deals (Zod schema)
  scoring/
    validate.ts        # normalize + drop junk/expired
    score.ts           # 0-100 deal score
    scoring.test.ts    # vitest unit tests
  sync/index.ts        # two-way Supabase sync (insert/update/remove)
  reports/index.ts     # scrape_runs bookkeeping + Markdown/JSON report
  lib/                 # hash + concurrency helpers
  db/client.ts         # Supabase service-role client
  types/index.ts       # shared domain types
  pipeline.ts          # orchestrator (entry point)
supabase/
  migrations/0001_initial_schema.sql   # tables: restaurants, deals, scrape_runs, scrape_errors
  functions/get-deals/index.ts         # Edge Function: public read API
.github/workflows/weekly-scrape.yml    # Monday cron automation
```

## Setup

1. **Install dependencies**
   ```bash
   npm install
   npm run playwright:install   # downloads headless Chromium
   ```

2. **Configure secrets** — copy `.env.example` to `.env` and fill in:
   - `ANTHROPIC_API_KEY` — from <https://console.anthropic.com/>
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` — Supabase → Project Settings → API

3. **Create the database schema** — run the migration against your Supabase project:
   - Easiest: paste `supabase/migrations/0001_initial_schema.sql` into the Supabase **SQL Editor** and run it.
   - Or with the Supabase CLI: `supabase db push`.

4. **Add the restaurants** — edit `src/scraper/restaurants.ts` and replace the
   placeholder entries with the real 113 `{ name, url }` records. Point each
   `url` directly at the page that lists deals when possible.

## Running

```bash
npm run scrape          # full run: scrape → extract → sync → report
npm run scrape:dry      # dry run: computes everything, writes NOTHING to Supabase
npm run scrape:one -- acme   # only restaurants matching "acme" (great for testing)
npm test                # unit tests (scoring/validation)
npm run typecheck       # tsc --noEmit
```

Each run writes a summary to `reports/latest.md` + `reports/latest.json` and a
row in the `scrape_runs` table; per-site failures land in `scrape_errors`.

## Weekly automation (GitHub Actions)

`.github/workflows/weekly-scrape.yml` runs every **Monday 06:00 UTC** and on
manual dispatch. Add these **repository secrets** (Settings → Secrets and
variables → Actions):

| Secret | Value |
| --- | --- |
| `ANTHROPIC_API_KEY` | your Claude API key |
| `SUPABASE_URL` | your project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | service-role key |

Optionally set an `ANTHROPIC_MODEL` repository **variable** to override the model.
The workflow uploads `reports/` as a build artifact.

## Edge Function

`supabase/functions/get-deals/` is a public read API over active deals:

```bash
supabase functions deploy get-deals
# GET /functions/v1/get-deals?minScore=50&limit=20
```

## How the two-way sync works

`content_hash` (a stable hash of a deal's meaningful fields) drives the diff per
restaurant:

- incoming hash **not** in DB → **insert**
- incoming hash **already** in DB → **update** (refresh score, mark active, bump `last_seen_at`)
- DB deal **not** in the incoming set → **remove** (soft delete → `status = 'removed'`)

Set `HARD_DELETE = true` in `src/sync/index.ts` if you want real row deletes
instead of soft removal.

## Notes & next steps

- **API keys / restaurant list not committed** — the repo ships with
  placeholders (`.env.example`, placeholder seeds). Nothing runs against real
  services until you add them.
- For sites where deals live behind a "Deals/Offers" link, extend `scrapeOne()`
  in `src/scraper/index.ts` to click through before capturing text.
- Tune extraction cost/quality via `ANTHROPIC_MODEL` and the `effort` setting in
  `src/extractor/index.ts`; tune what's kept via `MIN_DEAL_SCORE`.
