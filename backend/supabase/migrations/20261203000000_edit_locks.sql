-- =============================================================================
-- Apex Command Centre — live edit locks
-- Run AFTER the earlier migrations, in BOTH the dev and prod projects.
--
-- One row per item that someone is editing right now. The API writes it when
-- an edit starts, extends expires_at on each heartbeat, and deletes it when the
-- editor saves, cancels, disconnects, or the lock expires. Rows left behind by a
-- server restart are cleared when the API starts.
-- =============================================================================

create table if not exists public.edit_locks (
  resource    text not null check (resource in ('work_order', 'incident', 'part', 'unit', 'customer')),
  entity_id   text not null,
  scope       text not null default 'details' check (scope in ('details', 'parts')),
  client_id   text not null,
  user_id     uuid references auth.users (id) on delete cascade,
  user_name   text not null,
  role        text not null check (role in ('owner', 'dispatcher', 'technician')),
  acquired_at timestamptz not null default now(),
  expires_at  timestamptz not null,
  primary key (resource, entity_id, scope),
  constraint edit_locks_parts_scope check (scope = 'details' or resource = 'work_order')
);

create index if not exists edit_locks_expires_idx on public.edit_locks (expires_at);

-- Only the API (service role) reads or writes locks; browsers get live lock
-- updates over the authenticated Socket.io connection instead.
alter table public.edit_locks enable row level security;
revoke all on public.edit_locks from anon, authenticated;
