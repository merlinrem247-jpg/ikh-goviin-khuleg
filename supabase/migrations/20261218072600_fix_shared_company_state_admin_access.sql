-- The shared state row is keyed by the fixed id 'main'. Only admins may read or change it.
drop policy if exists "Users can insert their own company state" on public.company_app_state;
drop policy if exists "Users can read their own company state" on public.company_app_state;
drop policy if exists "Users can update their own company state" on public.company_app_state;
drop policy if exists "Admins can manage shared company state" on public.company_app_state;

create policy "Admins can manage shared company state"
on public.company_app_state
for all
to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  )
)
with check (
  id = 'main'
  and updated_by = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  )
);

grant select, insert, update, delete on public.company_app_state to authenticated;
