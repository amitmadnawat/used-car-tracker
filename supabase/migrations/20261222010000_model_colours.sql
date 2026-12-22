-- Stock pictures of each watched model in each paint colour (from CarWale's
-- colours page), shown with a "Stock photo" label when a listing has no photo.
alter table public.model_features add column if not exists colours jsonb not null default '[]';
