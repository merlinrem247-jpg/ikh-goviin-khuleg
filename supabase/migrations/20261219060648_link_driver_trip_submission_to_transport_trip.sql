alter table public.driver_trip_submissions
  add column if not exists transport_trip_id uuid
  references public.transport_trips(id) on delete set null;

create unique index if not exists driver_trip_submissions_transport_trip_uidx
  on public.driver_trip_submissions(transport_trip_id)
  where transport_trip_id is not null;

create or replace function public.approve_driver_trip_submission(p_submission_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_submission public.driver_trip_submissions%rowtype;
  v_driver_id uuid;
  v_vehicle_id uuid;
  v_owner_id uuid;
  v_owner_name text;
  v_trip_id uuid;
  v_leg_id uuid;
  v_admin_id uuid;
  v_loading_at timestamptz;
begin
  v_admin_id := (select auth.uid());

  if v_admin_id is null or not exists (
    select 1 from public.profiles p
    where p.id = v_admin_id and p.role = 'admin'
  ) then
    raise exception 'Администраторын эрх шаардлагатай';
  end if;

  select *
    into v_submission
  from public.driver_trip_submissions
  where id = p_submission_id
  for update;

  if not found then
    raise exception 'Жолоочийн илгээлт олдсонгүй';
  end if;

  if v_submission.status = 'Баталгаажсан' and v_submission.transport_trip_id is not null then
    return v_submission.transport_trip_id;
  end if;

  if v_submission.status <> 'Хүлээгдэж буй' then
    raise exception 'Зөвхөн хүлээгдэж буй мэдээллийг батална';
  end if;

  if v_submission.transport_trip_id is not null then
    raise exception 'Энэ илгээлт үндсэн рейстэй аль хэдийн холбогдсон байна';
  end if;

  select d.id
    into v_driver_id
  from public.fleet_drivers d
  where d.active = true
    and (
      d.auth_user_id = v_submission.driver_user_id
      or d.driver_username = v_submission.driver_username
    )
  order by (d.auth_user_id = v_submission.driver_user_id) desc nulls last
  limit 1;

  if v_driver_id is null then
    raise exception 'Жолоочийн үндсэн бүртгэлтэй холбоос олдсонгүй. Тээврийн хэрэгсэл хэсгээс жолоочийн Auth холбоосыг шалгана уу';
  end if;

  select v.id, v.owner_id, v.owner_name_snapshot
    into v_vehicle_id, v_owner_id, v_owner_name
  from public.fleet_vehicles v
  where upper(trim(v.plate)) = upper(trim(v_submission.vehicle_plate))
    and v.is_deleted = false
  order by v.updated_at desc
  limit 1;

  v_loading_at := v_submission.loading_date::timestamp at time zone 'Asia/Ulaanbaatar';

  insert into public.transport_trips (
    trip_code,
    owner_id,
    primary_vehicle_id,
    owner_name_snapshot,
    carrier_name,
    route_name,
    transport_mode,
    status,
    loading_at,
    loaded_tons,
    notes,
    created_by,
    vehicle_plate_snapshot,
    accounting_period,
    loading_scale,
    review_status,
    calculation_check,
    calculation_method
  ) values (
    'DR-' || to_char(v_submission.loading_date, 'YYMMDD') || '-' ||
      upper(substr(replace(v_submission.id::text, '-', ''), 1, 6)),
    v_owner_id,
    v_vehicle_id,
    v_owner_name,
    'Их говийн хүлэгүүд ХХК',
    v_submission.transport_direction,
    'direct',
    'registered',
    v_loading_at,
    round(v_submission.net_weight_kg / 1000.0, 3),
    concat_ws(E'\n',
      'Жолоочийн илгээлтийн ID: ' || v_submission.id::text,
      'Буулгах пүүний газар: ' || v_submission.unloading_weighbridge,
      'Падааны зураг (Storage path): ' || v_submission.waybill_photo_path,
      'Санхүүгийн тооцоог тусад нь нягтална.'
    ),
    v_admin_id,
    upper(trim(v_submission.vehicle_plate)),
    date_trunc('month', v_submission.loading_date)::date,
    v_submission.loading_weighbridge,
    'pending',
    'needs_review',
    'needs_review'
  )
  returning id into v_trip_id;

  insert into public.transport_trip_drivers (
    trip_id, driver_id, share_ratio, assignment_source, assigned_by
  ) values (
    v_trip_id, v_driver_id, 1, 'manual', v_admin_id
  );

  insert into public.transport_trip_legs (
    trip_id, sequence_no, leg_type, vehicle_id, vehicle_plate_snapshot,
    leg_date, net_kg, loading_scale, unloading_scale, status
  ) values (
    v_trip_id, 1, 'mine', v_vehicle_id, upper(trim(v_submission.vehicle_plate)),
    v_loading_at, v_submission.net_weight_kg, v_submission.loading_weighbridge,
    v_submission.unloading_weighbridge, 'done'
  )
  returning id into v_leg_id;

  insert into public.transport_trip_leg_drivers (
    leg_id, driver_id, share_ratio
  ) values (
    v_leg_id, v_driver_id, 1
  );

  update public.driver_trip_submissions
  set status = 'Баталгаажсан',
      transport_trip_id = v_trip_id,
      admin_note = concat_ws(E'\n', nullif(admin_note, ''), 'Үндсэн рейст автоматаар холбосон. Санхүүгийн баталгаажуулалт хүлээгдэж байна.'),
      reviewed_at = now(),
      reviewed_by = v_admin_id
  where id = p_submission_id;

  return v_trip_id;
end;
$function$;

revoke all on function public.approve_driver_trip_submission(uuid) from public;
grant execute on function public.approve_driver_trip_submission(uuid) to authenticated;
