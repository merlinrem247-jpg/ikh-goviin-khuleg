alter table public.transport_trips
 add column if not exists vehicle_plate_snapshot text,
 add column if not exists owner_name_snapshot text,
 add column if not exists source_trip_number text,
 add column if not exists accounting_period date,
 add column if not exists loading_scale text,
 add column if not exists shortage_cny numeric(18,2),
 add column if not exists paperwork_cny numeric(18,2),
 add column if not exists loading_unloading_cny numeric(18,2),
 add column if not exists net_income_cny numeric(18,2),
 add column if not exists owner_payout_mnt numeric(18,2),
 add column if not exists calculation_check text not null default 'needs_review';
alter table public.transport_trips alter column loaded_tons drop not null, alter column loaded_tons drop default, alter column unloaded_tons drop not null, alter column unloaded_tons drop default;
create unique index if not exists transport_trips_legacy_import_id_uidx on public.transport_trips(legacy_import_id) where legacy_import_id is not null;
create index if not exists transport_trips_vehicle_date_idx on public.transport_trips(primary_vehicle_id,loading_at);
create table if not exists public.transport_trip_sources (
 id uuid primary key default gen_random_uuid(),
 trip_id uuid not null references public.transport_trips(id) on delete cascade,
 source_import_id uuid not null unique references public.transport_excel_imports(id) on delete restrict,
 source_role text not null check(source_role in('primary_trip','financial_detail','road_record','other')),
 match_method text,
 created_at timestamptz not null default now()
);
alter table public.transport_trip_sources enable row level security;
grant select,insert,update,delete on public.transport_trip_sources to authenticated;
drop policy if exists transport_trip_sources_admins_manage on public.transport_trip_sources;
create policy transport_trip_sources_admins_manage on public.transport_trip_sources for all to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'))
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

insert into public.fleet_owners(name,notes)
select distinct trim(i.row_data->>'Эзэмшигч'),'Imported from 2026 Нийт рейс.xlsx / НИЙТ; owner type not yet verified'
from public.transport_excel_imports i
where i.sheet_name='НИЙТ' and nullif(trim(i.row_data->>'Эзэмшигч'),'') is not null
and not exists(select 1 from public.fleet_owners o where lower(trim(o.name))=lower(trim(i.row_data->>'Эзэмшигч')));

with raw as(select i.id import_id,i.row_number,i.row_data d from public.transport_excel_imports i where i.sheet_name='НИЙТ'),
norm as(
 select import_id,row_number,d,
 nullif(trim(d->>'Тээврийн хэрэгслийн дугаар'),'') plate,
 upper(regexp_replace(trim(coalesce(d->>'Тээврийн хэрэгслийн дугаар','')),'[[:space:]‐‑‒–—-]+','','g')) plate_key,
 nullif(trim(d->>'Эзэмшигч'),'') owner_name,
 nullif(trim(d->>'Тээвэр хийсэн байгууллага'),'') carrier_name,
 nullif(trim(d->>'Тээврийн чиглэл'),'') route_name,
 coalesce(nullif(trim(d->>'Падааны дугаар'),''),nullif(trim(d->>'Падааны дугаар_1'),'')) waybill,
 nullif(trim(d->>'Рейс'),'') source_trip_number,
 nullif(trim(d->>'Ачилт хийсэн огноо'),'') load_text,
 nullif(trim(d->>'Буулгасан он сар'),'') unload_text,
 nullif(trim(d->>'Огноо'),'') period_text,
 nullif(trim(d->>' Ачсан пүүний газар '),'') loading_scale,
 case when regexp_replace(trim(coalesce(d->>' Цэвэр жин(кг) ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Цэвэр жин(кг) '),'[, ]','','g')::numeric end loaded_tons,
 case when regexp_replace(trim(coalesce(d->>'Буулгасан жин','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'Буулгасан жин'),'[, ]','','g')::numeric end unloaded_tons,
 case when regexp_replace(trim(coalesce(d->>' Ханш ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Ханш '),'[, ]','','g')::numeric end loading_rate_cny,
 case when regexp_replace(trim(coalesce(d->>' Нийт Юань ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Нийт Юань '),'[, ]','','g')::numeric end gross_yuan,
 case when regexp_replace(trim(coalesce(d->>' Ханш _1','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Ханш _1'),'[, ]','','g')::numeric end exchange_rate,
 case when regexp_replace(trim(coalesce(d->>' Цэвэр дүн ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Цэвэр дүн '),'[, ]','','g')::numeric end net_income_cny,
 case when regexp_replace(trim(coalesce(d->>'Дутагдал','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'Дутагдал'),'[, ]','','g')::numeric end shortage_cny,
 case when regexp_replace(trim(coalesce(d->>'Бүрдүүлэл','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'Бүрдүүлэл'),'[, ]','','g')::numeric end paperwork_cny,
 case when regexp_replace(trim(coalesce(d->>'Ачиж буулгах','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'Ачиж буулгах'),'[, ]','','g')::numeric end loading_unloading_cny,
 case when regexp_replace(trim(coalesce(d->>' Тээврийн хөлс ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Тээврийн хөлс '),'[, ]','','g')::numeric end transport_fee_mnt
 from raw
),
parsed as(
 select *,
 case when load_text~'^\d{4}-\d{2}-\d{2}$' then to_date(load_text,'YYYY-MM-DD')
      when load_text~'^\d{1,2}/\d{1,2}/\d{2,4}$' then to_date(load_text,'MM/DD/YY')
      when load_text~'^\d{4}\.\d{2}\.\d{2}$' then to_date(load_text,'YYYY.MM.DD') end load_date,
 case when unload_text~'^\d{4}-\d{2}-\d{2}$' then to_date(unload_text,'YYYY-MM-DD')
      when unload_text~'^\d{1,2}/\d{1,2}/\d{2,4}$' then to_date(unload_text,'MM/DD/YY')
      when unload_text~'^\d{4}\.\d{2}\.\d{2}$' then to_date(unload_text,'YYYY.MM.DD') end unload_date,
 case when period_text~'^\d{4}-\d{2}$' then to_date(period_text||'-01','YYYY-MM-DD') end accounting_period
 from norm
)
insert into public.transport_trips(
 trip_code,legacy_app_id,legacy_import_id,owner_id,owner_name_snapshot,primary_vehicle_id,vehicle_plate_snapshot,
 waybill,carrier_name,route_name,accounting_type,source_trip_number,status,loading_at,unloading_at,accounting_period,
 loaded_tons,unloaded_tons,loading_rate_cny,gross_yuan,exchange_rate,gross_mnt,net_income_cny,net_income_mnt,
 transport_fee_mnt,shortage_cny,paperwork_cny,loading_unloading_cny,loading_scale,calculation_check
)
select 'XLS-NIIT-'||lpad(p.row_number::text,5,'0'),'excel:'||p.import_id::text,p.import_id,
 o.id,p.owner_name,v.id,p.plate,p.waybill,p.carrier_name,p.route_name,p.route_name,p.source_trip_number,
 'legacy_import_pending',p.load_date::timestamp at time zone 'Asia/Ulaanbaatar',
 p.unload_date::timestamp at time zone 'Asia/Ulaanbaatar',p.accounting_period,p.loaded_tons,p.unloaded_tons,
 p.loading_rate_cny,p.gross_yuan,p.exchange_rate,
 case when p.gross_yuan is not null and p.exchange_rate is not null then round(p.gross_yuan*p.exchange_rate,2) end,
 p.net_income_cny,
 case when p.net_income_cny is not null and p.exchange_rate is not null then round(p.net_income_cny*p.exchange_rate,2) end,
 p.transport_fee_mnt,p.shortage_cny,p.paperwork_cny,p.loading_unloading_cny,p.loading_scale,
 case when p.net_income_cny is null or p.exchange_rate is null or p.transport_fee_mnt is null then 'incomplete'
      when abs(p.net_income_cny*p.exchange_rate-p.transport_fee_mnt)>1 then 'formula_mismatch'
      else 'formula_match' end
from parsed p
left join public.fleet_owners o on lower(trim(o.name))=lower(trim(p.owner_name))
left join public.fleet_vehicles v on upper(regexp_replace(trim(v.plate),'[[:space:]‐‑‒–—-]+','','g'))=p.plate_key
on conflict(legacy_import_id) where legacy_import_id is not null do update set
 owner_id=excluded.owner_id,owner_name_snapshot=excluded.owner_name_snapshot,primary_vehicle_id=excluded.primary_vehicle_id,
 vehicle_plate_snapshot=excluded.vehicle_plate_snapshot,waybill=excluded.waybill,carrier_name=excluded.carrier_name,
 route_name=excluded.route_name,accounting_type=excluded.accounting_type,source_trip_number=excluded.source_trip_number,
 loading_at=excluded.loading_at,unloading_at=excluded.unloading_at,accounting_period=excluded.accounting_period,
 loaded_tons=excluded.loaded_tons,unloaded_tons=excluded.unloaded_tons,loading_rate_cny=excluded.loading_rate_cny,
 gross_yuan=excluded.gross_yuan,exchange_rate=excluded.exchange_rate,gross_mnt=excluded.gross_mnt,
 net_income_cny=excluded.net_income_cny,net_income_mnt=excluded.net_income_mnt,transport_fee_mnt=excluded.transport_fee_mnt,
 shortage_cny=excluded.shortage_cny,paperwork_cny=excluded.paperwork_cny,
 loading_unloading_cny=excluded.loading_unloading_cny,loading_scale=excluded.loading_scale,
 calculation_check=excluded.calculation_check,updated_at=now();

insert into public.transport_trip_sources(trip_id,source_import_id,source_role,match_method)
select t.id,t.legacy_import_id,'primary_trip','source_sheet_row'
from public.transport_trips t join public.transport_excel_imports i on i.id=t.legacy_import_id
where i.sheet_name='НИЙТ'
on conflict(source_import_id) do nothing;

with main_raw as(select i.id,i.row_data d from public.transport_excel_imports i where i.sheet_name='НИЙТ'),
base_raw as(select i.id,i.row_number,i.row_data d from public.transport_excel_imports i where i.sheet_name='Үндсэн'),
main_norm as(
 select id,upper(regexp_replace(trim(d->>'Тээврийн хэрэгслийн дугаар'),'[[:space:]‐‑‒–—-]+','','g')) plate,
 case when trim(d->>'Ачилт хийсэн огноо')~'^\d{4}-\d{2}-\d{2}$' then to_date(trim(d->>'Ачилт хийсэн огноо'),'YYYY-MM-DD')
      when trim(d->>'Ачилт хийсэн огноо')~'^\d{1,2}/\d{1,2}/\d{2,4}$' then to_date(trim(d->>'Ачилт хийсэн огноо'),'MM/DD/YY') end load_date,
 case when trim(d->>'Буулгасан он сар')~'^\d{4}-\d{2}-\d{2}$' then to_date(trim(d->>'Буулгасан он сар'),'YYYY-MM-DD')
      when trim(d->>'Буулгасан он сар')~'^\d{1,2}/\d{1,2}/\d{2,4}$' then to_date(trim(d->>'Буулгасан он сар'),'MM/DD/YY') end unload_date,
 case when regexp_replace(trim(d->>' Цэвэр жин(кг) '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Цэвэр жин(кг) '),'[, ]','','g')::numeric end weight,
 case when regexp_replace(trim(d->>' Тээврийн хөлс '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Тээврийн хөлс '),'[, ]','','g')::numeric end fee from main_raw
),
base_norm as(
 select id,row_number,d,upper(regexp_replace(trim(d->>'Тээврийн хэрэгслийн дугаар'),'[[:space:]‐‑‒–—-]+','','g')) plate,
 case when trim(d->>'Ачилт хийсэн огноо')~'^\d{4}-\d{2}-\d{2}$' then to_date(trim(d->>'Ачилт хийсэн огноо'),'YYYY-MM-DD')
      when trim(d->>'Ачилт хийсэн огноо')~'^\d{1,2}/\d{1,2}/\d{2,4}$' then to_date(trim(d->>'Ачилт хийсэн огноо'),'MM/DD/YY') end load_date,
 case when trim(d->>'Буулгасан он сар')~'^\d{4}-\d{2}-\d{2}$' then to_date(trim(d->>'Буулгасан он сар'),'YYYY-MM-DD')
      when trim(d->>'Буулгасан он сар')~'^\d{1,2}/\d{1,2}/\d{2,4}$' then to_date(trim(d->>'Буулгасан он сар'),'MM/DD/YY') end unload_date,
 case when regexp_replace(trim(d->>'Цэвэр жин(кг)'),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'Цэвэр жин(кг)'),'[, ]','','g')::numeric end weight,
 case when regexp_replace(trim(d->>' Тээврийн хөлс '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Тээврийн хөлс '),'[, ]','','g')::numeric end fee from base_raw
),
matched as(
 select b.id base_id,m.id main_id from base_norm b join main_norm m using(plate,load_date,unload_date,weight,fee)
 where b.plate<>'' and b.load_date is not null and b.weight is not null and b.fee is not null
)
insert into public.transport_trip_sources(trip_id,source_import_id,source_role,match_method)
select t.id,m.base_id,'financial_detail','plate+load_date+unload_date+net_weight+freight'
from matched m join public.transport_trips t on t.legacy_import_id=m.main_id
on conflict(source_import_id) do nothing;

with linked as(
 select s.trip_id,i.id import_id,i.row_data d
 from public.transport_trip_sources s join public.transport_excel_imports i on i.id=s.source_import_id
 where s.source_role='financial_detail'
),
pay as(
 select trip_id,
 case when regexp_replace(trim(coalesce(d->>' Гарт Олгох ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Гарт Олгох '),'[, ]','','g')::numeric end owner_payout
 from linked
)
update public.transport_trips t set owner_payout_mnt=p.owner_payout,updated_at=now()
from pay p where t.id=p.trip_id and p.owner_payout is not null;

with linked as(
 select s.trip_id,i.id import_id,i.row_data d
 from public.transport_trip_sources s join public.transport_excel_imports i on i.id=s.source_import_id
 where s.source_role='financial_detail'
),
costs as(
 select trip_id,import_id,'Пүүний төлбөр'::text category,
 case when regexp_replace(trim(coalesce(d->>' Пүү ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Пүү '),'[, ]','','g')::numeric end amount from linked
 union all
 select trip_id,import_id,'Компанийн суутгал',
 case when regexp_replace(trim(coalesce(d->>' Компаны суутгал ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Компаны суутгал '),'[, ]','','g')::numeric end from linked
 union all
 select trip_id,import_id,'Өмнөговь корпорацийн төлбөр',
 case when regexp_replace(trim(coalesce(d->>' Өмнөговь кропраци ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Өмнөговь кропраци '),'[, ]','','g')::numeric end from linked
)
insert into public.financial_adjustments(scope,category,trip_id,owner_id,vehicle_id,amount,currency,description,status,source_type,source_import_id)
select 'per_trip',c.category,c.trip_id,t.owner_id,t.primary_vehicle_id,c.amount,'MNT',
 'Imported from 2026 Нийт рейс.xlsx / Үндсэн; pending finance review','pending','excel',c.import_id
from costs c join public.transport_trips t on t.id=c.trip_id
where c.amount>0 and not exists(select 1 from public.financial_adjustments a where a.trip_id=c.trip_id and a.category=c.category and a.source_import_id=c.import_id);
