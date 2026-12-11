-- Alerts move from WhatsApp to email and Telegram.
--
--   alert_email        where email alerts go (defaults to the sign-in email)
--   email_alerts       person has opted in to email alerts
--   telegram_chat_id   set by the tracker once the person starts the bot
--   telegram_link_code random code in the bot link, used to match the chat
--                      to this profile; never shown to other people
--   telegram_alerts    person has opted in to Telegram alerts

alter table public.profiles
  add column alert_email text not null default '',
  add column email_alerts boolean not null default true,
  add column telegram_chat_id text,
  add column telegram_link_code text not null default replace(gen_random_uuid()::text, '-', ''),
  add column telegram_alerts boolean not null default true;

alter table public.profiles
  drop column whatsapp,
  drop column whatsapp_consent,
  drop column callmebot_key;

create unique index profiles_telegram_link_code_idx on public.profiles (telegram_link_code);

-- Existing profiles: send email alerts to the sign-in address.
update public.profiles p
set alert_email = u.email
from auth.users u
where u.id = p.id and p.alert_email = '';

-- New sign-ups: profile from the sign-up form, alerts to the sign-in email.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, alert_email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    coalesce(new.email, '')
  );
  return new;
end;
$$;

-- Signed-in people may edit their own name and alert settings, but not the
-- Telegram chat id or link code, which only the tracker sets.
revoke update on public.profiles from authenticated;
grant update (name, alert_email, email_alerts, telegram_alerts) on public.profiles to authenticated;
