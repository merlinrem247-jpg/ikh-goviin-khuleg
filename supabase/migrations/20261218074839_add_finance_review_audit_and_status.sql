alter table public.transport_trips
  add column if not exists review_status text not null default 'pending',
  add column if not exists review_note text;

alter table public.fuel_transactions
  add column if not exists review_note text;

alter table public.road_usage_records
  add column if not exists review_note text;

alter table public.financial_adjustments
  add column if not exists review_note text;

alter table public.transport_trips
  drop constraint if exists transport_trips_review_status_check;
alter table public.transport_trips
  add constraint transport_trips_review_status_check
  check (review_status in ('pending','approved','rejected'));

alter table public.fuel_transactions
  drop constraint if exists fuel_transactions_review_status_check;
alter table public.fuel_transactions
  add constraint fuel_transactions_review_status_check
  check (review_status in ('pending','approved','rejected'));

alter table public.road_usage_records
  drop constraint if exists road_usage_records_review_status_check;
alter table public.road_usage_records
  add constraint road_usage_records_review_status_check
  check (review_status in ('pending','approved','rejected'));

create table if not exists public.finance_review_audit (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('transport_trips','fuel_transactions','road_usage_records','financial_adjustments')),
  entity_id uuid not null,
  old_status text,
  new_status text not null,
  review_note text,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
alter table public.finance_review_audit enable row level security;
grant select, insert on public.finance_review_audit to authenticated;
drop policy if exists finance_review_audit_admins_read on public.finance_review_audit;
create policy finance_review_audit_admins_read
  on public.finance_review_audit for select to authenticated
  using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
drop policy if exists finance_review_audit_admins_insert on public.finance_review_audit;
create policy finance_review_audit_admins_insert
  on public.finance_review_audit for insert to authenticated
  with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'));
create index if not exists finance_review_audit_changed_at_idx
  on public.finance_review_audit(changed_at desc);
create index if not exists finance_review_audit_entity_idx
  on public.finance_review_audit(entity_type,entity_id,changed_at desc);

create or replace function public.log_finance_review_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  old_value text;
  new_value text;
  note_value text;
  entity_value uuid;
begin
  entity_value := (to_jsonb(new)->>'id')::uuid;

  if tg_table_name = 'financial_adjustments' then
    old_value := to_jsonb(old)->>'status';
    new_value := to_jsonb(new)->>'status';
  else
    old_value := to_jsonb(old)->>'review_status';
    new_value := to_jsonb(new)->>'review_status';
  end if;

  note_value := to_jsonb(new)->>'review_note';

  if old_value is distinct from new_value then
    insert into public.finance_review_audit(entity_type,entity_id,old_status,new_status,review_note,changed_by)
    values (tg_table_name,entity_value,old_value,new_value,note_value,(select auth.uid()));
  end if;
  return new;
end;
$$;
revoke all on function public.log_finance_review_change() from public, anon, authenticated;

drop trigger if exists audit_transport_trip_review on public.transport_trips;
create trigger audit_transport_trip_review
  after update of review_status on public.transport_trips
  for each row execute function public.log_finance_review_change();

drop trigger if exists audit_fuel_transaction_review on public.fuel_transactions;
create trigger audit_fuel_transaction_review
  after update of review_status on public.fuel_transactions
  for each row execute function public.log_finance_review_change();

drop trigger if exists audit_road_usage_review on public.road_usage_records;
create trigger audit_road_usage_review
  after update of review_status on public.road_usage_records
  for each row execute function public.log_finance_review_change();

drop trigger if exists audit_financial_adjustment_review on public.financial_adjustments;
create trigger audit_financial_adjustment_review
  after update of status on public.financial_adjustments
  for each row execute function public.log_finance_review_change();
