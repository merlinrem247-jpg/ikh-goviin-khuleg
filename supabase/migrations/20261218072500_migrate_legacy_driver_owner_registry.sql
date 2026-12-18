-- Import only the verified owner and driver directory from the admin snapshot.
-- Vehicle technical detail migration follows after its dedicated localStorage keys are included in backup.
with snapshot as (
  select (state->>'appDb')::jsonb as app_db
  from public.company_app_state
  where id = 'main'
),
owner_source as (
  select distinct
    coalesce(nullif(trim(v->>'owner'), ''), nullif(trim(v->>'source'), '')) as owner_name
  from snapshot s
  cross join lateral jsonb_array_elements(coalesce(s.app_db->'vehicles', '[]'::jsonb)) as x(v)
)
insert into public.fleet_owners (name, notes)
select owner_name, 'Imported from verified company app backup'
from owner_source
where owner_name is not null
on conflict (lower(trim(name))) do update
set updated_at = now();

with snapshot as (
  select (state->>'appDb')::jsonb as app_db
  from public.company_app_state
  where id = 'main'
),
driver_source as (
  select d
  from snapshot s
  cross join lateral jsonb_array_elements(coalesce(s.app_db->'drivers', '[]'::jsonb)) as x(d)
)
insert into public.fleet_drivers
  (driver_username, auth_user_id, full_name, phone, email, reg_number, bank_account, legacy_key, active)
select
  nullif(trim(d->>'user'), ''),
  p.id,
  coalesce(nullif(trim(d->>'name'), ''), 'Нэр тодорхойгүй'),
  nullif(trim(d->>'phone'), ''),
  nullif(lower(trim(d->>'email')), ''),
  nullif(trim(d->>'regNumber'), ''),
  nullif(trim(d->>'bankAccount'), ''),
  'appdb-driver:' || coalesce(nullif(trim(d->>'user'), ''), lower(trim(d->>'name'))),
  true
from driver_source ds
left join public.profiles p on p.driver_username = nullif(trim(ds.d->>'user'), '')
on conflict (legacy_key) do update
set driver_username = excluded.driver_username,
    auth_user_id = coalesce(excluded.auth_user_id, public.fleet_drivers.auth_user_id),
    full_name = excluded.full_name,
    phone = excluded.phone,
    email = excluded.email,
    reg_number = excluded.reg_number,
    bank_account = excluded.bank_account,
    updated_at = now();
