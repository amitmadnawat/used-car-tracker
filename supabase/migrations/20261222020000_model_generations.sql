-- Stock pictures per model generation, so a 2021 car is shown with a picture
-- of the 2021 model: each generation's dates on sale and its paint colours.
-- Replaces the single list of colours added earlier today.
alter table public.model_features add column if not exists generations jsonb not null default '[]';
alter table public.model_features drop column if exists colours;
