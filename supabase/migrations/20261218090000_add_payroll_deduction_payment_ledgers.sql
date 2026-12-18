-- Payroll deduction and payment ledgers. Requires the normalized payroll and finance schema.
alter table public.payroll_trip_lines drop constraint if exists payroll_trip_lines_line_status_check;
alter table public.payroll_trip_lines add constraint payroll_trip_lines_line_status_check
 check(line_status in ('needs_review','missing_amount','approved','rejected','historical_settled'));

create table if not exists public.payroll_history_closures (
 id uuid primary key default gen_random_uuid(),
 period_month date not null unique,
 closure_status text not null default 'settled_by_management_statement'
  check(closure_status in ('settled_by_management_statement','verified_with_bank_evidence')),
 scope text not null default 'all_drivers',
 note text not null,
 source_reference text,
 recorded_by uuid references auth.users(id) on delete set null,
 recorded_at timestamptz not null default now()
);
alter table public.payroll_history_closures enable row level security;
grant select,insert on public.payroll_history_closures to authenticated;
drop policy if exists payroll_history_closures_admin_read on public.payroll_history_closures;
create policy payroll_history_closures_admin_read on public.payroll_history_closures for select to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
drop policy if exists payroll_history_closures_admin_insert on public.payroll_history_closures;
create policy payroll_history_closures_admin_insert on public.payroll_history_closures for insert to authenticated
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
revoke update,delete,truncate,references,trigger on public.payroll_history_closures from authenticated;

insert into public.payroll_history_closures(period_month,closure_status,scope,note,source_reference,recorded_by)
select m::date,'settled_by_management_statement','all_drivers',
 '2026 оны 10-р сараас өмнөх жолооч нарын тооцоо бүрэн олгогдсон гэж удирдлага мэдээлсэн. Банкны нэг бүрийн гүйлгээний баримт системд холбогдоогүй тул энэ нь банкны баталгаажуулалт биш, давхар олголтоос хамгаалах түүхэн хаалт юм.',
 '2026-12-18 · удирдлагын мэдэгдэл',
 'adae85ab-30b6-4670-aade-432b94d212f4'::uuid
from generate_series(date '2026-01-01',date '2026-09-01',interval '1 month') m
on conflict(period_month) do nothing;

create table if not exists public.payroll_deduction_lines (
 id uuid primary key default gen_random_uuid(),
 period_month date not null,
 driver_id uuid references public.fleet_drivers(id) on delete restrict,
 trip_id uuid references public.transport_trips(id) on delete set null,
 source_import_id uuid references public.transport_excel_imports(id) on delete restrict,
 source_fuel_transaction_id uuid references public.fuel_transactions(id) on delete restrict,
 source_financial_adjustment_id uuid references public.financial_adjustments(id) on delete restrict,
 deduction_type text not null check(deduction_type in ('advance','fuel','other')),
 amount_mnt numeric(18,2) not null check(amount_mnt>0),
 occurred_at date,
 paid_at_source date,
 source_driver_name text,
 source_bank_account_raw text,
 vehicle_plate_snapshot text,
 source_file text,
 source_sheet text,
 source_row_number integer,
 description text,
 evidence_reference text,
 duplicate_candidate boolean not null default false,
 status text not null default 'needs_review'
  check(status in ('needs_review','duplicate_review','approved','rejected','historical_settled','not_payroll')),
 review_note text,
 created_by uuid references auth.users(id) on delete set null,
 approved_by uuid references auth.users(id) on delete set null,
 approved_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists payroll_deduction_period_driver_idx on public.payroll_deduction_lines(period_month,driver_id,status);
create index if not exists payroll_deduction_status_idx on public.payroll_deduction_lines(status,deduction_type,period_month);
create unique index if not exists payroll_deduction_source_import_unique on public.payroll_deduction_lines(source_import_id)
 where source_import_id is not null and deduction_type='advance';
create unique index if not exists payroll_deduction_fuel_source_unique on public.payroll_deduction_lines(source_fuel_transaction_id)
 where source_fuel_transaction_id is not null;
create unique index if not exists payroll_deduction_finance_source_unique on public.payroll_deduction_lines(source_financial_adjustment_id)
 where source_financial_adjustment_id is not null;
alter table public.payroll_deduction_lines enable row level security;
grant select,insert,update on public.payroll_deduction_lines to authenticated;
drop policy if exists payroll_deduction_lines_admin_manage on public.payroll_deduction_lines;
create policy payroll_deduction_lines_admin_manage on public.payroll_deduction_lines for all to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'))
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

create table if not exists public.payroll_deduction_audit (
 id uuid primary key default gen_random_uuid(),
 deduction_line_id uuid not null references public.payroll_deduction_lines(id) on delete restrict,
 period_month date not null,
 driver_id uuid references public.fleet_drivers(id) on delete set null,
 old_status text,new_status text not null,
 old_amount_mnt numeric(18,2),new_amount_mnt numeric(18,2),
 note text,changed_by uuid references auth.users(id) on delete set null,
 changed_at timestamptz not null default now()
);
alter table public.payroll_deduction_audit enable row level security;
grant select,insert on public.payroll_deduction_audit to authenticated;
revoke update,delete,truncate,references,trigger on public.payroll_deduction_audit from authenticated;
drop policy if exists payroll_deduction_audit_admin_read on public.payroll_deduction_audit;
create policy payroll_deduction_audit_admin_read on public.payroll_deduction_audit for select to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
drop policy if exists payroll_deduction_audit_admin_insert on public.payroll_deduction_audit;
create policy payroll_deduction_audit_admin_insert on public.payroll_deduction_audit for insert to authenticated
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

create or replace function public.log_payroll_deduction_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.status is distinct from new.status or old.amount_mnt is distinct from new.amount_mnt then
  insert into public.payroll_deduction_audit(
   deduction_line_id,period_month,driver_id,old_status,new_status,old_amount_mnt,new_amount_mnt,note,changed_by
  ) values(new.id,new.period_month,new.driver_id,old.status,new.status,old.amount_mnt,new.amount_mnt,new.review_note,(select auth.uid()));
 end if;
 return new;
end;
$$;
revoke all on function public.log_payroll_deduction_change() from public,anon,authenticated;
drop trigger if exists audit_payroll_deduction_change on public.payroll_deduction_lines;
create trigger audit_payroll_deduction_change after update of status,amount_mnt on public.payroll_deduction_lines
for each row execute function public.log_payroll_deduction_change();

-- Import advance suggestions from the original salary sheet. This is not evidence that final payroll was paid.
with raw as (
 select i.id,i.row_number,i.source_file,i.sheet_name,i.row_data d,
  case when trim(coalesce(i.row_data->>'Ачсан огноо',''))~'^\d{4}-\d{2}-\d{2}$' then to_date(trim(i.row_data->>'Ачсан огноо'),'YYYY-MM-DD') end trip_date,
  case
   when trim(coalesce(i.row_data->>' Олгосон мөнгө ',''))~'^\d{1,2}/\d{1,2}/\d{2}$' then to_date(trim(i.row_data->>' Олгосон мөнгө '),'MM/DD/YY')
   when trim(coalesce(i.row_data->>' Олгосон мөнгө ',''))~'^\d{1,2}/\d{1,2}/\d{4}$' then to_date(trim(i.row_data->>' Олгосон мөнгө '),'MM/DD/YYYY')
  end paid_date,
  nullif(trim(i.row_data->>'Бодогдсон нийт юань'),'') driver_name,
  nullif(trim(i.row_data->>'Жолоочийн нэрс'),'') account_raw,
  nullif(trim(i.row_data->>'Буулгасан огноо'),'') plate,
  case when regexp_replace(trim(coalesce(i.row_data->>'Урьдчилгаа ','')),'[, ]','','g')~'^[0-9]+(\.[0-9]+)?$'
   then regexp_replace(trim(i.row_data->>'Урьдчилгаа '),'[, ]','','g')::numeric end advance_amount
 from public.transport_excel_imports i
 where i.sheet_name='Цалин' and i.source_file='2026 Нийт рейс.xlsx'
), eligible as(select * from raw where advance_amount>0),
ranked as(
 select e.*,count(*) over(partition by lower(trim(coalesce(driver_name,''))),coalesce(paid_date,date '1900-01-01'),advance_amount,coalesce(trim(account_raw),'')) duplicate_count
 from eligible e
), resolved as(
 select r.*,
  case when r.driver_name is not null and r.driver_name!~'[/,;]' then
   (select min(fd.id::text)::uuid from public.fleet_drivers fd
    where fd.active and lower(trim(fd.full_name))=lower(trim(r.driver_name))
     and (r.account_raw is null or r.account_raw !~ '^[0-9]{8,20}$' or fd.bank_account=r.account_raw)
    having count(*)=1) end resolved_driver_id,
  (select min(c.trip_id::text)::uuid from public.trip_driver_candidates c where c.source_import_id=r.id having count(*)=1) resolved_trip_id
 from ranked r
)
insert into public.payroll_deduction_lines(
 period_month,driver_id,trip_id,source_import_id,deduction_type,amount_mnt,occurred_at,paid_at_source,
 source_driver_name,source_bank_account_raw,vehicle_plate_snapshot,source_file,source_sheet,source_row_number,
 description,duplicate_candidate,status,review_note
)
select date_trunc('month',coalesce(trip_date,paid_date))::date,resolved_driver_id,resolved_trip_id,id,'advance',advance_amount,
 coalesce(trip_date,paid_date),paid_date,driver_name,account_raw,plate,source_file,sheet_name,row_number,
 'Excel-ийн Урьдчилгаа баганаас импортолсон; Олгосон мөнгө багана нь урьдчилгаа олгосон огноо.',
 duplicate_count>1,
 case when coalesce(trip_date,paid_date)<date '2026-10-01' then 'historical_settled'
      when duplicate_count>1 then 'duplicate_review' else 'needs_review' end,
 case when trip_date is null then 'Ачилтын огноо дутуу; олголтын огноогоор түр сарын ангилал хийсэн. Нягтална.'
      when coalesce(trip_date,paid_date)<date '2026-10-01' then '10-р сараас өмнөх тооцоог удирдлагын мэдээллээр хаасан; дахин суутгахгүй.'
      when resolved_driver_id is null then 'Жолоочийн бүртгэлтэй нэр/данстай яг таараагүй. Гараар нягтална.'
      when duplicate_count>1 then 'Ижил жолооч, огноо, дүнтэй давхардлын сэжиг илэрсэн.'
      when paid_date is null then 'Урьдчилгаа олгосон огноо эх Excel-д байхгүй эсвэл формат танигдсангүй.'
      else 'Олгосон огноо ба дүнг эх Excel-тэй тулгана.' end
from resolved where coalesce(trip_date,paid_date) is not null
on conflict(source_import_id) where source_import_id is not null and deduction_type='advance' do nothing;

-- Fuel receipts are candidates only. No fuel cost is deducted without separate liability review.
with fuel_rows as(
 select f.*,
  (select min(d.id::text)::uuid from public.fleet_drivers d
   where d.active and lower(trim(d.full_name))=lower(trim(f.driver_name_snapshot)) having count(*)=1) matched_driver_id
 from public.fuel_transactions f
 where f.occurred_at>=timestamptz '2026-10-01 00:00:00+08'
  and f.occurred_at<timestamptz '2027-01-01 00:00:00+08'
  and nullif(trim(f.driver_name_snapshot),'') is not null
)
insert into public.payroll_deduction_lines(
 period_month,driver_id,trip_id,source_fuel_transaction_id,deduction_type,amount_mnt,
 occurred_at,source_driver_name,vehicle_plate_snapshot,source_sheet,source_row_number,
 description,duplicate_candidate,status,review_note
)
select date_trunc('month',occurred_at at time zone 'Asia/Ulaanbaatar')::date,
 matched_driver_id,trip_id,id,'fuel',coalesce(total_mnt,source_total_mnt,litres*unit_price_mnt),
 (occurred_at at time zone 'Asia/Ulaanbaatar')::date,driver_name_snapshot,vehicle_plate_snapshot,source_sheet,source_row_number,
 'Түлшний эх баримтын санал. Шатахууны зардал жолоочийн хариуцах суутгал мөн эсэхийг тусад нь батална.',
 duplicate_candidate,'needs_review',
 case when matched_driver_id is null then 'Жолоочийн нэр бүртгэлтэй жолоочтой яг таараагүй.'
      when review_status<>'approved' or reconciliation_status<>'matched' or duplicate_candidate
       then 'Түлшний санхүүгийн тулгалт батлагдаагүй эсвэл давхардсан байна.'
      else 'Эх баримт таарсан. Жолооч хариуцах эсэхийг санхүүгээр тусад нь батална.' end
from fuel_rows where coalesce(total_mnt,source_total_mnt,litres*unit_price_mnt)>0
on conflict(source_fuel_transaction_id) where source_fuel_transaction_id is not null do nothing;

alter table public.payroll_items
 add column if not exists deductions_approved_mnt numeric(18,2) not null default 0,
 add column if not exists paid_amount_mnt numeric(18,2) not null default 0,
 add column if not exists balance_due_mnt numeric(18,2) not null default 0,
 add column if not exists payment_status text not null default 'unpaid';

create table if not exists public.payroll_payment_records(
 id uuid primary key default gen_random_uuid(),
 payroll_period_id uuid not null references public.payroll_periods(id) on delete restrict,
 driver_id uuid not null references public.fleet_drivers(id) on delete restrict,
 payment_date date not null,
 amount_mnt numeric(18,2) not null check(amount_mnt>0),
 payment_method text not null check(payment_method in ('bank_transfer','cash')),
 bank_reference text,evidence_note text,
 status text not null default 'paid' check(status in ('paid','reversed')),
 recorded_by uuid references auth.users(id) on delete set null,
 confirmed_by uuid references auth.users(id) on delete set null,
 confirmed_at timestamptz not null default now(),
 created_at timestamptz not null default now()
);
create index if not exists payroll_payment_records_period_driver_idx
 on public.payroll_payment_records(payroll_period_id,driver_id,payment_date);
create unique index if not exists payroll_payment_records_bank_ref_unique
 on public.payroll_payment_records(payroll_period_id,driver_id,bank_reference)
 where bank_reference is not null and status='paid';
alter table public.payroll_payment_records enable row level security;
grant select on public.payroll_payment_records to authenticated;
drop policy if exists payroll_payment_records_admin_read on public.payroll_payment_records;
create policy payroll_payment_records_admin_read on public.payroll_payment_records for select to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

update public.payroll_trip_lines l
set line_status='historical_settled',
 review_note=concat_ws(E'\n',nullif(l.review_note,''),'10-р сараас өмнөх тооцоог удирдлагын мэдээллээр бүрэн олгогдсон гэж түүхэн хаав. Энэ мөрийг дахин олгохгүй.'),
 updated_at=now()
from public.payroll_periods p
where p.id=l.payroll_period_id and p.period_month<date '2026-10-01'
 and l.line_status in ('needs_review','missing_amount');
