-- Car pages and trim features
--
-- * listings.images / details / checked_at: what a car's own page showed the
--   last time it was opened (all photos, features, a few facts).
-- * model_features: features of every current version of a watched model,
--   used by the website to compare a trim with the ones around it.

alter table public.listings
  add column images     text[] not null default '{}',
  add column details    jsonb  not null default '{}',
  add column checked_at timestamptz;

create table public.model_features (
  make       text not null,
  model      text not null,
  versions   jsonb not null default '[]',
  fetched_at timestamptz not null default now(),
  primary key (make, model)
);

alter table public.model_features enable row level security;

create policy "Signed-in users read model features" on public.model_features
  for select to authenticated using (true);

-- The Data API exposes new tables automatically; keep access explicit.
revoke all on public.model_features from anon, authenticated;
grant select on public.model_features to authenticated;
grant all on public.model_features to service_role;
