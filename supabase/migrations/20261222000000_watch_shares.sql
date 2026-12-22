-- Sharing a watch with someone else.
--
-- The owner creates a share link for one of their watches (one link per
-- watch, so the link stays the same). Anyone signed in who opens the link
-- can preview the watch and add a copy of it to their own account: the same
-- filters, prices and current results. The copy is theirs from then on;
-- later changes on either side don't affect the other.
--
-- Listings and price history are already readable by every signed-in user,
-- so only the watch settings and its flags (results) need copying.

create table public.watch_shares (
  code       text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  watch_id   uuid not null unique references public.watches (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.watch_shares enable row level security;

create policy "Manage shares of own watches" on public.watch_shares
  for all to authenticated
  using (created_by = auth.uid())
  with check (
    created_by = auth.uid()
    and exists (select 1 from public.watches w where w.id = watch_id and w.user_id = auth.uid())
  );

grant select, insert, delete on public.watch_shares to authenticated;
grant all on public.watch_shares to service_role;

-- What a share link holds, for the "Add this watch?" screen. Shows the
-- watch settings, the sharer's first name and how many cars it has found.
create or replace function public.preview_shared_watch(share_code text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'watch', to_jsonb(w) - 'id' - 'user_id' - 'last_checked_at' - 'created_at',
    'shared_by', split_part(coalesce(p.name, ''), ' ', 1),
    'results', (select count(*) from public.flags f where f.watch_id = w.id),
    'own', w.user_id = auth.uid()
  )
  from public.watch_shares s
  join public.watches w on w.id = s.watch_id
  left join public.profiles p on p.id = w.user_id
  where s.code = share_code and auth.uid() is not null
$$;

-- Add a copy of a shared watch, with its results, to the signed-in person.
-- Copied results count as already alerted at today's price, so the new owner
-- is alerted for new cars and further price drops, not for what they can
-- already see. Returns the new watch's id.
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
    price_min, price_max, alert_price, close_band_pct, last_checked_at
  ) values (
    auth.uid(), src.name, true, src.priority, src.city, src.make, src.model, src.variants, src.year_from, src.year_to,
    src.fuels, src.transmissions, src.body_types, src.km_max, src.owners_max, src.seller_types, src.colours, src.must_have,
    src.price_min, src.price_max, src.alert_price, src.close_band_pct, src.last_checked_at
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

revoke all on function public.preview_shared_watch(text) from public, anon;
revoke all on function public.import_shared_watch(text) from public, anon;
grant execute on function public.preview_shared_watch(text) to authenticated;
grant execute on function public.import_shared_watch(text) to authenticated;
