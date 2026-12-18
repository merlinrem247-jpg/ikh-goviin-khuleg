create table if not exists public.trip_driver_candidates (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.transport_trips(id) on delete cascade,
  source_import_id uuid references public.transport_excel_imports(id) on delete restrict,
  source_row_number integer,
  source_file text,
  source_date date,
  source_vehicle_plate text,
  source_trip_type text,
  source_driver_name text,
  source_bank_account_raw text,
  source_phone_or_reg_raw text,
  source_loaded_tons numeric(14,3),
  source_unloaded_tons numeric(14,3),
  source_amount_1 numeric(18,2),
  source_amount_2 numeric(18,2),
  source_amount_3 numeric(18,2),
  source_advance numeric(18,2),
  source_paid_date_raw text,
  source_rate numeric(18,4),
  trip_match_count smallint not null default 1,
  salary_match_count smallint not null default 1,
  candidate_status text not null default 'needs_review'
    check (candidate_status in ('suggested','needs_review','unmatched','confirmed','rejected')),
  match_method text not null,
  suggested_driver_legacy_key text,
  driver_id uuid references public.fleet_drivers(id) on delete set null,
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(source_import_id,trip_id)
);
create index if not exists trip_driver_candidates_trip_idx on public.trip_driver_candidates(trip_id);
create index if not exists trip_driver_candidates_status_idx on public.trip_driver_candidates(candidate_status,created_at desc);
create index if not exists trip_driver_candidates_name_idx on public.trip_driver_candidates(lower(source_driver_name));

create table if not exists public.transport_trip_drivers (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.transport_trips(id) on delete cascade,
  driver_id uuid not null references public.fleet_drivers(id) on delete restrict,
  share_ratio numeric(8,6) not null default 1 check (share_ratio > 0 and share_ratio <= 1),
  source_candidate_id uuid unique references public.trip_driver_candidates(id) on delete set null,
  assignment_source text not null default 'manual' check (assignment_source in ('salary_excel_match','manual')),
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(trip_id,driver_id)
);
create index if not exists transport_trip_drivers_driver_idx on public.transport_trip_drivers(driver_id,trip_id);

create table if not exists public.trip_driver_assignment_audit (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid references public.trip_driver_candidates(id) on delete set null,
  trip_id uuid not null references public.transport_trips(id) on delete cascade,
  driver_id uuid references public.fleet_drivers(id) on delete set null,
  old_status text,
  new_status text not null,
  note text,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists trip_driver_assignment_audit_trip_idx on public.trip_driver_assignment_audit(trip_id,changed_at desc);

do $$
declare t text;
begin
  foreach t in array array['trip_driver_candidates','transport_trip_drivers','trip_driver_assignment_audit'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('drop policy if exists %I on public.%I',t||'_admins_manage',t);
    execute format('create policy %I on public.%I for all to authenticated using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role=''admin'')) with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role=''admin''))',t||'_admins_manage',t);
  end loop;
end $$;

with salary_raw as (
  select i.id,i.row_number,i.source_file,i.row_data d,
    upper(regexp_replace(trim(coalesce(i.row_data->>'Буулгасан огноо','')),'[[:space:]‐‑‒–—-]+','','g')) as plate_key,
    case when trim(coalesce(i.row_data->>'Ачсан огноо','')) ~ '^\d{4}-\d{2}-\d{2}$'
      then to_date(trim(i.row_data->>'Ачсан огноо'),'YYYY-MM-DD') end as source_date,
    nullif(trim(i.row_data->>'Бодогсон нийт юань'),'') as driver_name,
    nullif(trim(i.row_data->>'Жолоочийн нэрс'),'') as account_raw,
    case when regexp_replace(trim(coalesce(i.row_data->>'Ачсан тн','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>'Ачсан тн'),'[, ]','','g')::numeric end as loaded_tons,
    case when regexp_replace(trim(coalesce(i.row_data->>'Буулгасан тн','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>'Буулгасан тн'),'[, ]','','g')::numeric end as unloaded_tons,
    case when regexp_replace(trim(coalesce(i.row_data->>'__EMPTY_1','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>'__EMPTY_1'),'[, ]','','g')::numeric end as amount_1,
    case when regexp_replace(trim(coalesce(i.row_data->>'__EMPTY_2','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>'__EMPTY_2'),'[, ]','','g')::numeric end as amount_2,
    case when regexp_replace(trim(coalesce(i.row_data->>'Буудал','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>'Буудал'),'[, ]','','g')::numeric end as amount_3,
    case when regexp_replace(trim(coalesce(i.row_data->>'Урьдчилгаа ','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>'Урьдчилгаа '),'[, ]','','g')::numeric end as advance_amount,
    nullif(trim(i.row_data->>' Олгосон мөнгө '),'') as paid_date_raw,
    case when regexp_replace(trim(coalesce(i.row_data->>'Бодогдсон юань','')),'[, ]','','g') ~ '^-?[0-9]+(\.[0-9]+)?$'
      then regexp_replace(trim(i.row_data->>'Бодогдсон юань'),'[, ]','','g')::numeric end as rate_value,
    nullif(trim(i.row_data->>'__EMPTY'),'') as trip_type,
    nullif(trim(i.row_data->>'Утас'),'') as phone_or_reg
  from public.transport_excel_imports i
  where i.sheet_name='Цалин' and i.source_file='2026 Нийт рейс.xlsx'
),
matches as (
  select s.*,t.id as trip_id,
    count(*) over(partition by t.id) as salary_match_count,
    count(*) over(partition by s.id) as trip_match_count
  from salary_raw s
  join public.transport_trips t
    on s.plate_key=upper(regexp_replace(trim(t.vehicle_plate_snapshot),'[[:space:]‐‑‒–—-]+','','g'))
   and s.source_date=(t.loading_at at time zone 'Asia/Ulaanbaatar')::date
),
prepared as (
  select *,
    case
      when trip_match_count=1 and salary_match_count=1
       and driver_name is not null and driver_name !~ '[/,;]'
       and lower(trim(driver_name)) not in ('хэнмэдэх','тодорхойгүй','unknown','-','—')
      then 'suggested' else 'needs_review'
    end as initial_status,
    case when driver_name is not null and driver_name !~ '[/,;]'
      then 'legacy-salary:'||md5(lower(trim(driver_name))||'|'||coalesce(account_raw,''))
      else null end as legacy_driver_key
  from matches
)
insert into public.trip_driver_candidates(
 trip_id,source_import_id,source_row_number,source_file,source_date,source_vehicle_plate,source_trip_type,
 source_driver_name,source_bank_account_raw,source_phone_or_reg_raw,source_loaded_tons,source_unloaded_tons,
 source_amount_1,source_amount_2,source_amount_3,source_advance,source_paid_date_raw,source_rate,
 trip_match_count,salary_match_count,candidate_status,match_method,suggested_driver_legacy_key
)
select trip_id,id,row_number,source_file,source_date,nullif(trim(d->>'Буулгасан огноо'),''),
 trip_type,driver_name,account_raw,phone_or_reg,loaded_tons,unloaded_tons,amount_1,amount_2,amount_3,
 advance_amount,paid_date_raw,rate_value,trip_match_count,salary_match_count,initial_status,
 'vehicle_plate+local_loading_date',legacy_driver_key
from prepared
on conflict(source_import_id,trip_id) do nothing;

insert into public.trip_driver_candidates(
 trip_id,source_driver_name,source_vehicle_plate,source_date,trip_match_count,salary_match_count,
 candidate_status,match_method,review_note
)
select t.id,null,t.vehicle_plate_snapshot,(t.loading_at at time zone 'Asia/Ulaanbaatar')::date,
 0,0,'unmatched','no_exact_salary_plate_date_match',
 'Цалингийн Excel-д энэ машины дугаар + ачилтын огноогоор яг таарсан мөр олдсонгүй.'
from public.transport_trips t
where not exists(select 1 from public.trip_driver_candidates c where c.trip_id=t.id)
on conflict do nothing;

create or replace function public.log_trip_driver_candidate_change()
returns trigger language plpgsql
set search_path=''
as $$
begin
 if old.candidate_status is distinct from new.candidate_status then
  insert into public.trip_driver_assignment_audit(candidate_id,trip_id,driver_id,old_status,new_status,note,changed_by)
  values(new.id,new.trip_id,new.driver_id,old.candidate_status,new.candidate_status,new.review_note,(select auth.uid()));
 end if;
 return new;
end;
$$;
revoke all on function public.log_trip_driver_candidate_change() from public,anon,authenticated;
drop trigger if exists audit_trip_driver_candidate_status on public.trip_driver_candidates;
create trigger audit_trip_driver_candidate_status
after update of candidate_status on public.trip_driver_candidates
for each row execute function public.log_trip_driver_candidate_change();

create or replace function public.confirm_trip_driver_candidate(p_candidate_id uuid)
returns uuid language plpgsql security definer
set search_path=''
as $$
declare
 c public.trip_driver_candidates%rowtype;
 trip_status text;
 resolved_driver_id uuid;
 safe_account text;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then
   raise exception 'Admin эрх шаардлагатай';
 end if;
 select * into c from public.trip_driver_candidates where id=p_candidate_id for update;
 if not found then raise exception 'Жолоочийн санал олдсонгүй'; end if;
 if c.candidate_status<>'suggested' or c.salary_match_count<>1 or c.trip_match_count<>1 then
   raise exception 'Энэ холбоос тодорхой бус тул автоматаар батлах боломжгүй';
 end if;
 if c.source_driver_name is null or c.source_driver_name ~ '[/,;]' or lower(trim(c.source_driver_name)) in ('хэнмэдэх','тодорхойгүй','unknown','-','—') then
   raise exception 'Жолоочийн нэр тодорхойгүй байна';
 end if;
 select review_status into trip_status from public.transport_trips where id=c.trip_id for update;
 if trip_status is distinct from 'approved' then
   raise exception 'Эхлээд рейсийг санхүүгээр баталгаажуулна уу';
 end if;
 safe_account:=case when c.source_bank_account_raw ~ '^[0-9]{8,20}$' then c.source_bank_account_raw else null end;
 select id into resolved_driver_id from public.fleet_drivers where legacy_key=c.suggested_driver_legacy_key;
 if resolved_driver_id is null then
   select id into resolved_driver_id from public.fleet_drivers
   where lower(trim(full_name))=lower(trim(c.source_driver_name))
     and bank_account is not distinct from safe_account
   order by created_at limit 1;
 end if;
 if resolved_driver_id is null then
   insert into public.fleet_drivers(full_name,bank_account,legacy_key,active)
   values(trim(c.source_driver_name),safe_account,c.suggested_driver_legacy_key,true)
   returning id into resolved_driver_id;
 end if;
 if exists(select 1 from public.transport_trip_drivers d where d.trip_id=c.trip_id and d.driver_id<>resolved_driver_id) then
   raise exception 'Энэ рейст өөр жолооч аль хэдийн холбогдсон байна. Гараар нягтална уу';
 end if;
 insert into public.transport_trip_drivers(trip_id,driver_id,share_ratio,source_candidate_id,assignment_source,assigned_by)
 values(c.trip_id,resolved_driver_id,1,c.id,'salary_excel_match',(select auth.uid()))
 on conflict(trip_id,driver_id) do update
 set source_candidate_id=excluded.source_candidate_id,assignment_source=excluded.assignment_source,
     assigned_by=excluded.assigned_by,assigned_at=now();
 update public.trip_driver_candidates
 set candidate_status='confirmed',driver_id=resolved_driver_id,reviewed_by=(select auth.uid()),
     reviewed_at=now(),review_note=coalesce(review_note,'') || case when review_note is null then 'Цалингийн Excel-ийн яг таарсан мөрөөр баталгаажуулсан' else E'\nЦалингийн Excel-ийн яг таарсан мөрөөр баталгаажуулсан' end,
     updated_at=now()
 where id=c.id;
 return resolved_driver_id;
end;
$$;
revoke all on function public.confirm_trip_driver_candidate(uuid) from public,anon;
grant execute on function public.confirm_trip_driver_candidate(uuid) to authenticated;

create or replace function public.assign_unmatched_trip_driver(p_candidate_id uuid,p_driver_id uuid)
returns uuid language plpgsql security definer
set search_path=''
as $$
declare
 c public.trip_driver_candidates%rowtype;
 trip_status text;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then
   raise exception 'Admin эрх шаардлагатай';
 end if;
 select * into c from public.trip_driver_candidates where id=p_candidate_id for update;
 if not found then raise exception 'Рейсийн жолоочийн мөр олдсонгүй'; end if;
 if c.candidate_status not in ('unmatched','needs_review') then
   raise exception 'Зөвхөн нягтлах шаардлагатай мөрийг гараар холбож болно';
 end if;
 select review_status into trip_status from public.transport_trips where id=c.trip_id for update;
 if trip_status is distinct from 'approved' then
   raise exception 'Эхлээд рейсийг санхүүгээр баталгаажуулна уу';
 end if;
 if not exists(select 1 from public.fleet_drivers where id=p_driver_id and active=true) then
   raise exception 'Идэвхтэй жолооч сонгоно уу';
 end if;
 if exists(select 1 from public.transport_trip_drivers d where d.trip_id=c.trip_id and d.driver_id<>p_driver_id) then
   raise exception 'Энэ рейст өөр жолооч аль хэдийн холбогдсон байна. Гараар нягтална уу';
 end if;
 insert into public.transport_trip_drivers(trip_id,driver_id,share_ratio,source_candidate_id,assignment_source,assigned_by)
 values(c.trip_id,p_driver_id,1,c.id,'manual',(select auth.uid()))
 on conflict(trip_id,driver_id) do update
 set source_candidate_id=excluded.source_candidate_id,assignment_source='manual',
     assigned_by=excluded.assigned_by,assigned_at=now();
 update public.trip_driver_candidates
 set candidate_status='confirmed',driver_id=p_driver_id,reviewed_by=(select auth.uid()),reviewed_at=now(),
     review_note=coalesce(review_note,'') || case when review_note is null then 'Админ гараар сонгож холбосон' else E'\nАдмин гараар сонгож холбосон' end,
     updated_at=now()
 where id=c.id;
 return p_driver_id;
end;
$$;
revoke all on function public.assign_unmatched_trip_driver(uuid,uuid) from public,anon;
grant execute on function public.assign_unmatched_trip_driver(uuid,uuid) to authenticated;

-- Keep the assignment history append-only for authenticated admins.
drop policy if exists trip_driver_assignment_audit_admins_manage on public.trip_driver_assignment_audit;
create policy trip_driver_assignment_audit_admins_read
  on public.trip_driver_assignment_audit for select to authenticated
  using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
create policy trip_driver_assignment_audit_admins_insert
  on public.trip_driver_assignment_audit for insert to authenticated
  with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
revoke update,delete,truncate,references,trigger on public.trip_driver_assignment_audit from authenticated;
grant select,insert on public.trip_driver_assignment_audit to authenticated;
