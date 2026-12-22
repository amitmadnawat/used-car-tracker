-- A watch can also cover the nearby cities of its city (e.g. Ranchi with
-- Jamshedpur, Bokaro and Dhanbad). The list of nearby cities lives in the
-- code (tracker/cities.py and web/src/lib/cities.ts).
alter table public.watches add column if not exists include_nearby boolean not null default true;

-- Shared watches keep the setting when copied.
create or replace function public.import_shared_watch(share_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  src public.watches;
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to add a shared watch';
  end if;

  select w.* into src
  from public.watch_shares s
  join public.watches w on w.id = s.watch_id
  where s.code = share_code;
  if not found then
    raise exception 'This share link no longer works';
  end if;

  insert into public.watches (
    user_id, name, active, priority, city, make, model, variants, year_from, year_to,
    fuels, transmissions, body_types, km_max, owners_max, seller_types, colours, must_have,
    price_min, price_max, alert_price, close_band_pct, last_checked_at, include_nearby
  ) values (
    auth.uid(), src.name, true, src.priority, src.city, src.make, src.model, src.variants, src.year_from, src.year_to,
    src.fuels, src.transmissions, src.body_types, src.km_max, src.owners_max, src.seller_types, src.colours, src.must_have,
    src.price_min, src.price_max, src.alert_price, src.close_band_pct, src.last_checked_at, src.include_nearby
  )
  returning id into new_id;

  insert into public.flags (watch_id, listing_id, kind, reasons, score, notified_at, last_alert_price)
  select new_id, f.listing_id, f.kind, f.reasons, f.score, now(), l.price
  from public.flags f
  join public.listings l on l.id = f.listing_id
  where f.watch_id = src.id;

  return new_id;
end;
$$;
