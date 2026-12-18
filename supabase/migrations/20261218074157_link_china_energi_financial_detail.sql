alter table public.transport_trips add column if not exists rate_mnt_per_ton numeric(16,4);

with main_norm as(
 select i.id,
  upper(regexp_replace(trim(i.row_data->>'Тээврийн хэрэгслийн дугаар'),'[[:space:]‐‑‒–—-]+','','g')) plate,
  to_date(trim(i.row_data->>'Ачилт хийсэн огноо'),'YYYY-MM-DD') load_date,
  case when regexp_replace(trim(i.row_data->>' Цэвэр жин(кг) '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(i.row_data->>' Цэвэр жин(кг) '),'[, ]','','g')::numeric end weight,
  case when regexp_replace(trim(i.row_data->>' Тээврийн хөлс '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(i.row_data->>' Тээврийн хөлс '),'[, ]','','g')::numeric end fee
 from public.transport_excel_imports i where i.sheet_name='НИЙТ'
),
china_norm as(
 select i.id,i.row_data d,
  upper(regexp_replace(trim(i.row_data->>'Тээврийн хэрэгслийн дугаар'),'[[:space:]‐‑‒–—-]+','','g')) plate,
  to_date(trim(i.row_data->>'Ачилт хийсэн огноо'),'YYYY-MM-DD') load_date,
  case when regexp_replace(trim(i.row_data->>' Цэвэр жин(кг) '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(i.row_data->>' Цэвэр жин(кг) '),'[, ]','','g')::numeric end weight,
  case when regexp_replace(trim(i.row_data->>' Тээврийн хөлс '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(i.row_data->>' Тээврийн хөлс '),'[, ]','','g')::numeric end fee
 from public.transport_excel_imports i where i.sheet_name='China energi МТЗ'
),
matched as(
 select c.id source_id,m.id main_import_id,t.id trip_id
 from china_norm c join main_norm m using(plate,load_date,weight,fee)
 join public.transport_trips t on t.legacy_import_id=m.id
)
insert into public.transport_trip_sources(trip_id,source_import_id,source_role,match_method)
select trip_id,source_id,'financial_detail','China Energi: plate+load_date+net_weight+freight'
from matched on conflict(source_import_id) do nothing;

with matched as(
 select s.trip_id,i.id,i.row_data d
 from public.transport_trip_sources s
 join public.transport_excel_imports i on i.id=s.source_import_id
 where s.source_role='financial_detail' and i.sheet_name='China energi МТЗ'
),
parsed as(
 select trip_id,
  case when regexp_replace(trim(d->>' Ханш '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Ханш '),'[, ]','','g')::numeric end rate_mnt,
  case when regexp_replace(trim(d->>' Цэвэр дүн '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Цэвэр дүн '),'[, ]','','g')::numeric end net_mnt,
  case when regexp_replace(trim(d->>' Тээврийн хөлс '),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Тээврийн хөлс '),'[, ]','','g')::numeric end fee_mnt,
  case when regexp_replace(trim(d->>'Бүрдүүлэл'),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'Бүрдүүлэл'),'[, ]','','g')::numeric end paperwork
 from matched
)
update public.transport_trips t
set rate_mnt_per_ton=p.rate_mnt,loading_rate_cny=null,gross_yuan=null,exchange_rate=null,net_income_cny=null,
 net_income_mnt=p.net_mnt,transport_fee_mnt=p.fee_mnt,paperwork_mnt=p.paperwork,
 calculation_check=case when p.net_mnt is not null and p.paperwork is not null and p.fee_mnt is not null and abs(p.net_mnt-p.paperwork-p.fee_mnt)<0.02 then 'formula_match' else 'formula_mismatch' end,
 updated_at=now()
from parsed p where t.id=p.trip_id;

with matched as(
 select s.trip_id,t.owner_id,t.primary_vehicle_id,i.id source_id,i.row_data d
 from public.transport_trip_sources s
 join public.transport_trips t on t.id=s.trip_id
 join public.transport_excel_imports i on i.id=s.source_import_id
 where s.source_role='financial_detail' and i.sheet_name='China energi МТЗ'
),
costs as(
 select trip_id,owner_id,primary_vehicle_id,source_id,'Бүрдүүлэл'::text category,
  case when regexp_replace(trim(coalesce(d->>'Бүрдүүлэл','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'Бүрдүүлэл'),'[, ]','','g')::numeric end amount from matched
 union all
 select trip_id,owner_id,primary_vehicle_id,source_id,'Компанийн суутгал',
  case when regexp_replace(trim(coalesce(d->>' Компаны суутгал ','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>' Компаны суутгал '),'[, ]','','g')::numeric end from matched
 union all
 select trip_id,owner_id,primary_vehicle_id,source_id,'ҮА зардал',
  case when regexp_replace(trim(coalesce(d->>'ҮА зардал','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'ҮА зардал'),'[, ]','','g')::numeric end from matched
 union all
 select trip_id,owner_id,primary_vehicle_id,source_id,'Хөгжил хөрөнгө оруулалт',
  case when regexp_replace(trim(coalesce(d->>'Хөгжил хөрөнгө оруулалт','')),'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(trim(d->>'Хөгжил хөрөнгө оруулалт'),'[, ]','','g')::numeric end from matched
)
insert into public.financial_adjustments(scope,category,trip_id,owner_id,vehicle_id,amount,currency,description,status,source_type,source_import_id)
select 'per_trip',category,trip_id,owner_id,primary_vehicle_id,amount,'MNT',
 'Imported from 2026 Нийт рейс.xlsx / China energi МТЗ; pending finance review',
 'pending','excel',source_id
from costs c
where amount>0 and not exists(
 select 1 from public.financial_adjustments a
 where a.trip_id=c.trip_id and a.category=c.category and a.source_import_id=c.source_id
);
