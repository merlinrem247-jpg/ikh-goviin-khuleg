alter table public.fuel_transactions
 add column if not exists vehicle_plate_snapshot text,
 add column if not exists driver_name_snapshot text,
 add column if not exists source_total_mnt numeric(18,2),
 add column if not exists reconciliation_status text not null default 'pending',
 add column if not exists review_status text not null default 'pending',
 add column if not exists duplicate_candidate boolean not null default false,
 add column if not exists source_row_number integer;
create unique index if not exists fuel_transactions_source_import_id_uidx on public.fuel_transactions(source_import_id) where source_import_id is not null;
create index if not exists fuel_transactions_review_idx on public.fuel_transactions(review_status,occurred_at);

with raw as(
 select i.id,i.row_number,i.sheet_name,i.row_data d
 from public.transport_excel_imports i
 where i.sheet_name in('Түлш ИХ говь','Түлш Сүүнгийн туяа ')
),
norm as(
 select id,row_number,sheet_name,d,
 case when sheet_name='Түлш ИХ говь' then trim(coalesce(d->>'Огноо','')) else trim(coalesce(d->>'__EMPTY_2','')) end date_text,
 case when sheet_name='Түлш ИХ говь' then nullif(trim(d->>'ШТС'),'') else nullif(trim(d->>'__EMPTY_1'),'') end station,
 case when sheet_name='Түлш ИХ говь' then nullif(trim(d->>'Шатахууны төрөл'),'') else nullif(trim(d->>'__EMPTY_5'),'') end fuel_type,
 case when sheet_name='Түлш ИХ говь' then nullif(trim(d->>'Ачсан жолооч'),'') else nullif(trim(d->>'__EMPTY_4'),'') end driver_name,
 case when sheet_name='Түлш ИХ говь' then nullif(trim(d->>'Улсын дугаар'),'') else nullif(trim(d->>'__EMPTY_3'),'') end vehicle_plate,
 case when sheet_name='Түлш ИХ говь' then trim(coalesce(d->>'__EMPTY_1','')) else trim(coalesce(d->>'__EMPTY_6','')) end litres_text,
 case when sheet_name='Түлш ИХ говь' then trim(coalesce(d->>'Нэгж үнэ','')) else trim(coalesce(d->>'__EMPTY_7','')) end price_text,
 case when sheet_name='Түлш ИХ говь' then trim(coalesce(d->>' Нийт  ','')) else trim(coalesce(d->>'__EMPTY_8','')) end amount_text
 from raw
),
parsed as(
 select *,
 case when date_text~'^\d{4}-\d{2}-\d{2}$' then to_date(date_text,'YYYY-MM-DD')
      when date_text~'^\d{1,2}/\d{1,2}/\d{2,4}$' then to_date(date_text,'MM/DD/YY')
      when date_text~'^\d{4}\.\d{2}\.\d{2}$' then to_date(date_text,'YYYY.MM.DD') end fuel_date,
 case when regexp_replace(litres_text,'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(litres_text,'[, ]','','g')::numeric end litres,
 case when regexp_replace(price_text,'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(price_text,'[, ]','','g')::numeric end unit_price,
 case when regexp_replace(amount_text,'[, ]','','g')~'^-?[0-9]+(\.[0-9]+)?$' then regexp_replace(amount_text,'[, ]','','g')::numeric end source_amount,
 upper(regexp_replace(trim(coalesce(vehicle_plate,'')),'[[:space:]‐‑‒–—-]+','','g')) plate_key
 from norm
),
eligible as(
 select *,
 count(*) over(partition by sheet_name,fuel_date,plate_key,lower(coalesce(driver_name,'')),litres,unit_price,source_amount)>1 as is_duplicate
 from parsed where fuel_date is not null and litres>0 and unit_price>0
)
insert into public.fuel_transactions(
 occurred_at,vehicle_id,vehicle_plate_snapshot,driver_name_snapshot,station,fuel_type,litres,unit_price_mnt,
 source_total_mnt,reconciliation_status,review_status,duplicate_candidate,source_type,source_sheet,source_import_id,source_row_number,note
)
select e.fuel_date::timestamp at time zone 'Asia/Ulaanbaatar',v.id,e.vehicle_plate,e.driver_name,e.station,e.fuel_type,e.litres,e.unit_price,e.source_amount,
 case when e.source_amount is null then 'missing_source_total' when abs(e.litres*e.unit_price-e.source_amount)<=1 then 'matched' else 'mismatch' end,
 'pending',e.is_duplicate,'legacy_import',e.sheet_name,e.id,e.row_number,
 case when e.is_duplicate then 'Excel import; duplicate candidate'
      when e.source_amount is not null and abs(e.litres*e.unit_price-e.source_amount)>1 then 'Excel import; amount mismatch'
      else 'Excel import; pending finance review' end
from eligible e
left join public.fleet_vehicles v on upper(regexp_replace(trim(v.plate),'[[:space:]‐‑‒–—-]+','','g'))=e.plate_key
on conflict do nothing;
