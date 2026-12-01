-- Apex Command Centre — initial schema
-- Run with the Supabase CLI (`supabase db push`) or paste into the SQL editor.
-- The API connects with the service-role key, so RLS is enabled with no public
-- policies: the browser never talks to these tables directly.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------

create table if not exists customers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  contact_name  text not null,
  phone         text not null,
  email         text not null
);

create table if not exists units (
  id           uuid primary key default gen_random_uuid(),
  unit_number  text not null unique,
  type         text not null check (type in ('dry_van','reefer_trailer','rail_reefer','flatbed')),
  customer_id  uuid not null references customers(id),
  make         text not null,
  model        text not null,
  year         int  not null,
  vin          text not null
);

create table if not exists service_providers (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  city               text not null,
  region             text not null,
  services           text[] not null default '{}',
  phone              text not null,
  rating             numeric(2,1) not null default 0,
  avg_response_mins  int not null default 60
);

create table if not exists parts (
  id             uuid primary key default gen_random_uuid(),
  part_number    text not null unique,
  description    text not null,
  category       text not null,
  unit_price     numeric(10,2) not null check (unit_price >= 0),
  on_hand        int not null default 0,
  reorder_point  int not null default 0
);

-- ---------------------------------------------------------------------------
-- Document numbers (human-friendly, gap-tolerant)
-- ---------------------------------------------------------------------------

create sequence if not exists incident_number_seq start 1041;
create sequence if not exists work_order_number_seq start 2301;

-- ---------------------------------------------------------------------------
-- Apex Shop
-- ---------------------------------------------------------------------------

create table if not exists work_orders (
  id             uuid primary key default gen_random_uuid(),
  number         text not null unique default ('WO-' || nextval('work_order_number_seq')),
  unit_id        uuid not null references units(id),
  customer_id    uuid not null references customers(id),
  source         text not null check (source in ('walk_in','otr','rail')),
  incident_id    uuid,
  rail_alert_id  uuid,
  complaint      text not null,
  priority       text not null check (priority in ('low','medium','high','critical')),
  status         text not null check (status in ('open','in_progress','waiting_parts','completed','invoiced')),
  technician     text,
  bay            text,
  labor_hours    numeric(6,2) not null default 0 check (labor_hours >= 0),
  labor_rate     numeric(8,2) not null default 145 check (labor_rate >= 0),
  priority_rank  int generated always as (
                   case priority when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end
                 ) stored,
  expected_at    timestamptz,
  checked_in_at  timestamptz,
  created_by     text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists work_orders_unit_idx on work_orders(unit_id);
create index if not exists work_orders_status_idx on work_orders(status);

-- Part items live in their own table (linked by work_order_id) so they can be
-- edited independently of, and concurrently with, the work order details.
create table if not exists work_order_parts (
  id             uuid primary key default gen_random_uuid(),
  work_order_id  uuid not null references work_orders(id) on delete cascade,
  part_id        uuid references parts(id) on delete restrict,
  part_number    text,
  description    text not null,
  quantity       numeric(10,2) not null check (quantity > 0),
  unit_price     numeric(10,2) not null check (unit_price >= 0),
  added_by       text not null,
  created_at     timestamptz not null default now()
);
create index if not exists work_order_parts_wo_idx on work_order_parts(work_order_id);

-- ---------------------------------------------------------------------------
-- Apex OTR
-- ---------------------------------------------------------------------------

create table if not exists incidents (
  id             uuid primary key default gen_random_uuid(),
  number         text not null unique default ('OTR-' || nextval('incident_number_seq')),
  unit_id        uuid not null references units(id),
  customer_id    uuid not null references customers(id),
  driver_name    text not null,
  driver_phone   text not null,
  location       text not null,
  issue_type     text not null,
  description    text not null,
  priority       text not null check (priority in ('low','medium','high','critical')),
  status         text not null check (status in ('new','dispatched','en_route','on_site','resolved','sent_to_shop','cancelled')),
  priority_rank  int generated always as (
                   case priority when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end
                 ) stored,
  source         text not null check (source in ('phone','portal','rail_alert')),
  provider_id    uuid references service_providers(id),
  eta_at         timestamptz,
  work_order_id  uuid references work_orders(id) on delete set null,
  rail_alert_id  uuid,
  created_by     text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists incidents_unit_idx on incidents(unit_id);
create index if not exists incidents_status_idx on incidents(status);
create index if not exists work_orders_created_idx on work_orders(created_at desc);
create index if not exists incidents_created_idx on incidents(created_at desc);

alter table work_orders
  drop constraint if exists work_orders_incident_fk,
  add constraint work_orders_incident_fk foreign key (incident_id) references incidents(id) on delete set null;

create table if not exists incident_events (
  id           uuid primary key default gen_random_uuid(),
  incident_id  uuid not null references incidents(id) on delete cascade,
  type         text not null check (type in ('created','status_change','provider_assigned','note','converted')),
  message      text not null,
  actor        text not null,
  at           timestamptz not null default now()
);
create index if not exists incident_events_incident_idx on incident_events(incident_id, at);

-- ---------------------------------------------------------------------------
-- Apex Rail (telemetry is simulated in the prototype)
-- ---------------------------------------------------------------------------

create table if not exists rail_alerts (
  id               uuid primary key default gen_random_uuid(),
  unit_id          uuid not null references units(id),
  type             text not null check (type in ('temp_deviation','low_fuel','low_battery','unit_alarm','comms_lost')),
  severity         text not null check (severity in ('low','medium','high','critical')),
  message          text not null,
  status           text not null check (status in ('open','acknowledged','resolved')),
  acknowledged_by  text,
  work_order_id    uuid references work_orders(id) on delete set null,
  incident_id      uuid references incidents(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists rail_readings (
  id            bigserial primary key,
  unit_id       uuid not null references units(id),
  at            timestamptz not null,
  setpoint_c    numeric(5,1) not null,
  return_air_c  numeric(5,1) not null,
  fuel_pct      int not null,
  battery_v     numeric(5,2) not null,
  mode          text not null check (mode in ('running','defrost','off','alarm')),
  location      text not null
);
create index if not exists rail_readings_unit_at_idx on rail_readings(unit_id, at desc);

-- ---------------------------------------------------------------------------
-- Cross-app activity feed
-- ---------------------------------------------------------------------------

create table if not exists activity (
  id           uuid primary key default gen_random_uuid(),
  app          text not null check (app in ('shop','rail','otr','ai','platform')),
  entity_type  text not null check (entity_type in ('incident','work_order','rail_alert','unit')),
  entity_id    uuid not null,
  unit_id      uuid references units(id) on delete set null,
  message      text not null,
  actor        text not null,
  at           timestamptz not null default now()
);
create index if not exists activity_at_idx on activity(at desc);
create index if not exists activity_unit_idx on activity(unit_id, at desc);

-- ---------------------------------------------------------------------------
-- Atomic stock adjustment (avoids read-modify-write races)
-- ---------------------------------------------------------------------------

create or replace function adjust_part_stock(p_part_id uuid, p_delta int)
returns void
language sql
as $$
  update parts set on_hand = on_hand + p_delta where id = p_part_id;
$$;

-- ---------------------------------------------------------------------------
-- Row level security: deny-by-default for anon/authenticated roles.
-- The Express API uses the service-role key, which bypasses RLS.
-- ---------------------------------------------------------------------------

alter table customers          enable row level security;
alter table units              enable row level security;
alter table service_providers  enable row level security;
alter table parts              enable row level security;
alter table work_orders        enable row level security;
alter table work_order_parts   enable row level security;
alter table incidents          enable row level security;
alter table incident_events    enable row level security;
alter table rail_alerts        enable row level security;
alter table rail_readings      enable row level security;
alter table activity           enable row level security;
