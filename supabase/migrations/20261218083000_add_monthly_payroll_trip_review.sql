create table if not exists public.payroll_trip_lines (
  id uuid primary key default gen_random_uuid(),
  payroll_period_id uuid not null references public.payroll_periods(id) on delete cascade,
  trip_id uuid not null references public.transport_trips(id) on delete restrict,
  driver_id uuid not null references public.fleet_drivers(id) on delete restrict,
  source_candidate_id uuid references public.trip_driver_candidates(id) on delete set null,
  source_salary_amount_mnt numeric(18,2),
  approved_salary_amount_mnt numeric(18,2),
  source_advance_reference_mnt numeric(18,2),
  share_ratio numeric(8,6) not null default 1 check (share_ratio > 0 and share_ratio <= 1),
  line_status text not null default 'needs_review'
    check (line_status in ('needs_review','missing_amount','approved','rejected')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  source_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(payroll_period_id,trip_id,driver_id)
);
create index if not exists payroll_trip_lines_period_driver_idx on public.payroll_trip_lines(payroll_period_id,driver_id);
create index if not exists payroll_trip_lines_status_idx on public.payroll_trip_lines(payroll_period_id,line_status);

create table if not exists public.payroll_line_audit (
  id uuid primary key default gen_random_uuid(),
  payroll_trip_line_id uuid not null references public.payroll_trip_lines(id) on delete restrict,
  payroll_period_id uuid not null references public.payroll_periods(id) on delete restrict,
  trip_id uuid not null references public.transport_trips(id) on delete restrict,
  driver_id uuid not null references public.fleet_drivers(id) on delete restrict,
  old_status text,
  new_status text not null,
  old_amount_mnt numeric(18,2),
  new_amount_mnt numeric(18,2),
  review_note text,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists payroll_line_audit_period_idx on public.payroll_line_audit(payroll_period_id,changed_at desc);

alter table public.payroll_trip_lines enable row level security;
grant select,insert,update,delete on public.payroll_trip_lines to authenticated;
drop policy if exists payroll_trip_lines_admins_manage on public.payroll_trip_lines;
create policy payroll_trip_lines_admins_manage on public.payroll_trip_lines for all to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'))
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

alter table public.payroll_line_audit enable row level security;
grant select,insert on public.payroll_line_audit to authenticated;
revoke update,delete,truncate,references,trigger on public.payroll_line_audit from authenticated;
drop policy if exists payroll_line_audit_admins_read on public.payroll_line_audit;
create policy payroll_line_audit_admins_read on public.payroll_line_audit for select to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
drop policy if exists payroll_line_audit_admins_insert on public.payroll_line_audit;
create policy payroll_line_audit_admins_insert on public.payroll_line_audit for insert to authenticated
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

create or replace function public.log_payroll_trip_line_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.line_status is distinct from new.line_status
    or old.approved_salary_amount_mnt is distinct from new.approved_salary_amount_mnt then
  insert into public.payroll_line_audit(
   payroll_trip_line_id,payroll_period_id,trip_id,driver_id,
   old_status,new_status,old_amount_mnt,new_amount_mnt,review_note,changed_by
  ) values(
   new.id,new.payroll_period_id,new.trip_id,new.driver_id,old.line_status,new.line_status,
   old.approved_salary_amount_mnt,new.approved_salary_amount_mnt,new.review_note,(select auth.uid())
  );
 end if;
 return new;
end;
$$;
revoke all on function public.log_payroll_trip_line_change() from public,anon,authenticated;
drop trigger if exists audit_payroll_trip_line_change on public.payroll_trip_lines;
create trigger audit_payroll_trip_line_change after update of line_status,approved_salary_amount_mnt
on public.payroll_trip_lines for each row execute function public.log_payroll_trip_line_change();

create or replace function public.prepare_payroll_period(p_period_month date)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_period_id uuid;
 v_period_status text;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then
  raise exception 'Admin эрх шаардлагатай';
 end if;
 if p_period_month is null or p_period_month<>date_trunc('month',p_period_month)::date then
  raise exception 'Сарын эхний өдрийг сонгоно уу';
 end if;
 insert into public.payroll_periods(period_month,status,currency,created_by)
 values(p_period_month,'draft','MNT',(select auth.uid()))
 on conflict(period_month) do nothing;
 select id,status into v_period_id,v_period_status
 from public.payroll_periods where period_month=p_period_month for update;
 if v_period_status<>'draft' then
  raise exception 'Энэ сарын цалин батлагдсан эсвэл түгжигдсэн байна';
 end if;
 insert into public.payroll_trip_lines(
  payroll_period_id,trip_id,driver_id,source_candidate_id,source_salary_amount_mnt,
  source_advance_reference_mnt,share_ratio,line_status,source_snapshot
 )
 select v_period_id,e.trip_id,e.driver_id,e.source_candidate_id,c.source_amount_2,c.source_advance,e.share_ratio,
  case when c.source_amount_2 is null or c.source_amount_2<=0 then 'missing_amount' else 'needs_review' end,
  jsonb_build_object(
   'trip_code',e.trip_code,'vehicle_plate',e.vehicle_plate_snapshot,'driver_name',e.driver_name,
   'payroll_month',e.payroll_month,'source_file',c.source_file,'source_sheet','Цалин',
   'source_row_number',c.source_row_number,'salary_source_column','__EMPTY_2',
   'advance_source_column','Урьдчилгаа '
  )
 from public.payroll_eligible_trip_driver_assignments e
 left join public.trip_driver_candidates c on c.id=e.source_candidate_id
 where e.payroll_month=p_period_month
 on conflict(payroll_period_id,trip_id,driver_id) do update
 set source_candidate_id=excluded.source_candidate_id,
  source_salary_amount_mnt=excluded.source_salary_amount_mnt,
  source_advance_reference_mnt=excluded.source_advance_reference_mnt,
  share_ratio=excluded.share_ratio,source_snapshot=excluded.source_snapshot,
  line_status=case
   when public.payroll_trip_lines.line_status in ('approved','rejected') then public.payroll_trip_lines.line_status
   when excluded.source_salary_amount_mnt is null or excluded.source_salary_amount_mnt<=0 then 'missing_amount'
   else 'needs_review' end,
  updated_at=now();
 return v_period_id;
end;
$$;

create or replace function public.approve_payroll_trip_line(p_payroll_trip_line_id uuid,p_salary_amount_mnt numeric)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_line public.payroll_trip_lines%rowtype;
 v_period_status text;
 v_total numeric(18,2);
 v_advance numeric(18,2);
 v_fuel numeric(18,2);
 v_other numeric(18,2);
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then
  raise exception 'Admin эрх шаардлагатай';
 end if;
 if p_salary_amount_mnt is null or p_salary_amount_mnt<=0 then
  raise exception 'Баталгаажуулах цалингийн дүнг 0-ээс их оруулна уу';
 end if;
 select * into v_line from public.payroll_trip_lines where id=p_payroll_trip_line_id for update;
 if not found then raise exception 'Цалингийн рейсийн мөр олдсонгүй'; end if;
 select status into v_period_status from public.payroll_periods where id=v_line.payroll_period_id for update;
 if v_period_status<>'draft' then raise exception 'Ноорог төлөвтэй сард л мөр баталгаажуулж болно'; end if;
 if v_line.line_status='approved' then raise exception 'Энэ мөр аль хэдийн батлагдсан байна'; end if;
 if not exists(select 1 from public.payroll_eligible_trip_driver_assignments e where e.trip_id=v_line.trip_id and e.driver_id=v_line.driver_id) then
  raise exception 'Рейсийн санхүүгийн баталгаа эсвэл жолоочийн холбоос хүчингүй болсон байна';
 end if;
 update public.payroll_trip_lines
 set approved_salary_amount_mnt=round(p_salary_amount_mnt,2),line_status='approved',
  reviewed_by=(select auth.uid()),reviewed_at=now(),updated_at=now()
 where id=v_line.id;
 select coalesce(sum(approved_salary_amount_mnt),0) into v_total
 from public.payroll_trip_lines
 where payroll_period_id=v_line.payroll_period_id and driver_id=v_line.driver_id and line_status='approved';
 select advances_mnt,fuel_deduction_mnt,other_deductions_mnt into v_advance,v_fuel,v_other
 from public.payroll_items where payroll_period_id=v_line.payroll_period_id and driver_id=v_line.driver_id;
 v_advance:=coalesce(v_advance,0);v_fuel:=coalesce(v_fuel,0);v_other:=coalesce(v_other,0);
 insert into public.payroll_items(
  payroll_period_id,driver_id,trip_income_mnt,advances_mnt,fuel_deduction_mnt,other_deductions_mnt,
  gross_pay_mnt,net_pay_mnt,calculation_snapshot
 ) values(
  v_line.payroll_period_id,v_line.driver_id,v_total,v_advance,v_fuel,v_other,
  v_total,v_total-v_advance-v_fuel-v_other,
  jsonb_build_object('source','approved_payroll_trip_lines','calculation','sum of approved per-trip salary amounts')
 )
 on conflict(payroll_period_id,driver_id) do update
 set trip_income_mnt=excluded.trip_income_mnt,gross_pay_mnt=excluded.gross_pay_mnt,
  net_pay_mnt=excluded.net_pay_mnt,calculation_snapshot=excluded.calculation_snapshot,updated_at=now();
 return v_line.id;
end;
$$;

revoke all on function public.prepare_payroll_period(date) from public,anon;
grant execute on function public.prepare_payroll_period(date) to authenticated;
revoke all on function public.approve_payroll_trip_line(uuid,numeric) from public,anon;
grant execute on function public.approve_payroll_trip_line(uuid,numeric) to authenticated;
