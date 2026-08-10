-- ============================================================================
-- Restaurant Deals — initial schema
-- Apply with:  supabase db push   (or paste into the Supabase SQL editor)
-- ============================================================================

-- Needed for gen_random_uuid()
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- restaurants: the 113 sources we scrape
-- ---------------------------------------------------------------------------
create table if not exists public.restaurants (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  url             text not null unique,
  active          boolean not null default true,
  last_scraped_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- deals: extracted, scored offers. One row per (restaurant, content_hash).
-- content_hash lets us detect "same deal, unchanged" vs "changed" cheaply.
-- ---------------------------------------------------------------------------
create table if not exists public.deals (
  id               uuid primary key default gen_random_uuid(),
  restaurant_id    uuid not null references public.restaurants(id) on delete cascade,

  title            text not null,
  description      text,
  deal_type        text not null default 'other',
  price            numeric(10,2),
  original_price   numeric(10,2),
  discount_percent numeric(5,2),
  days_of_week     text[] not null default '{}',
  valid_from       date,
  valid_until      date,
  terms            text,

  score            numeric(5,2) not null default 0,
  source_url       text not null,
  content_hash     text not null,

  -- 'active' = currently seen on site, 'removed' = gone since last run,
  -- 'expired' = past valid_until.
  status           text not null default 'active',

  first_seen_at    timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  -- A given restaurant can't have two identical deals.
  unique (restaurant_id, content_hash)
);

create index if not exists deals_restaurant_idx on public.deals (restaurant_id);
create index if not exists deals_status_idx     on public.deals (status);
create index if not exists deals_score_idx       on public.deals (score desc);

-- ---------------------------------------------------------------------------
-- scrape_runs: one row per pipeline execution (the "report" summary).
-- ---------------------------------------------------------------------------
create table if not exists public.scrape_runs (
  id                   uuid primary key default gen_random_uuid(),
  started_at           timestamptz not null default now(),
  finished_at          timestamptz,
  status               text not null default 'running', -- running | success | partial | failed
  trigger              text not null default 'manual',  -- manual | schedule
  restaurants_total    int not null default 0,
  restaurants_scraped  int not null default 0,
  restaurants_failed   int not null default 0,
  deals_found          int not null default 0,
  deals_inserted       int not null default 0,
  deals_updated        int not null default 0,
  deals_removed        int not null default 0,
  created_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- scrape_errors: per-restaurant failures within a run (for debugging).
-- ---------------------------------------------------------------------------
create table if not exists public.scrape_errors (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid references public.scrape_runs(id) on delete cascade,
  restaurant_id uuid references public.restaurants(id) on delete set null,
  stage         text not null,   -- scrape | extract | validate | sync
  message       text not null,
  created_at    timestamptz not null default now()
);

create index if not exists scrape_errors_run_idx on public.scrape_errors (run_id);

-- ---------------------------------------------------------------------------
-- updated_at auto-touch trigger
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_restaurants_touch on public.restaurants;
create trigger trg_restaurants_touch before update on public.restaurants
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_deals_touch on public.deals;
create trigger trg_deals_touch before update on public.deals
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- The pipeline uses the service-role key (bypasses RLS). If you later expose
-- deals to a public/anon client, add a read-only policy like the commented one.
-- ---------------------------------------------------------------------------
alter table public.restaurants   enable row level security;
alter table public.deals         enable row level security;
alter table public.scrape_runs   enable row level security;
alter table public.scrape_errors enable row level security;

-- Example public read policy for active deals (uncomment when needed):
-- create policy "public can read active deals"
--   on public.deals for select
--   to anon
--   using (status = 'active');
