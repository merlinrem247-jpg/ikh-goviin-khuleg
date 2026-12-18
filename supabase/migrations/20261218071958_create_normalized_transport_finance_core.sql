-- Normalized transport and finance core.
-- Existing localStorage data and transport_excel_imports are intentionally preserved.
create table if not exists public.fleet_owners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  bank_account text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists fleet_owners_name_unique
  on public.fleet_owners (lower(trim(name)));

create table if not exists public.fleet_drivers (
  id uuid primary key default gen_random_uuid(),
  driver_username text,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  phone text,
  email text,
  reg_number text,
  bank_account text,
  legacy_key text unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists fleet_drivers_username_unique
  on public.fleet_drivers (driver_username) where driver_username is not null;
create index if not exists fleet_drivers_name_idx on public.fleet_drivers (lower(full_name));

create table if not exists public.fleet_vehicles (
  id uuid primary key default gen_random_uuid(),
  plate text not null,
  owner_id uuid references public.fleet_owners(id) on delete set null,
  owner_name_snapshot text,
  ownership text not null default 'company' check (ownership in ('company','private')),
  source_company text,
  model text,
  trailer_type text,
  chassis text,
  trailer1 text,
  trailer1_chassis text,
  trailer2 text,
  trailer2_chassis text,
  customs_code text,
  c_number text,
  tare_kg numeric(14,2),
  status text not null default 'active',
  legacy_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists fleet_vehicles_plate_unique
  on public.fleet_vehicles (upper(regexp_replace(trim(plate), '[[:space:]‐‑‒–—-]+', '', 'g')));
create index if not exists fleet_vehicles_owner_idx on public.fleet_vehicles(owner_id);

create table if not exists public.transport_trips (
  id uuid primary key default gen_random_uuid(),
  trip_code text,
  legacy_app_id text unique,
  legacy_import_id uuid references public.transport_excel_imports(id) on delete set null,
  owner_id uuid references public.fleet_owners(id) on delete set null,
  primary_vehicle_id uuid references public.fleet_vehicles(id) on delete set null,
  waybill text,
  contract text,
  carrier_name text,
  route_name text,
  transport_mode text not null default 'direct' check (transport_mode in ('direct','transship')),
  accounting_type text,
  coal_type text,
  status text not null default 'registered',
  loading_at timestamptz,
  unloading_at timestamptz,
  loaded_tons numeric(14,3) not null default 0 check (loaded_tons >= 0),
  unloaded_tons numeric(14,3) not null default 0 check (unloaded_tons >= 0),
  loading_rate_cny numeric(16,4),
  gross_yuan numeric(18,2),
  exchange_rate numeric(16,4),
  gross_mnt numeric(18,2),
  shortage_mnt numeric(18,2) not null default 0,
  paperwork_mnt numeric(18,2) not null default 0,
  loading_unloading_mnt numeric(18,2) not null default 0,
  net_income_mnt numeric(18,2),
  transport_fee_mnt numeric(18,2),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists transport_trips_code_unique
  on public.transport_trips(trip_code) where trip_code is not null and trim(trip_code) <> '';
create index if not exists transport_trips_waybill_idx on public.transport_trips(waybill);
create index if not exists transport_trips_status_date_idx on public.transport_trips(status, unloading_at);

create table if not exists public.transport_trip_legs (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.transport_trips(id) on delete cascade,
  sequence_no smallint not null,
  leg_type text not null check (leg_type in ('mine','khad_in','khad_out','port')),
  vehicle_id uuid references public.fleet_vehicles(id) on delete set null,
  vehicle_plate_snapshot text,
  leg_date timestamptz,
  ticket_number text,
  gross_kg numeric(16,2),
  tare_kg numeric(16,2),
  net_kg numeric(16,2),
  loading_scale text,
  unloading_scale text,
  status text not null default 'pending',
  legacy_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_id, sequence_no)
);
create index if not exists transport_trip_legs_vehicle_date_idx
  on public.transport_trip_legs(vehicle_id, leg_date);

create table if not exists public.transport_trip_leg_drivers (
  id uuid primary key default gen_random_uuid(),
  leg_id uuid not null references public.transport_trip_legs(id) on delete cascade,
  driver_id uuid not null references public.fleet_drivers(id) on delete restrict,
  share_ratio numeric(8,6) not null default 1 check (share_ratio > 0 and share_ratio <= 1),
  created_at timestamptz not null default now(),
  unique (leg_id, driver_id)
);
create index if not exists transport_trip_leg_drivers_driver_idx
  on public.transport_trip_leg_drivers(driver_id);

create table if not exists public.fuel_transactions (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null,
  vehicle_id uuid references public.fleet_vehicles(id) on delete set null,
  driver_id uuid references public.fleet_drivers(id) on delete set null,
  trip_id uuid references public.transport_trips(id) on delete set null,
  station text,
  fuel_type text,
  litres numeric(14,3) not null check (litres > 0),
  unit_price_mnt numeric(16,4) not null check (unit_price_mnt >= 0),
  total_mnt numeric(18,2) generated always as (round(litres * unit_price_mnt, 2)) stored,
  source_type text not null default 'manual' check (source_type in ('manual','excel','legacy_import')),
  source_sheet text,
  source_import_id uuid references public.transport_excel_imports(id) on delete set null,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists fuel_transactions_vehicle_date_idx
  on public.fuel_transactions(vehicle_id, occurred_at);
create index if not exists fuel_transactions_driver_date_idx
  on public.fuel_transactions(driver_id, occurred_at);

create table if not exists public.financial_adjustments (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('per_trip','monthly','one_off')),
  category text not null,
  trip_id uuid references public.transport_trips(id) on delete cascade,
  owner_id uuid references public.fleet_owners(id) on delete set null,
  vehicle_id uuid references public.fleet_vehicles(id) on delete set null,
  driver_id uuid references public.fleet_drivers(id) on delete set null,
  period_month date,
  amount numeric(18,2) not null check (amount >= 0),
  currency text not null default 'MNT' check (currency in ('MNT','CNY')),
  exchange_rate numeric(16,4),
  description text,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected','paid')),
  source_type text not null default 'manual' check (source_type in ('manual','excel','legacy_import')),
  source_import_id uuid references public.transport_excel_imports(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (scope = 'per_trip' and trip_id is not null)
    or (scope = 'monthly' and period_month is not null)
    or scope = 'one_off'
  )
);
create index if not exists financial_adjustments_trip_idx on public.financial_adjustments(trip_id);
create index if not exists financial_adjustments_month_owner_idx
  on public.financial_adjustments(period_month, owner_id, vehicle_id);
create index if not exists financial_adjustments_driver_month_idx
  on public.financial_adjustments(driver_id, period_month);

create table if not exists public.payroll_periods (
  id uuid primary key default gen_random_uuid(),
  period_month date not null unique check (extract(day from period_month) = 1),
  status text not null default 'draft' check (status in ('draft','approved','paid','locked')),
  currency text not null default 'MNT' check (currency = 'MNT'),
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payroll_items (
  id uuid primary key default gen_random_uuid(),
  payroll_period_id uuid not null references public.payroll_periods(id) on delete cascade,
  driver_id uuid not null references public.fleet_drivers(id) on delete restrict,
  trip_income_mnt numeric(18,2) not null default 0,
  advances_mnt numeric(18,2) not null default 0,
  fuel_deduction_mnt numeric(18,2) not null default 0,
  other_deductions_mnt numeric(18,2) not null default 0,
  gross_pay_mnt numeric(18,2) not null default 0,
  net_pay_mnt numeric(18,2) not null default 0,
  calculation_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (payroll_period_id, driver_id)
);

do $$
declare t text;
begin
  foreach t in array array[
    'fleet_owners','fleet_drivers','fleet_vehicles','transport_trips',
    'transport_trip_legs','transport_trip_leg_drivers','fuel_transactions',
    'financial_adjustments','payroll_periods','payroll_items'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = ''admin'')) with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = ''admin''))',
      t || '_admins_manage', t
    );
  end loop;
end $$;
