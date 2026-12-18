alter table public.transport_trips
  add column if not exists calculation_method text not null default 'needs_review';

with source_values as (
  select i.id,
    case
      when regexp_replace(trim(coalesce(i.row_data->>' Цэвэр жин(кг) ','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>' Цэвэр жин(кг) '),'[, ]','','g')::numeric
    end as net_tons,
    case
      when regexp_replace(trim(coalesce(i.row_data->>' Ханш ','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>' Ханш '),'[, ]','','g')::numeric
    end as rate_mnt,
    case
      when regexp_replace(trim(coalesce(i.row_data->>' Тээврийн хөлс ','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>' Тээврийн хөлс '),'[, ]','','g')::numeric
    end as freight
  from public.transport_excel_imports i
  where i.sheet_name='НИЙТ'
)
update public.transport_trips t
set rate_mnt_per_ton=s.rate_mnt,
    loading_rate_cny=null,
    gross_mnt=round(s.net_tons*s.rate_mnt,2),
    calculation_method='mnt_per_ton',
    calculation_check='formula_match',
    updated_at=now()
from source_values s
where t.legacy_import_id=s.id
  and t.route_name not in ('Үндсэн тээвэр','Ёл повер','Үндсэн тээвэр ER','China energi МТЗ')
  and s.net_tons is not null
  and s.rate_mnt is not null
  and s.freight is not null
  and abs(s.net_tons*s.rate_mnt-s.freight)<=1;

update public.transport_trips
set calculation_method='cny_exchange',updated_at=now()
where net_income_cny is not null
  and exchange_rate is not null
  and transport_fee_mnt is not null
  and route_name in ('Үндсэн тээвэр','Ёл повер','Үндсэн тээвэр ER');

update public.transport_trips
set calculation_method='china_energi_net',updated_at=now()
where route_name='China energi МТЗ';

update public.transport_trips
set calculation_method='needs_review',updated_at=now()
where calculation_method is null or calculation_method='';
