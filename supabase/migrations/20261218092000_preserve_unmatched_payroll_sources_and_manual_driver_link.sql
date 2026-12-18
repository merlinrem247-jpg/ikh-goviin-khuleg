create table if not exists public.payroll_source_exceptions (
 id uuid primary key default gen_random_uuid(),
 source_import_id uuid not null unique references public.transport_excel_imports(id) on delete restrict,
 source_type text not null,
 source_file text not null,
 source_sheet text not null,
 source_row_number integer not null,
 source_month date,
 amount_mnt numeric(18,2),
 source_snapshot jsonb not null default '{}'::jsonb,
 status text not null default 'needs_review' check(status in ('needs_review','resolved','historical_reference')),
 review_note text not null,
 resolved_by uuid references auth.users(id) on delete set null,
 resolved_at timestamptz,
 created_at timestamptz not null default now()
);
alter table public.payroll_source_exceptions enable row level security;
grant select,insert,update on public.payroll_source_exceptions to authenticated;
drop policy if exists payroll_source_exceptions_admin_manage on public.payroll_source_exceptions;
create policy payroll_source_exceptions_admin_manage on public.payroll_source_exceptions for all to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'))
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

with raw as (
 select i.id,i.row_number,i.source_file,i.sheet_name,i.row_data d,
  case
   when trim(coalesce(i.row_data->>' Олгосон мөнгө ',''))~'^\d{1,2}/\d{1,2}/\d{2}$' then to_date(trim(i.row_data->>' Олгосон мөнгө '),'MM/DD/YY')
   when trim(coalesce(i.row_data->>' Олгосон мөнгө ',''))~'^\d{1,2}/\d{1,2}/\d{4}$' then to_date(trim(i.row_data->>' Олгосон мөнгө '),'MM/DD/YYYY')
  end paid_date,
  nullif(trim(i.row_data->>'Буулгасан огноо'),'') plate,
  nullif(trim(i.row_data->>'Жолоочийн нэрс'),'') account_raw,
  case when regexp_replace(trim(coalesce(i.row_data->>'Урьдчилгаа ','')),'[, ]','','g')~'^[0-9]+(\.[0-9]+)?$'
   then regexp_replace(trim(i.row_data->>'Урьдчилгаа '),'[, ]','','g')::numeric end advance_amount
 from public.transport_excel_imports i
 where i.sheet_name='Цалин' and i.source_file='2026 Нийт рейс.xlsx'
), ranked as (
 select *,count(*) over(partition by coalesce(paid_date,date '1900-01-01'),advance_amount,
  coalesce(regexp_replace(coalesce(account_raw,''),'[^0-9]','','g'),'')) duplicate_count
 from raw
 where advance_amount>0 and nullif(trim(d->>'Ачсан огноо'),'') is null and paid_date is not null
)
insert into public.payroll_deduction_lines(
 period_month,driver_id,trip_id,source_import_id,deduction_type,amount_mnt,
 occurred_at,paid_at_source,source_driver_name,source_bank_account_raw,vehicle_plate_snapshot,
 source_file,source_sheet,source_row_number,description,duplicate_candidate,status,review_note
)
select date_trunc('month',paid_date)::date,null,null,id,'advance',advance_amount,
 paid_date,paid_date,null,account_raw,plate,source_file,sheet_name,row_number,
 'Ачилтын огноо болон жолоочийн нэр эх мөрөнд хоосон. Олгосон огноог сарын ангилалд түр ашиглав.',
 duplicate_count>1,
 case when paid_date<date '2026-10-01' then 'historical_settled'
      when duplicate_count>1 then 'duplicate_review' else 'needs_review' end,
 'Жолоочийн нэр/ачилтын огноо байхгүй, банкны дугаар одоогийн жолоочийн бүртгэлтэй яг таараагүй. Гараар нягталж холбоно; автоматаар суутгахгүй.'
from ranked
on conflict(source_import_id) where source_import_id is not null and deduction_type='advance' do nothing;

with raw as (
 select i.id,i.row_number,i.source_file,i.sheet_name,i.row_data d,
  nullif(trim(i.row_data->>'Буулгасан огноо'),'') plate,
  nullif(trim(i.row_data->>'Жолоочийн нэрс'),'') account_raw,
  case when regexp_replace(trim(coalesce(i.row_data->>'Урьдчилгаа ','')),'[, ]','','g')~'^[0-9]+(\.[0-9]+)?$'
   then regexp_replace(trim(i.row_data->>'Урьдчилгаа '),'[, ]','','g')::numeric end advance_amount
 from public.transport_excel_imports i
 where i.sheet_name='Цалин' and i.source_file='2026 Нийт рейс.xlsx'
)
insert into public.payroll_source_exceptions(
 source_import_id,source_type,source_file,source_sheet,source_row_number,source_month,
 amount_mnt,source_snapshot,status,review_note
)
select id,'advance_missing_trip_and_paid_date',source_file,sheet_name,row_number,null,advance_amount,
 jsonb_build_object('vehicle_plate',plate,'bank_account_raw',account_raw,'row_data',d),
 'needs_review',
 'Ачилтын огноо, урьдчилгаа олгосон огноо, жолоочийн нэр дутуу. Хугацаа болон жолоочийг эх баримтаар тогтоох хүртэл суутгалд оруулахгүй.'
from raw
where advance_amount>0 and nullif(trim(d->>'Ачсан огноо'),'') is null
 and nullif(trim(d->>' Олгосон мөнгө '),'') is null
on conflict(source_import_id) do nothing;

alter table public.payroll_deduction_audit
 add column if not exists old_driver_id uuid references public.fleet_drivers(id) on delete set null,
 add column if not exists new_driver_id uuid references public.fleet_drivers(id) on delete set null;

create or replace function public.log_payroll_deduction_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.status is distinct from new.status or old.amount_mnt is distinct from new.amount_mnt
    or old.driver_id is distinct from new.driver_id then
  insert into public.payroll_deduction_audit(
   deduction_line_id,period_month,driver_id,old_driver_id,new_driver_id,old_status,new_status,
   old_amount_mnt,new_amount_mnt,note,changed_by
  ) values(
   new.id,new.period_month,new.driver_id,old.driver_id,new.driver_id,old.status,new.status,
   old.amount_mnt,new.amount_mnt,new.review_note,(select auth.uid())
  );
 end if;
 return new;
end;
$$;
drop trigger if exists audit_payroll_deduction_change on public.payroll_deduction_lines;
create trigger audit_payroll_deduction_change after update of status,amount_mnt,driver_id on public.payroll_deduction_lines
for each row execute function public.log_payroll_deduction_change();

create or replace function public.link_payroll_deduction_driver(p_deduction_id uuid,p_driver_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_line public.payroll_deduction_lines%rowtype;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 select * into v_line from public.payroll_deduction_lines where id=p_deduction_id for update;
 if not found then raise exception 'Суутгалын мөр олдсонгүй'; end if;
 if v_line.status not in ('needs_review','duplicate_review') then raise exception 'Зөвхөн нягтлах төлөвтэй мөрийн жолоочийг холбож болно'; end if;
 if not exists(select 1 from public.fleet_drivers where id=p_driver_id and active=true) then raise exception 'Идэвхтэй жолооч сонгоно уу'; end if;
 if exists(select 1 from public.payroll_periods p where p.period_month=v_line.period_month and p.status<>'draft') then
  raise exception 'Баталсан сарын суутгалын жолоочийг өөрчилж болохгүй';
 end if;
 update public.payroll_deduction_lines
 set driver_id=p_driver_id,review_note=concat_ws(E'\n',nullif(review_note,''),'Админ эх баримтыг нягталж жолоочийг гараар холбосон.'),updated_at=now()
 where id=p_deduction_id;
 return p_deduction_id;
end;
$$;
revoke all on function public.link_payroll_deduction_driver(uuid,uuid) from public,anon;
grant execute on function public.link_payroll_deduction_driver(uuid,uuid) to authenticated;
