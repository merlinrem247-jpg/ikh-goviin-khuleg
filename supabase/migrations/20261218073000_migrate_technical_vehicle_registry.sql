-- Import the verified 72-vehicle technical registry snapshot.
-- Preserve source company and owner mapping; do not guess company/private classification.
alter table public.fleet_vehicles
  drop constraint if exists fleet_vehicles_ownership_check;
alter table public.fleet_vehicles
  alter column ownership set default 'unknown';
alter table public.fleet_vehicles
  add constraint fleet_vehicles_ownership_check
  check (ownership in ('company','private','partner','unknown'));

with snapshot as (
  select (state->'technicalRegister'->>'ikhgoviin-technical-vehicles-cache-v1')::jsonb as vehicles
  from public.company_app_state
  where id = 'main'
),
source_rows as (
  select x.v
  from snapshot s
  cross join lateral jsonb_array_elements(coalesce(s.vehicles,'[]'::jsonb)) x(v)
),
normalized as (
  select
    nullif(trim(v->>'plate'),'') as plate,
    nullif(trim(v->>'owner'),'') as owner_name,
    nullif(trim(v->>'source'),'') as source_company,
    nullif(trim(v->>'trailerType'),'') as trailer_type,
    nullif(trim(v->>'chassis'),'') as chassis,
    nullif(trim(v->>'trailer1'),'') as trailer1,
    nullif(trim(v->>'trailer1Chassis'),'') as trailer1_chassis,
    nullif(trim(v->>'trailer2'),'') as trailer2,
    nullif(trim(v->>'trailer2Chassis'),'') as trailer2_chassis,
    nullif(trim(v->>'customsCode'),'') as customs_code,
    nullif(trim(v->>'cNumber'),'') as c_number,
    nullif(v->>'tareKg','')::numeric as tare_kg,
    coalesce(nullif(trim(v->>'id'),''),'technical-seed:'||coalesce(nullif(trim(v->>'source'),''),'unknown')||':'||coalesce(nullif(trim(v->>'plate'),''),'no-plate')) as legacy_key,
    coalesce(nullif(trim(v->>'status'),''),'Бүртгэлтэй') as vehicle_status
  from source_rows
  where nullif(trim(v->>'plate'),'') is not null
)
insert into public.fleet_vehicles
  (plate, owner_id, owner_name_snapshot, ownership, source_company, trailer_type,
   chassis, trailer1, trailer1_chassis, trailer2, trailer2_chassis,
   customs_code, c_number, tare_kg, status, legacy_key)
select
  n.plate,
  o.id,
  n.owner_name,
  'unknown',
  n.source_company,
  n.trailer_type,
  n.chassis,
  n.trailer1,
  n.trailer1_chassis,
  n.trailer2,
  n.trailer2_chassis,
  n.customs_code,
  n.c_number,
  n.tare_kg,
  n.vehicle_status,
  n.legacy_key
from normalized n
left join public.fleet_owners o
  on lower(trim(o.name)) = lower(trim(coalesce(n.owner_name,n.source_company)))
on conflict do nothing;
