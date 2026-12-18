create or replace function public.confirm_trip_driver_candidate(p_candidate_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.trip_driver_candidates%rowtype;
  resolved_driver_id uuid;
  safe_account text;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  ) then
    raise exception 'Admin эрх шаардлагатай';
  end if;

  select * into c
  from public.trip_driver_candidates
  where id = p_candidate_id
  for update;

  if not found then
    raise exception 'Жолоочийн санал олдсонгүй';
  end if;

  if c.candidate_status <> 'suggested'
     or c.salary_match_count <> 1
     or c.trip_match_count <> 1 then
    raise exception 'Энэ холбоос тодорхой бус тул автоматаар холбох боломжгүй';
  end if;

  if c.source_driver_name is null
     or c.source_driver_name ~ '[/,;]'
     or lower(trim(c.source_driver_name)) in ('хэнмэдэх','тодорхойгүй','unknown','-','—') then
    raise exception 'Жолоочийн нэр тодорхойгүй байна';
  end if;

  safe_account := case
    when c.source_bank_account_raw ~ '^[0-9]{8,20}$'
    then c.source_bank_account_raw
    else null
  end;

  select id into resolved_driver_id
  from public.fleet_drivers
  where legacy_key = c.suggested_driver_legacy_key;

  if resolved_driver_id is null then
    select id into resolved_driver_id
    from public.fleet_drivers
    where lower(trim(full_name)) = lower(trim(c.source_driver_name))
      and bank_account is not distinct from safe_account
    order by created_at
    limit 1;
  end if;

  if resolved_driver_id is null then
    insert into public.fleet_drivers(full_name, bank_account, legacy_key, active)
    values(trim(c.source_driver_name), safe_account, c.suggested_driver_legacy_key, true)
    returning id into resolved_driver_id;
  end if;

  if exists (
    select 1 from public.transport_trip_drivers d
    where d.trip_id = c.trip_id and d.driver_id <> resolved_driver_id
  ) then
    raise exception 'Энэ рейст өөр жолооч аль хэдийн холбогдсон байна. Гараар нягтална уу';
  end if;

  insert into public.transport_trip_drivers(
    trip_id,driver_id,share_ratio,source_candidate_id,assignment_source,assigned_by
  )
  values(
    c.trip_id,resolved_driver_id,1,c.id,'salary_excel_match',(select auth.uid())
  )
  on conflict(trip_id,driver_id) do update
  set source_candidate_id = excluded.source_candidate_id,
      assignment_source = excluded.assignment_source,
      assigned_by = excluded.assigned_by,
      assigned_at = now();

  update public.trip_driver_candidates
  set candidate_status = 'confirmed',
      driver_id = resolved_driver_id,
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      review_note = concat_ws(E'\n',nullif(review_note,''),'Цалингийн Excel-ийн ганц таарсан мөрөөр жолоочийг урьдчилан холбосон. Рейс санхүүгээр батлагдтал цалинд орохгүй.'),
      updated_at = now()
  where id = c.id;

  return resolved_driver_id;
end;
$$;

create or replace function public.assign_unmatched_trip_driver(p_candidate_id uuid,p_driver_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.trip_driver_candidates%rowtype;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  ) then
    raise exception 'Admin эрх шаардлагатай';
  end if;

  select * into c
  from public.trip_driver_candidates
  where id = p_candidate_id
  for update;

  if not found then
    raise exception 'Рейсийн жолоочийн мөр олдсонгүй';
  end if;

  if c.candidate_status not in ('unmatched','needs_review') then
    raise exception 'Зөвхөн нягтлах шаардлагатай мөрийг гараар холбож болно';
  end if;

  if not exists (
    select 1 from public.fleet_drivers
    where id = p_driver_id and active = true
  ) then
    raise exception 'Идэвхтэй жолооч сонгоно уу';
  end if;

  if exists (
    select 1 from public.transport_trip_drivers d
    where d.trip_id = c.trip_id and d.driver_id <> p_driver_id
  ) then
    raise exception 'Энэ рейст өөр жолооч аль хэдийн холбогдсон байна. Гараар нягтална уу';
  end if;

  insert into public.transport_trip_drivers(
    trip_id,driver_id,share_ratio,source_candidate_id,assignment_source,assigned_by
  )
  values(
    c.trip_id,p_driver_id,1,c.id,'manual',(select auth.uid())
  )
  on conflict(trip_id,driver_id) do update
  set source_candidate_id = excluded.source_candidate_id,
      assignment_source = 'manual',
      assigned_by = excluded.assigned_by,
      assigned_at = now();

  update public.trip_driver_candidates
  set candidate_status = 'confirmed',
      driver_id = p_driver_id,
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      review_note = concat_ws(E'\n',nullif(review_note,''),'Админ гараар сонгож жолоочийг урьдчилан холбосон. Рейс санхүүгээр батлагдтал цалинд орохгүй.'),
      updated_at = now()
  where id = c.id;

  return p_driver_id;
end;
$$;

revoke all on function public.confirm_trip_driver_candidate(uuid) from public,anon;
grant execute on function public.confirm_trip_driver_candidate(uuid) to authenticated;
revoke all on function public.assign_unmatched_trip_driver(uuid,uuid) from public,anon;
grant execute on function public.assign_unmatched_trip_driver(uuid,uuid) to authenticated;

create or replace view public.payroll_eligible_trip_driver_assignments
with (security_invoker = true)
as
select
  t.id as trip_id,
  t.trip_code,
  coalesce(
    t.accounting_period,
    date_trunc('month',coalesce(t.unloading_at,t.loading_at) at time zone 'Asia/Ulaanbaatar')::date
  ) as payroll_month,
  t.review_status as trip_review_status,
  t.vehicle_plate_snapshot,
  t.owner_id,
  t.owner_name_snapshot,
  t.loaded_tons,
  t.unloaded_tons,
  t.transport_fee_mnt,
  t.net_income_mnt,
  t.owner_payout_mnt,
  td.driver_id,
  d.full_name as driver_name,
  td.share_ratio,
  td.assignment_source,
  td.source_candidate_id,
  td.assigned_at
from public.transport_trips t
join public.transport_trip_drivers td on td.trip_id = t.id
join public.fleet_drivers d on d.id = td.driver_id
where t.review_status = 'approved'
  and d.active = true;

grant select on public.payroll_eligible_trip_driver_assignments to authenticated;

comment on view public.payroll_eligible_trip_driver_assignments is
'Payroll source view: only finance-approved trips with an active, explicitly assigned driver are included. Driver linking before finance approval is allowed but never appears in this view until the trip is approved.';
