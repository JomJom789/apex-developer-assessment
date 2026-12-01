-- =============================================================================
-- Apex Command Centre — Supabase Auth profiles + function hardening
-- Run AFTER 20261201000000_init.sql, in BOTH the dev and prod projects.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Profiles: one row per signed-in user, holding the app role.
--    The API reads the role from here (service role); clients cannot change it.
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text,
  role        text not null default 'technician'
              check (role in ('owner', 'dispatcher', 'technician')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists profiles_email_idx on public.profiles (lower(email));

alter table public.profiles enable row level security;

-- A signed-in user may READ their own profile. There are no insert/update/delete
-- policies, so nobody can change a role from the browser (only the API / SQL editor).
drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

revoke insert, update, delete on public.profiles from anon, authenticated;

-- Keep updated_at current.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Create a profile automatically for every new user (email/password or Google).
-- SECURITY DEFINER because auth.users inserts run as the auth service;
-- an empty search_path + schema-qualified names prevent search_path hijacking.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill users that signed up before this migration.
insert into public.profiles (id, email, full_name)
select u.id,
       lower(coalesce(u.email, '')),
       nullif(trim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')), '')
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Harden adjust_part_stock
--    - fixed, empty search_path + schema-qualified table (no search_path hijack)
--    - only the API's service role may execute it (Postgres grants EXECUTE to
--      PUBLIC by default, and Supabase also grants it to anon/authenticated)
-- ---------------------------------------------------------------------------

create or replace function public.adjust_part_stock(p_part_id uuid, p_delta int)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.parts set on_hand = on_hand + p_delta where id = p_part_id;
$$;

revoke execute on function public.adjust_part_stock(uuid, int) from public, anon, authenticated;
grant  execute on function public.adjust_part_stock(uuid, int) to service_role;

-- Trigger-only functions: nobody needs to call them directly.
revoke execute on function public.handle_new_user()  from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;

-- Future functions in public are NOT callable by anon/authenticated unless granted.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Make someone an owner (or set OWNER_EMAILS in backend/.env):
--   update public.profiles set role = 'owner' where email = 'you@example.com';
-- ---------------------------------------------------------------------------
