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
 insert into public.payroll_trip_lines as existing(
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
   when existing.line_status in ('approved','rejected') then existing.line_status
   when excluded.source_salary_amount_mnt is null or excluded.source_salary_amount_mnt<=0 then 'missing_amount'
   else 'needs_review' end,
  updated_at=now();
 return v_period_id;
end;
$$;
revoke all on function public.prepare_payroll_period(date) from public,anon;
grant execute on function public.prepare_payroll_period(date) to authenticated;
