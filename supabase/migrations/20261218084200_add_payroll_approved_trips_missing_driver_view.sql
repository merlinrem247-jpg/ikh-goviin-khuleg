create or replace view public.payroll_approved_trips_missing_driver
with (security_invoker = true)
as
select
 t.id as trip_id,
 t.trip_code,
 t.vehicle_plate_snapshot,
 t.route_name,
 t.loading_at,
 t.unloading_at,
 t.accounting_period,
 t.owner_name_snapshot
from public.transport_trips t
where t.review_status='approved'
  and not exists(
    select 1
    from public.transport_trip_drivers td
    join public.fleet_drivers d on d.id=td.driver_id and d.active=true
    where td.trip_id=t.id
  );
grant select on public.payroll_approved_trips_missing_driver to authenticated;
comment on view public.payroll_approved_trips_missing_driver is
'Approved trips that cannot enter payroll because no active driver assignment exists.';
