-- Manual monthly base salary entry and payroll adjustments.
alter table public.payroll_items
 add column if not exists base_salary_mnt numeric(18,2) not null default 0,
 add column if not exists additions_mnt numeric(18,2) not null default 0;

alter table public.payroll_deduction_lines
 add column if not exists effect text not null default 'deduct';
alter table public.payroll_deduction_lines drop constraint if exists payroll_deduction_lines_effect_check;
alter table public.payroll_deduction_lines add constraint payroll_deduction_lines_effect_check
 check(effect in ('deduct','add'));

create table if not exists public.payroll_driver_salary_entries(
 id uuid primary key default gen_random_uuid(),
 payroll_period_id uuid not null references public.payroll_periods(id) on delete restrict,
 period_month date not null,
 driver_id uuid not null references public.fleet_drivers(id) on delete restrict,
 base_salary_mnt numeric(18,2) not null check(base_salary_mnt>0),
 note text,
 status text not null default 'draft' check(status in ('draft','approved','rejected')),
 created_by uuid references auth.users(id) on delete set null,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(payroll_period_id,driver_id)
);
create index if not exists payroll_driver_salary_period_idx
 on public.payroll_driver_salary_entries(payroll_period_id,status,driver_id);
alter table public.payroll_driver_salary_entries enable row level security;
grant select,insert,update on public.payroll_driver_salary_entries to authenticated;
drop policy if exists payroll_driver_salary_entries_admin_manage on public.payroll_driver_salary_entries;
create policy payroll_driver_salary_entries_admin_manage on public.payroll_driver_salary_entries for all to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'))
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

create table if not exists public.payroll_driver_salary_audit(
 id uuid primary key default gen_random_uuid(),
 salary_entry_id uuid not null references public.payroll_driver_salary_entries(id) on delete restrict,
 payroll_period_id uuid not null references public.payroll_periods(id) on delete restrict,
 driver_id uuid not null references public.fleet_drivers(id) on delete restrict,
 old_amount_mnt numeric(18,2),
 new_amount_mnt numeric(18,2) not null,
 old_status text,
 new_status text not null,
 note text,
 changed_by uuid references auth.users(id) on delete set null,
 changed_at timestamptz not null default now()
);
alter table public.payroll_driver_salary_audit enable row level security;
grant select on public.payroll_driver_salary_audit to authenticated;
drop policy if exists payroll_driver_salary_audit_admin_read on public.payroll_driver_salary_audit;
create policy payroll_driver_salary_audit_admin_read on public.payroll_driver_salary_audit for select to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));

create or replace function public.log_payroll_driver_salary_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if tg_op='INSERT' then
  insert into public.payroll_driver_salary_audit(
   salary_entry_id,payroll_period_id,driver_id,new_amount_mnt,new_status,note,changed_by
  ) values(new.id,new.payroll_period_id,new.driver_id,new.base_salary_mnt,new.status,new.note,(select auth.uid()));
 elsif old.base_salary_mnt is distinct from new.base_salary_mnt or old.status is distinct from new.status then
  insert into public.payroll_driver_salary_audit(
   salary_entry_id,payroll_period_id,driver_id,old_amount_mnt,new_amount_mnt,old_status,new_status,note,changed_by
  ) values(new.id,new.payroll_period_id,new.driver_id,old.base_salary_mnt,new.base_salary_mnt,
   old.status,new.status,new.note,(select auth.uid()));
 end if;
 return new;
end;
$$;
revoke all on function public.log_payroll_driver_salary_change() from public,anon,authenticated;
drop trigger if exists audit_payroll_driver_salary_change on public.payroll_driver_salary_entries;
create trigger audit_payroll_driver_salary_change
after insert or update of base_salary_mnt,status on public.payroll_driver_salary_entries
for each row execute function public.log_payroll_driver_salary_change();

create or replace function public.save_payroll_driver_salary(
 p_payroll_period_id uuid,p_driver_id uuid,p_base_salary_mnt numeric,p_note text default null
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_period public.payroll_periods%rowtype;v_id uuid;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 if p_base_salary_mnt is null or p_base_salary_mnt<=0 then raise exception 'Үндсэн цалин 0-ээс их байх ёстой'; end if;
 select * into v_period from public.payroll_periods where id=p_payroll_period_id for update;
 if not found or v_period.status<>'draft' then raise exception 'Зөвхөн ноорог сарын цалинг засаж болно'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=v_period.period_month) then raise exception 'Түүхэн хаалттай сарыг өөрчлөхгүй'; end if;
 if not exists(select 1 from public.fleet_drivers d where d.id=p_driver_id and d.active=true) then raise exception 'Идэвхтэй жолооч сонгоно уу'; end if;
 insert into public.payroll_driver_salary_entries(
  payroll_period_id,period_month,driver_id,base_salary_mnt,note,status,created_by,reviewed_by,reviewed_at
 ) values(p_payroll_period_id,v_period.period_month,p_driver_id,round(p_base_salary_mnt,2),
  nullif(trim(coalesce(p_note,'')),''),'draft',(select auth.uid()),null,null)
 on conflict(payroll_period_id,driver_id) do update
 set base_salary_mnt=excluded.base_salary_mnt,note=excluded.note,status='draft',
  reviewed_by=null,reviewed_at=null,updated_at=now()
 returning id into v_id;
 return v_id;
end;
$$;

create or replace function public.approve_payroll_driver_salary(p_salary_entry_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_entry public.payroll_driver_salary_entries%rowtype;v_status text;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 select * into v_entry from public.payroll_driver_salary_entries where id=p_salary_entry_id for update;
 if not found then raise exception 'Үндсэн цалингийн мөр олдсонгүй'; end if;
 select status into v_status from public.payroll_periods where id=v_entry.payroll_period_id for update;
 if v_status<>'draft' then raise exception 'Зөвхөн ноорог сарын цалинг батална'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=v_entry.period_month) then raise exception 'Түүхэн хаалттай сарын цалинг батлахгүй'; end if;
 update public.payroll_driver_salary_entries
 set status='approved',reviewed_by=(select auth.uid()),reviewed_at=now(),updated_at=now()
 where id=p_salary_entry_id;
 return p_salary_entry_id;
end;
$$;

create or replace function public.approve_payroll_deduction(p_deduction_id uuid,p_note text default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_line public.payroll_deduction_lines%rowtype;v_period_status text;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 select * into v_line from public.payroll_deduction_lines where id=p_deduction_id for update;
 if not found then raise exception 'Тохируулгын мөр олдсонгүй'; end if;
 if v_line.status not in ('needs_review','duplicate_review') then raise exception 'Энэ мөрийг батлах боломжгүй төлөвтэй байна'; end if;
 if v_line.driver_id is null then raise exception 'Жолооч тодорхойгүй байна'; end if;
 select status into v_period_status from public.payroll_periods where period_month=v_line.period_month for update;
 if not found or v_period_status<>'draft' then raise exception 'Ноорог сарын тохируулгыг л батална'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=v_line.period_month) then raise exception 'Түүхэн хаалттай сарын тохируулгыг өөрчлөхгүй'; end if;
 if v_line.duplicate_candidate then raise exception 'Давхардлын сэжигтэй эх мөрийг эхлээд шалгана'; end if;
 if v_line.deduction_type='advance' and v_line.effect<>'deduct' then raise exception 'Урьдчилгаа нь зөвхөн суутгал байна'; end if;
 if v_line.deduction_type='fuel' then
  if v_line.effect<>'deduct' then raise exception 'Түлш нь зөвхөн суутгал байна'; end if;
  if not exists(select 1 from public.fuel_transactions f where f.id=v_line.source_fuel_transaction_id and f.review_status='approved' and f.reconciliation_status='matched' and not f.duplicate_candidate) then
   raise exception 'Түлшний эх баримт санхүүгээр батлагдаагүй эсвэл давхардсан байна';
  end if;
  if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Жолооч түлшийг хариуцах шалтгаан бичнэ үү'; end if;
 end if;
 if v_line.deduction_type='other' and (
  nullif(trim(coalesce(v_line.description,'')),'') is null or
  nullif(trim(coalesce(v_line.evidence_reference,'')),'') is null
 ) then raise exception 'Тохируулгын тайлбар болон эх баримтын дугаар шаардлагатай'; end if;
 update public.payroll_deduction_lines
 set status='approved',approved_by=(select auth.uid()),approved_at=now(),
  review_note=concat_ws(E'\n',nullif(review_note,''),nullif(trim(p_note),'')),updated_at=now()
 where id=p_deduction_id;
 return p_deduction_id;
end;
$$;

create or replace function public.approve_payroll_period(p_payroll_period_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_period public.payroll_periods%rowtype;v_unresolved integer;v_missing_salary integer;
 v_driver record;v_base numeric(18,2);v_add numeric(18,2);v_ded numeric(18,2);v_adv numeric(18,2);v_fuel numeric(18,2);v_other numeric(18,2);v_gross numeric(18,2);v_net numeric(18,2);v_count integer:=0;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 select * into v_period from public.payroll_periods where id=p_payroll_period_id for update;
 if not found or v_period.status<>'draft' then raise exception 'Ноорог сарын цалин олдсонгүй'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=v_period.period_month) then raise exception 'Энэ сар түүхэн хаалттай'; end if;
 select count(*) into v_count from public.payroll_driver_salary_entries where payroll_period_id=p_payroll_period_id and status='approved';
 if v_count=0 then raise exception 'Жолоочийн үндсэн цалинг эхлээд гараар оруулж батална уу'; end if;
 select count(*) into v_unresolved from public.payroll_driver_salary_entries where payroll_period_id=p_payroll_period_id and status='draft';
 if v_unresolved>0 then raise exception 'Үндсэн цалингийн % мөр батлагдаагүй байна',v_unresolved; end if;
 select count(*) into v_unresolved from public.payroll_deduction_lines d
 where d.period_month=v_period.period_month and d.status in ('needs_review','duplicate_review');
 if v_unresolved>0 then raise exception 'Суутгал/нэмэгдлийн % мөр нягтлах шаардлагатай байна',v_unresolved; end if;
 select count(distinct d.driver_id) into v_missing_salary
 from public.payroll_deduction_lines d
 where d.period_month=v_period.period_month and d.status='approved'
 and not exists(select 1 from public.payroll_driver_salary_entries s where s.payroll_period_id=p_payroll_period_id and s.driver_id=d.driver_id and s.status='approved');
 if v_missing_salary>0 then raise exception 'Суутгал/нэмэгдэлтэй % жолоочийн үндсэн цалин ороогүй байна',v_missing_salary; end if;

 for v_driver in
  select s.driver_id,s.base_salary_mnt
  from public.payroll_driver_salary_entries s
  where s.payroll_period_id=p_payroll_period_id and s.status='approved'
 loop
  v_base:=v_driver.base_salary_mnt;
  select coalesce(sum(amount_mnt) filter(where effect='add'),0),
         coalesce(sum(amount_mnt) filter(where effect='deduct'),0),
         coalesce(sum(amount_mnt) filter(where effect='deduct' and deduction_type='advance'),0),
         coalesce(sum(amount_mnt) filter(where effect='deduct' and deduction_type='fuel'),0),
         coalesce(sum(amount_mnt) filter(where effect='deduct' and deduction_type='other'),0)
  into v_add,v_ded,v_adv,v_fuel,v_other
  from public.payroll_deduction_lines
  where period_month=v_period.period_month and driver_id=v_driver.driver_id and status='approved';
  v_gross:=v_base+v_add;
  if v_ded>v_gross then raise exception 'Жолоочийн суутгал үндсэн цалин + нэмэгдлээс их байна. Жолооч: %',v_driver.driver_id; end if;
  v_net:=v_gross-v_ded;
  insert into public.payroll_items(
   payroll_period_id,driver_id,trip_income_mnt,base_salary_mnt,additions_mnt,
   advances_mnt,fuel_deduction_mnt,other_deductions_mnt,gross_pay_mnt,net_pay_mnt,
   calculation_snapshot,deductions_approved_mnt,paid_amount_mnt,balance_due_mnt,payment_status
  ) values(
   p_payroll_period_id,v_driver.driver_id,v_base,v_base,v_add,v_adv,v_fuel,v_other,v_gross,v_net,
   jsonb_build_object('source','manual_driver_salary_and_approved_adjustments','period_month',v_period.period_month,
    'formula','base salary + approved additions - approved deductions'),
   v_ded,0,v_net,'unpaid'
  )
  on conflict(payroll_period_id,driver_id) do update
  set trip_income_mnt=excluded.trip_income_mnt,base_salary_mnt=excluded.base_salary_mnt,
   additions_mnt=excluded.additions_mnt,advances_mnt=excluded.advances_mnt,
   fuel_deduction_mnt=excluded.fuel_deduction_mnt,other_deductions_mnt=excluded.other_deductions_mnt,
   gross_pay_mnt=excluded.gross_pay_mnt,net_pay_mnt=excluded.net_pay_mnt,
   calculation_snapshot=excluded.calculation_snapshot,deductions_approved_mnt=excluded.deductions_approved_mnt,
   balance_due_mnt=greatest(0,excluded.net_pay_mnt-coalesce(public.payroll_items.paid_amount_mnt,0)),
   payment_status=case when coalesce(public.payroll_items.paid_amount_mnt,0)>=excluded.net_pay_mnt then 'paid'
    when coalesce(public.payroll_items.paid_amount_mnt,0)>0 then 'partial' else 'unpaid' end,updated_at=now();
 end loop;
 update public.payroll_periods set status='approved',approved_by=(select auth.uid()),approved_at=now(),updated_at=now()
 where id=p_payroll_period_id;
 return p_payroll_period_id;
end;
$$;

revoke all on function public.save_payroll_driver_salary(uuid,uuid,numeric,text) from public,anon;
grant execute on function public.save_payroll_driver_salary(uuid,uuid,numeric,text) to authenticated;
revoke all on function public.approve_payroll_driver_salary(uuid) from public,anon;
grant execute on function public.approve_payroll_driver_salary(uuid) to authenticated;
revoke all on function public.approve_payroll_deduction(uuid,text) from public,anon;
grant execute on function public.approve_payroll_deduction(uuid,text) to authenticated;
revoke all on function public.approve_payroll_period(uuid) from public,anon;
grant execute on function public.approve_payroll_period(uuid) to authenticated;