create table if not exists public.road_usage_records(
 id uuid primary key default gen_random_uuid(),
 source_import_id uuid not null unique references public.transport_excel_imports(id) on delete restrict,
 trip_id uuid references public.transport_trips(id) on delete set null,
 vehicle_id uuid references public.fleet_vehicles(id) on delete set null,
 vehicle_plate_snapshot text,
 company_name text,
 period_month date,
 occurred_at timestamptz,
 post text,
 transport_type text,
 route_name text,
 location text,
 mine text,
 net_tons numeric(14,3),
 base_amount_mnt numeric(18,2),
 tax_amount_mnt numeric(18,2),
 total_amount_mnt numeric(18,2),
 reconciliation_status text not null default 'pending',
 review_status text not null default 'pending',
 created_at timestamptz not null default now()
);
alter table public.road_usage_records enable row level security;
grant select,insert,update,delete on public.road_usage_records to authenticated;
drop policy if exists road_usage_records_admins_manage on public.road_usage_records;
create policy road_usage_records_admins_manage on public.road_usage_records for all to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'))
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
create index if not exists road_usage_records_vehicle_date_idx on public.road_usage_records(vehicle_id,occurred_at);
create index if not exists road_usage_records_period_idx on public.road_usage_records(period_month,review_status);

with raw as(
 select i.id,i.row_data d from public.transport_excel_imports i where i.sheet_name='Зам сүүн'
),
norm as(
 select id,d,
 upper(regexp_replace(trim(coalesce(d->>'ТХ дугаар','')),'[[:space:]‐‑‒–—-]+','','g')) plate_key,
 nullif(trim(d->>'ТХ дугаар'),'') plate,
 nullif(trim(d->>'Компани нэр'),'') company_name,
 nullif(trim(d->>'ПОСТ'),'') period_text,
 nullif(trim(d->>'Огноо'),'') date_text,
 nullif(trim(d->>'ПОСТ'),'') post,
 nullif(trim(d->>'Тээврийн төрөл'),'') transport_type,
 nullif(trim(d->>'Чиглэл'),'') route_name,
 nullif(trim(d->>'Байршил'),'') location,
 nullif(trim(d->>'Уурхай'),'') mine,
 case when regexp_replace(trim(coalesce(d->>'Цэвэр жин','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'Цэвэр жин'),'[, ]','','g')::numeric end net_tons,
 case when regexp_replace(trim(coalesce(d->>'__EMPTY','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'__EMPTY'),'[, ]','','g')::numeric end base_mnt,
 case when regexp_replace(trim(coalesce(d->>'__EMPTY_1','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'__EMPTY_1'),'[, ]','','g')::numeric end tax_mnt,
 case when regexp_replace(trim(coalesce(d->>' Нийт төлбөр ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Нийт төлбөр '),'[, ]','','g')::numeric end total_mnt
 from raw
),
parsed as(
 select *,
 to_timestamp(date_text,'YYYY.MM.DD HH24:MI:SS') as occurred_at,
 case when period_text~'^\d{4}-\d{2}$' then to_date(period_text||'-01','YYYY-MM-DD') end as period_month
 from norm
),
matched as(
 select p.*,v.id as vehicle_id,
  case when count(t.id) over(partition by p.id)=1 then t.id end as trip_id
 from parsed p
 left join public.fleet_vehicles v on upper(regexp_replace(trim(v.plate),'[[:space:]‐‑‒–—-]+','','g'))=p.plate_key
 left join public.transport_trips t
   on upper(regexp_replace(trim(t.vehicle_plate_snapshot),'[[:space:]‐‑‒–—-]+','','g'))=p.plate_key
  and (t.loading_at::date=p.occurred_at::date or t.unloading_at::date=p.occurred_at::date)
)
insert into public.road_usage_records(
 source_import_id,trip_id,vehicle_id,vehicle_plate_snapshot,company_name,period_month,occurred_at,post,
 transport_type,route_name,location,mine,net_tons,base_amount_mnt,tax_amount_mnt,total_amount_mnt,
 reconciliation_status,review_status
)
select id,trip_id,vehicle_id,plate,company_name,period_month,occurred_at,post,transport_type,route_name,
 location,mine,net_tons,base_mnt,tax_mnt,total_mnt,
 case when base_mnt is null or tax_mnt is null or total_mnt is null then 'incomplete'
      when abs(base_mnt+tax_mnt-total_mnt)<=0.02 then 'matched'
      else 'mismatch' end,
 'pending'
from matched on conflict(source_import_id) do nothing;

insert into public.transport_trip_sources(trip_id,source_import_id,source_role,match_method)
select trip_id,source_import_id,'road_record','unique_plate+event_date'
from public.road_usage_records
where trip_id is not null
on conflict(source_import_id) do nothing;
