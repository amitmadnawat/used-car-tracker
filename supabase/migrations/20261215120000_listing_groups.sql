-- Copies of the same car (on two sites, or relisted on one) share a group:
-- the id of the copy seen first. Null when the car is listed only once.
alter table public.listings add column if not exists group_id text;
create index if not exists listings_group_id_idx on public.listings (group_id) where group_id is not null;
