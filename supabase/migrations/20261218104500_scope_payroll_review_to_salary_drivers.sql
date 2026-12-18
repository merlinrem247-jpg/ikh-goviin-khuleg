-- Only unresolved adjustment rows linked to a salary entry block final payroll approval.
create or replace function public.approve_payroll_period(p_payroll_period_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_period public.payroll_periods%rowtype;v_unresolved integer;v_missing_salary integer;
 v_driver record;v_base numeric(18,2);v_add numeric(18,2);v_ded numeric(18,2);
 v_adv numeric(18,2);v_fuel numeric(18,2);v_other numeric(18,2);
 v_gross numeric(18,2);v_net numeric(18,2);v_count integer:=0;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 select * into v_period from public.payroll_periods where id=p_payroll_period_id for update;
 if not found or v_period.status<>'draft' then raise exception 'Ноорог сарын цалин олдсонгүй'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=v_period.period_month) then raise exception 'Энэ сар түүхэн хаалттай'; end if;
 select count(*) into v_count from public.payroll_driver_salary_entries where payroll_period_id=p_payroll_period_id and status='approved';
 if v_count=0 then raise exception 'Жолоочийн үндсэн цалинг эхлээд гараар оруулж батална уу'; end if;
 select count(*) into v_unresolved from public.payroll_driver_salary_entries where payroll_period_id=p_payroll_period_id and status='draft';
 if v_unresolved>0 then raise exception 'Үндсэн цалингийн % мөр батлагдаагүй байна',v_unresolved; end if;
 select count(*) into v_unresolved
 from public.payroll_deduction_lines d
 where d.period_month=v_period.period_month
  and d.status in ('needs_review','duplicate_review')
  and exists(
   select 1 from public.payroll_driver_salary_entries s
   where s.payroll_period_id=p_payroll_period_id and s.driver_id=d.driver_id
  );
 if v_unresolved>0 then raise exception 'Цалинтай холбогдсон суутгал/нэмэгдлийн % мөр нягтлах шаардлагатай байна',v_unresolved; end if;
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
revoke all on function public.approve_payroll_period(uuid) from public,anon;
grant execute on function public.approve_payroll_period(uuid) to authenticated;
