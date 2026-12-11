-- Used Car Tracker database schema.
--
-- Who can see what (row level security):
--   profiles, watches   each person sees and edits only their own rows
--   listings, prices,   any signed-in person can read; only the tracker
--   flags (own watches) writes, using the secret key (service_role), which bypasses RLS
--   source_runs         tracker only (health of each site reader)

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  name             text not null default '',
  whatsapp         text not null default '',      -- E.164, e.g. +9198xxxxxxxx
  whatsapp_consent boolean not null default false, -- ticked "send me alerts"
  callmebot_key    text not null default '',      -- from the one-time CallMeBot activation
  created_at       timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Read own profile" on public.profiles
  for select using (auth.uid() = id);
create policy "Create own profile" on public.profiles
  for insert with check (auth.uid() = id);
create policy "Update own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- When someone signs up, create their profile from the name and WhatsApp
-- number they entered on the sign-up form.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, whatsapp)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    coalesce(new.raw_user_meta_data ->> 'whatsapp', '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Watches: saved searches
-- ---------------------------------------------------------------------------

create table public.watches (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  name            text not null default '',
  active          boolean not null default true,
  priority        text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  city            text not null default 'Bangalore',
  make            text not null,
  model           text not null,
  variants        text[] not null default '{}',
  year_from       int not null,
  year_to         int not null,
  fuels           text[] not null default '{}',
  transmissions   text[] not null default '{}',
  body_types      text[] not null default '{}',
  km_max          int,
  owners_max      int,
  seller_types    text[] not null default '{}',
  colours         text[] not null default '{}',
  must_have       text[] not null default '{}',
  price_min       int not null,
  price_max       int not null,
  alert_price     int not null,
  close_band_pct  numeric not null default 5,
  last_checked_at timestamptz,
  created_at      timestamptz not null default now(),
  check (year_from <= year_to),
  check (price_min <= alert_price and alert_price <= price_max)
);

create index watches_user_idx on public.watches (user_id);

alter table public.watches enable row level security;

create policy "Manage own watches" on public.watches
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Listings and their price history (shared by everyone's watches)
-- ---------------------------------------------------------------------------

create table public.listings (
  id             text primary key,                 -- "<source>:<source_id>"
  source         text not null,
  source_id      text not null,
  url            text not null,
  make           text not null,
  model          text not null,
  variant        text,
  year           int,
  price          int,
  original_price int,
  km             int,
  fuel           text,
  transmission   text not null default 'AT_UNKNOWN',
  owners         int,
  city           text,
  area           text,
  seller_type    text,
  seller_name    text,
  status         text not null default 'available'
                 check (status in ('available', 'reserved', 'sold', 'removed')),
  body_type      text,
  colour         text,
  reg_series     text,
  image_url      text,
  market_price   int,
  new_price      int,
  features       text[] not null default '{}',
  extra          jsonb not null default '{}',
  duplicate_of   text references public.listings (id),
  first_seen     timestamptz not null default now(),
  last_seen      timestamptz not null default now(),
  missing_runs   int not null default 0           -- consecutive checks it was absent
);

create index listings_model_idx on public.listings (make, model, city);

create table public.listing_prices (
  id         bigint generated always as identity primary key,
  listing_id text not null references public.listings (id) on delete cascade,
  price      int not null,
  seen_at    timestamptz not null default now(),
  origin     text not null default 'live' check (origin in ('live', 'imported'))
);

create index listing_prices_listing_idx on public.listing_prices (listing_id, seen_at);

create table public.listing_status (
  id         bigint generated always as identity primary key,
  listing_id text not null references public.listings (id) on delete cascade,
  status     text not null,
  seen_at    timestamptz not null default now()
);

alter table public.listings enable row level security;
alter table public.listing_prices enable row level security;
alter table public.listing_status enable row level security;

create policy "Signed-in users read listings" on public.listings
  for select to authenticated using (true);
create policy "Signed-in users read prices" on public.listing_prices
  for select to authenticated using (true);
create policy "Signed-in users read status" on public.listing_status
  for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Flags: a listing that matched a watch, and when its owner was alerted
-- ---------------------------------------------------------------------------

create table public.flags (
  id               bigint generated always as identity primary key,
  watch_id         uuid not null references public.watches (id) on delete cascade,
  listing_id       text not null references public.listings (id) on delete cascade,
  kind             text not null check (kind in ('in_range', 'close')),
  reasons          text[] not null default '{}',
  score            int not null default 50,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  notified_at      timestamptz,
  last_alert_price int,                            -- price in the last WhatsApp alert
  unique (watch_id, listing_id)
);

alter table public.flags enable row level security;

create policy "Read flags on own watches" on public.flags
  for select using (
    exists (select 1 from public.watches w where w.id = watch_id and w.user_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- Reader health: one row per site per run (used by checks and self-repair)
-- ---------------------------------------------------------------------------

create table public.source_runs (
  id          bigint generated always as identity primary key,
  source      text not null,
  page_url    text not null,
  started_at  timestamptz not null default now(),
  ok          boolean not null,
  listings    int not null default 0,
  problems    text[] not null default '{}',
  quarantined boolean not null default false
);

create index source_runs_source_idx on public.source_runs (source, started_at desc);

alter table public.source_runs enable row level security;
-- No policies: only the tracker (service role) reads or writes this table.

-- ---------------------------------------------------------------------------
-- Data API access. Whether or not the project exposes new tables
-- automatically, start from nothing and grant exactly what each role needs. Row level security (above) still
-- decides which rows each signed-in person can see. Visitors who are not
-- signed in (anon) get nothing.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant usage on schema public to authenticated, service_role;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.watches to authenticated;
grant select on public.listings, public.listing_prices, public.listing_status, public.flags to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
