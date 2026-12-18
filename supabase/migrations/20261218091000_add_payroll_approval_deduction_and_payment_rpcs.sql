-- Payroll review, deduction, final approval, and payment RPCs.
create or replace function public.approve_payroll_deduction(p_deduction_id uuid,p_note text default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_line public.payroll_deduction_lines%rowtype; v_period_status text;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 select * into v_line from public.payroll_deduction_lines where id=p_deduction_id for update;
 if not found then raise exception 'Суутгалын мөр олдсонгүй'; end if;
 if v_line.status not in ('needs_review','duplicate_review') then raise exception 'Энэ суутгал батлах боломжгүй төлөвтэй байна'; end if;
 if v_line.driver_id is null then raise exception 'Жолооч тодорхойгүй байна. Эхлээд жолоочийг холбоно уу'; end if;
 select status into v_period_status from public.payroll_periods where period_month=v_line.period_month for update;
 if not found then raise exception 'Энэ сарын цалингийн ноорог эхлээд үүсгэнэ үү'; end if;
 if v_period_status<>'draft' then raise exception 'Ноорог төлөвтэй сарын суутгалыг л батална'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=v_line.period_month) then raise exception 'Түүхэн хаалттай сарын суутгалыг дахин хасахгүй'; end if;
 if v_line.duplicate_candidate then raise exception 'Давхардлын сэжигтэй эх мөрийг батлах боломжгүй'; end if;
 if v_line.deduction_type='advance' then
  if v_line.paid_at_source is null then raise exception 'Урьдчилгаа олгосон огноо тодорхойгүй. Эх баримтаар нягтална уу'; end if;
 elsif v_line.deduction_type='fuel' then
  if not exists(select 1 from public.fuel_transactions f where f.id=v_line.source_fuel_transaction_id
    and f.review_status='approved' and f.reconciliation_status='matched' and not f.duplicate_candidate) then
   raise exception 'Түлшний эх баримт санхүүгээр батлагдаагүй эсвэл давхардсан байна';
  end if;
  if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Жолооч түлшний зардлыг хариуцах болсон тайлбарыг бичнэ үү'; end if;
 elsif v_line.deduction_type='other' then
  if nullif(trim(coalesce(v_line.description,'')),'') is null or nullif(trim(coalesce(v_line.evidence_reference,'')),'') is null then
   raise exception 'Бусад суутгалын тайлбар болон эх баримтын дугаар шаардлагатай';
  end if;
 end if;
 update public.payroll_deduction_lines set status='approved',approved_by=(select auth.uid()),approved_at=now(),
  review_note=concat_ws(E'\n',nullif(review_note,''),nullif(trim(p_note),'')),updated_at=now()
 where id=p_deduction_id;
 return p_deduction_id;
end;
$$;

create or replace function public.reject_payroll_deduction(p_deduction_id uuid,p_note text)
returns uuid language plpgsql security definer set search_path=''
as $$
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Татгалзах шалтгаан бичнэ үү'; end if;
 update public.payroll_deduction_lines set status='rejected',approved_by=(select auth.uid()),approved_at=now(),
  review_note=concat_ws(E'\n',nullif(review_note,''),'Татгалзсан: '||trim(p_note)),updated_at=now()
 where id=p_deduction_id and status in ('needs_review','duplicate_review');
 if not found then raise exception 'Суутгалын мөр олдсонгүй эсвэл шийдвэрлэгдсэн байна'; end if;
 return p_deduction_id;
end;
$$;

create or replace function public.exclude_payroll_deduction(p_deduction_id uuid,p_note text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_line public.payroll_deduction_lines%rowtype;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 if nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Цалингаас хасахгүй гэж ангилах шалтгаан бичнэ үү'; end if;
 select * into v_line from public.payroll_deduction_lines where id=p_deduction_id for update;
 if not found then raise exception 'Суутгалын мөр олдсонгүй'; end if;
 if v_line.status not in ('needs_review','duplicate_review') then raise exception 'Энэ мөрийг дахин ангилах боломжгүй'; end if;
 if exists(select 1 from public.payroll_periods p where p.period_month=v_line.period_month and p.status<>'draft') then
  raise exception 'Баталсан эсвэл олгосон сарын суутгалыг өөрчлөх боломжгүй';
 end if;
 update public.payroll_deduction_lines set status='not_payroll',approved_by=(select auth.uid()),approved_at=now(),
  review_note=concat_ws(E'\n',nullif(review_note,''),'Цалингаас хасахгүй: '||trim(p_note)),updated_at=now()
 where id=p_deduction_id;
 return p_deduction_id;
end;
$$;

create or replace function public.approve_payroll_trip_line(p_payroll_trip_line_id uuid,p_salary_amount_mnt numeric)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_line public.payroll_trip_lines%rowtype;
 v_period public.payroll_periods%rowtype;
 v_total numeric(18,2);v_adv numeric(18,2);v_fuel numeric(18,2);v_other numeric(18,2);v_ded numeric(18,2);
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 if p_salary_amount_mnt is null or p_salary_amount_mnt<=0 then raise exception 'Цалингийн дүн 0-ээс их байх ёстой'; end if;
 select * into v_line from public.payroll_trip_lines where id=p_payroll_trip_line_id for update;
 if not found then raise exception 'Цалингийн рейсийн мөр олдсонгүй'; end if;
 select * into v_period from public.payroll_periods where id=v_line.payroll_period_id for update;
 if v_period.status<>'draft' then raise exception 'Ноорог төлөвтэй сард л цалингийн мөр батална'; end if;
 if v_line.line_status not in ('needs_review','missing_amount') then raise exception 'Энэ мөр аль хэдийн шийдвэрлэгдсэн байна'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=v_period.period_month) then raise exception 'Түүхэн хаалттай сарын цалинг дахин батлах боломжгүй'; end if;
 if not exists(select 1 from public.payroll_eligible_trip_driver_assignments e where e.trip_id=v_line.trip_id and e.driver_id=v_line.driver_id) then
  raise exception 'Рейсийн санхүүгийн баталгаа эсвэл жолоочийн холбоос хүчингүй болсон байна';
 end if;
 update public.payroll_trip_lines set approved_salary_amount_mnt=round(p_salary_amount_mnt,2),
  line_status='approved',reviewed_by=(select auth.uid()),reviewed_at=now(),updated_at=now() where id=v_line.id;
 select coalesce(sum(approved_salary_amount_mnt),0) into v_total from public.payroll_trip_lines
 where payroll_period_id=v_line.payroll_period_id and driver_id=v_line.driver_id and line_status='approved';
 select coalesce(sum(amount_mnt) filter(where deduction_type='advance'),0),
  coalesce(sum(amount_mnt) filter(where deduction_type='fuel'),0),
  coalesce(sum(amount_mnt) filter(where deduction_type='other'),0)
 into v_adv,v_fuel,v_other from public.payroll_deduction_lines
 where period_month=v_period.period_month and driver_id=v_line.driver_id and status='approved';
 v_ded:=v_adv+v_fuel+v_other;
 insert into public.payroll_items(
  payroll_period_id,driver_id,trip_income_mnt,advances_mnt,fuel_deduction_mnt,other_deductions_mnt,
  gross_pay_mnt,net_pay_mnt,calculation_snapshot,deductions_approved_mnt,paid_amount_mnt,balance_due_mnt,payment_status
 ) values(v_line.payroll_period_id,v_line.driver_id,v_total,v_adv,v_fuel,v_other,v_total,v_total-v_ded,
  jsonb_build_object('source','approved_payroll_trip_lines_and_deductions'),v_ded,0,v_total-v_ded,'unpaid')
 on conflict(payroll_period_id,driver_id) do update
 set trip_income_mnt=excluded.trip_income_mnt,advances_mnt=excluded.advances_mnt,
  fuel_deduction_mnt=excluded.fuel_deduction_mnt,other_deductions_mnt=excluded.other_deductions_mnt,
  gross_pay_mnt=excluded.gross_pay_mnt,net_pay_mnt=excluded.net_pay_mnt,
  deductions_approved_mnt=excluded.deductions_approved_mnt,
  balance_due_mnt=greatest(0,excluded.net_pay_mnt-coalesce(public.payroll_items.paid_amount_mnt,0)),
  payment_status=case when coalesce(public.payroll_items.paid_amount_mnt,0)>=excluded.net_pay_mnt then 'paid'
   when coalesce(public.payroll_items.paid_amount_mnt,0)>0 then 'partial' else 'unpaid' end,updated_at=now();
 return v_line.id;
end;
$$;

create or replace function public.prepare_payroll_period(p_period_month date)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_period_id uuid;v_period_status text;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 if p_period_month is null or p_period_month<>date_trunc('month',p_period_month)::date then raise exception 'Сарын эхний өдрийг сонгоно уу'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=p_period_month) then raise exception 'Энэ сар 2026-10 сараас өмнөх түүхэн хаалттай. Дахин цалин үүсгэхгүй'; end if;
 insert into public.payroll_periods(period_month,status,currency,created_by)
 values(p_period_month,'draft','MNT',(select auth.uid())) on conflict(period_month) do nothing;
 select id,status into v_period_id,v_period_status from public.payroll_periods where period_month=p_period_month for update;
 if v_period_status<>'draft' then return v_period_id; end if;
 insert into public.payroll_trip_lines as existing(
  payroll_period_id,trip_id,driver_id,source_candidate_id,source_salary_amount_mnt,
  source_advance_reference_mnt,share_ratio,line_status,source_snapshot
 )
 select v_period_id,e.trip_id,e.driver_id,e.source_candidate_id,c.source_amount_2,c.source_advance,e.share_ratio,
  case when c.source_amount_2 is null or c.source_amount_2<=0 then 'missing_amount' else 'needs_review' end,
  jsonb_build_object('trip_code',e.trip_code,'vehicle_plate',e.vehicle_plate_snapshot,'driver_name',e.driver_name,
   'payroll_month',e.payroll_month,'source_file',c.source_file,'source_sheet','Цалин',
   'source_row_number',c.source_row_number,'salary_source_column','__EMPTY_2',
   'advance_source_column','Урьдчилгаа ')
 from public.payroll_eligible_trip_driver_assignments e left join public.trip_driver_candidates c on c.id=e.source_candidate_id
 where e.payroll_month=p_period_month
 on conflict(payroll_period_id,trip_id,driver_id) do update
 set source_candidate_id=excluded.source_candidate_id,source_salary_amount_mnt=excluded.source_salary_amount_mnt,
  source_advance_reference_mnt=excluded.source_advance_reference_mnt,share_ratio=excluded.share_ratio,source_snapshot=excluded.source_snapshot,
  line_status=case when existing.line_status in ('approved','rejected','historical_settled') then existing.line_status
   when excluded.source_salary_amount_mnt is null or excluded.source_salary_amount_mnt<=0 then 'missing_amount' else 'needs_review' end,
  updated_at=now();
 return v_period_id;
end;
$$;

create or replace function public.approve_payroll_period(p_payroll_period_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_period public.payroll_periods%rowtype;v_unresolved integer;v_driver record;
 v_gross numeric(18,2);v_adv numeric(18,2);v_fuel numeric(18,2);v_other numeric(18,2);v_ded numeric(18,2);v_net numeric(18,2);
 v_driver_count integer:=0;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 select * into v_period from public.payroll_periods where id=p_payroll_period_id for update;
 if not found then raise exception 'Сарын цалингийн ноорог олдсонгүй'; end if;
 if v_period.status<>'draft' then raise exception 'Зөвхөн ноорог төлөвтэй сарыг батална'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=v_period.period_month) then raise exception 'Энэ сар түүхэн хаалттай. Дахин олголт үүсгэхгүй'; end if;
 select count(*) into v_unresolved from public.payroll_trip_lines l
 where l.payroll_period_id=p_payroll_period_id and l.line_status in ('needs_review','missing_amount');
 if v_unresolved>0 then raise exception 'Цалингийн % мөр нягтлах/дүн дутуу байна',v_unresolved; end if;
 select count(*) into v_unresolved from public.payroll_deduction_lines d
 where d.period_month=v_period.period_month and d.status in ('needs_review','duplicate_review');
 if v_unresolved>0 then raise exception 'Суутгалын % мөр нягтлах шаардлагатай байна',v_unresolved; end if;
 for v_driver in select distinct driver_id from public.payroll_trip_lines where payroll_period_id=p_payroll_period_id and line_status='approved'
 loop
  select coalesce(sum(approved_salary_amount_mnt),0) into v_gross from public.payroll_trip_lines
   where payroll_period_id=p_payroll_period_id and driver_id=v_driver.driver_id and line_status='approved';
  select coalesce(sum(amount_mnt) filter(where deduction_type='advance'),0),
   coalesce(sum(amount_mnt) filter(where deduction_type='fuel'),0),
   coalesce(sum(amount_mnt) filter(where deduction_type='other'),0)
  into v_adv,v_fuel,v_other from public.payroll_deduction_lines
   where period_month=v_period.period_month and driver_id=v_driver.driver_id and status='approved';
  v_ded:=v_adv+v_fuel+v_other;
  if v_ded>v_gross then raise exception 'Жолооч %: баталсан суутгал (%) үндсэн цалингаас (%) их байна.',v_driver.driver_id,v_ded,v_gross; end if;
  v_net:=v_gross-v_ded;
  insert into public.payroll_items(
   payroll_period_id,driver_id,trip_income_mnt,advances_mnt,fuel_deduction_mnt,other_deductions_mnt,
   gross_pay_mnt,net_pay_mnt,calculation_snapshot,deductions_approved_mnt,paid_amount_mnt,balance_due_mnt,payment_status
  ) values(
   p_payroll_period_id,v_driver.driver_id,v_gross,v_adv,v_fuel,v_other,v_gross,v_net,
   jsonb_build_object('source','payroll_trip_lines_and_approved_deductions','period_month',v_period.period_month),v_ded,0,v_net,'unpaid'
  )
  on conflict(payroll_period_id,driver_id) do update
   set trip_income_mnt=excluded.trip_income_mnt,advances_mnt=excluded.advances_mnt,
    fuel_deduction_mnt=excluded.fuel_deduction_mnt,other_deductions_mnt=excluded.other_deductions_mnt,
    gross_pay_mnt=excluded.gross_pay_mnt,net_pay_mnt=excluded.net_pay_mnt,calculation_snapshot=excluded.calculation_snapshot,
    deductions_approved_mnt=excluded.deductions_approved_mnt,
    balance_due_mnt=greatest(0,excluded.net_pay_mnt-coalesce(public.payroll_items.paid_amount_mnt,0)),
    payment_status=case when coalesce(public.payroll_items.paid_amount_mnt,0)>=excluded.net_pay_mnt then 'paid'
     when coalesce(public.payroll_items.paid_amount_mnt,0)>0 then 'partial' else 'unpaid' end,updated_at=now();
  v_driver_count:=v_driver_count+1;
 end loop;
 if v_driver_count=0 then raise exception 'Баталгаажсан жолоочийн цалинтай мөр байхгүй байна'; end if;
 update public.payroll_periods set status='approved',approved_by=(select auth.uid()),approved_at=now(),updated_at=now()
 where id=p_payroll_period_id;
 return p_payroll_period_id;
end;
$$;

create or replace function public.record_payroll_payment(
 p_payroll_period_id uuid,p_driver_id uuid,p_amount_mnt numeric,p_payment_date date,
 p_payment_method text,p_bank_reference text default null,p_evidence_note text default null
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_period public.payroll_periods%rowtype;v_item public.payroll_items%rowtype;
 v_paid numeric(18,2);v_payment_id uuid;v_left numeric(18,2);
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 select * into v_period from public.payroll_periods where id=p_payroll_period_id for update;
 if not found or v_period.status not in ('approved','paid') then raise exception 'Эхлээд сарын цалинг баталгаажуулна уу'; end if;
 if p_amount_mnt is null or p_amount_mnt<=0 or p_payment_date is null then raise exception 'Олголтын дүн болон огноог зөв оруулна уу'; end if;
 if p_payment_method not in ('bank_transfer','cash') then raise exception 'Олголтын төрлийг зөв сонгоно уу'; end if;
 if p_payment_method='bank_transfer' and nullif(trim(coalesce(p_bank_reference,'')),'') is null then raise exception 'Банкны гүйлгээний дугаар шаардлагатай'; end if;
 if p_payment_method='cash' and nullif(trim(coalesce(p_evidence_note,'')),'') is null then raise exception 'Бэлнээр олгосон баримт/тайлбар шаардлагатай'; end if;
 select * into v_item from public.payroll_items where payroll_period_id=p_payroll_period_id and driver_id=p_driver_id for update;
 if not found then raise exception 'Энэ жолоочийн батлагдсан цалингийн дүн олдсонгүй'; end if;
 select coalesce(sum(amount_mnt),0) into v_paid from public.payroll_payment_records
 where payroll_period_id=p_payroll_period_id and driver_id=p_driver_id and status='paid';
 v_left:=v_item.net_pay_mnt-v_paid;
 if p_amount_mnt>v_left then raise exception 'Олгох дүн үлдэгдлээс их байна. Үлдэгдэл: % ₮',v_left; end if;
 insert into public.payroll_payment_records(
  payroll_period_id,driver_id,payment_date,amount_mnt,payment_method,bank_reference,evidence_note,
  recorded_by,confirmed_by,confirmed_at
 ) values(
  p_payroll_period_id,p_driver_id,p_payment_date,round(p_amount_mnt,2),p_payment_method,
  nullif(trim(coalesce(p_bank_reference,'')),''),nullif(trim(coalesce(p_evidence_note,'')),''),
  (select auth.uid()),(select auth.uid()),now()
 ) returning id into v_payment_id;
 v_paid:=v_paid+round(p_amount_mnt,2);
 update public.payroll_items set paid_amount_mnt=v_paid,balance_due_mnt=greatest(0,net_pay_mnt-v_paid),
  payment_status=case when v_paid>=net_pay_mnt then 'paid' else 'partial' end,updated_at=now() where id=v_item.id;
 if not exists(select 1 from public.payroll_items where payroll_period_id=p_payroll_period_id and balance_due_mnt>0) then
  update public.payroll_periods set status='paid',paid_at=now(),updated_at=now() where id=p_payroll_period_id;
 end if;
 return v_payment_id;
end;
$$;

revoke all on function public.approve_payroll_deduction(uuid,text) from public,anon;
grant execute on function public.approve_payroll_deduction(uuid,text) to authenticated;
revoke all on function public.reject_payroll_deduction(uuid,text) from public,anon;
grant execute on function public.reject_payroll_deduction(uuid,text) to authenticated;
revoke all on function public.exclude_payroll_deduction(uuid,text) from public,anon;
grant execute on function public.exclude_payroll_deduction(uuid,text) to authenticated;
revoke all on function public.approve_payroll_trip_line(uuid,numeric) from public,anon;
grant execute on function public.approve_payroll_trip_line(uuid,numeric) to authenticated;
revoke all on function public.prepare_payroll_period(date) from public,anon;
grant execute on function public.prepare_payroll_period(date) to authenticated;
revoke all on function public.approve_payroll_period(uuid) from public,anon;
grant execute on function public.approve_payroll_period(uuid) to authenticated;
revoke all on function public.record_payroll_payment(uuid,uuid,numeric,date,text,text,text) from public,anon;
grant execute on function public.record_payroll_payment(uuid,uuid,numeric,date,text,text,text) to authenticated;
