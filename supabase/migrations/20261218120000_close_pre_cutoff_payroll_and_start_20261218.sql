-- Historical payroll cutover: previous entries are considered settled through 2026-12-17
-- based on the user's management statement. This is NOT bank-statement verification.

create table if not exists public.payroll_historical_cutoffs(
 id integer primary key default 1 check(id=1),
 settled_through date not null,
 closure_status text not null default 'settled_by_management_statement'
  check(closure_status in ('settled_by_management_statement','verified_with_bank_evidence')),
 scope text not null default 'all_drivers',
 source_reference text not null,
 note text not null,
 recorded_at timestamptz not null default now()
);
alter table public.payroll_historical_cutoffs enable row level security;
grant select on public.payroll_historical_cutoffs to authenticated;
drop policy if exists payroll_historical_cutoffs_admin_read on public.payroll_historical_cutoffs;
create policy payroll_historical_cutoffs_admin_read on public.payroll_historical_cutoffs
 for select to authenticated using(
  exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin')
);
insert into public.payroll_historical_cutoffs(id,settled_through,closure_status,scope,source_reference,note)
values(1,date '2026-12-17','settled_by_management_statement','all_drivers',
 '2026-12-18 · хэрэглэгчийн өгсөн удирдлагын мэдээлэл',
 '2026-12-17 хүртэлх өмнөх жолоочийн бүртгэлийг өмнө нь олгогдсон гэж түүхэн хаав. Банкны хуулгаар нэг бүрчлэн тулгасан гэсэн үг биш. Шинэ тооцоо 2026-12-18-наас эхэлнэ.')
on conflict(id) do update set settled_through=excluded.settled_through,
 closure_status=excluded.closure_status,scope=excluded.scope,
 source_reference=excluded.source_reference,note=excluded.note;

alter table public.payroll_periods add column if not exists period_start_date date;
alter table public.payroll_periods add column if not exists period_end_date date;
update public.payroll_periods set period_start_date=coalesce(period_start_date,period_month),
 period_end_date=coalesce(period_end_date,(period_month+interval '1 month - 1 day')::date);
alter table public.payroll_periods alter column period_start_date set not null;
alter table public.payroll_periods alter column period_end_date set not null;
alter table public.payroll_periods drop constraint if exists payroll_periods_date_range_check;
alter table public.payroll_periods add constraint payroll_periods_date_range_check
 check(period_start_date<=period_end_date and period_start_date>=period_month
 and period_end_date<(period_month+interval '1 month')::date);

insert into public.payroll_history_closures(period_month,closure_status,scope,note,source_reference)
values
(date '2026-10-01','settled_by_management_statement','all_drivers',
 '2026-12-17 хүртэлх өмнөх бүртгэлийг удирдлагын мэдээллээр олгогдсон гэж хаав. Дахин цалин/суутгал үүсгэхгүй. Банкны хуулгаар тулгасан гэсэн үг биш.',
 '2026-12-18 · түүхэн хаалт'),
(date '2026-11-01','settled_by_management_statement','all_drivers',
 '2026-12-17 хүртэлх өмнөх бүртгэлийг удирдлагын мэдээллээр олгогдсон гэж хаав. Дахин цалин/суутгал үүсгэхгүй. Банкны хуулгаар тулгасан гэсэн үг биш.',
 '2026-12-18 · түүхэн хаалт')
on conflict(period_month) do nothing;

update public.payroll_periods set status='locked',updated_at=now()
where period_month<date '2026-12-01' and status='draft';
update public.payroll_periods set period_start_date=date '2026-12-18',
 period_end_date=date '2026-12-31',updated_at=now()
where period_month=date '2026-12-01' and status='draft';

update public.payroll_deduction_lines set status='historical_settled',
 review_note=concat_ws(E'\n',nullif(review_note,''),'2026-12-17 хүртэлх хуучин эх бүртгэл. Хэрэглэгчийн мэдээллээр өмнөх тооцоо олгогдсон гэж түүхэн хаасан; дахин суутгахгүй.'),
 updated_at=now()
where status in ('needs_review','duplicate_review')
 and created_at<timestamptz '2026-12-18 23:59:59+08';

update public.payroll_source_exceptions set status='historical_reference',
 review_note=concat_ws(E'\n',review_note,'2026-12-17 хүртэлх өмнөх мэдээлэл тул түүхэн лавлагаанд хадгалав; шинэ цалингаас суутгахгүй.')
where status='needs_review';

create or replace function public.prepare_payroll_period(p_period_month date)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_period_id uuid;v_period_status text;v_cutoff date;v_start date;v_end date;
begin
 if not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin') then raise exception 'Admin эрх шаардлагатай'; end if;
 if p_period_month is null or p_period_month<>date_trunc('month',p_period_month)::date then raise exception 'Сарын эхний өдрийг сонгоно уу'; end if;
 select settled_through into v_cutoff from public.payroll_historical_cutoffs where id=1;
 if v_cutoff is null then raise exception 'Түүхэн хаалтын огноо тохируулаагүй байна'; end if;
 if p_period_month<date_trunc('month',v_cutoff+1)::date then raise exception '2026-12-17 хүртэлх өмнөх сарууд түүхэн хаалттай. 2026-12-18-наас эхэлсэн сар сонгоно уу'; end if;
 if exists(select 1 from public.payroll_history_closures h where h.period_month=p_period_month) then raise exception 'Энэ сар түүхэн хаалттай. Дахин цалин үүсгэхгүй'; end if;
 v_start:=greatest(p_period_month,v_cutoff+1);
 v_end:=(p_period_month+interval '1 month - 1 day')::date;
 insert into public.payroll_periods(period_month,period_start_date,period_end_date,status,currency,created_by)
 values(p_period_month,v_start,v_end,'draft','MNT',(select auth.uid())) on conflict(period_month) do nothing;
 select id,status into v_period_id,v_period_status from public.payroll_periods where period_month=p_period_month for update;
 if v_period_status<>'draft' then raise exception 'Энэ сарын цалин ноорог төлөвтэй биш байна'; end if;
 update public.payroll_periods set period_start_date=v_start,period_end_date=v_end,updated_at=now() where id=v_period_id;
 return v_period_id;
end;
$$;
revoke all on function public.prepare_payroll_period(date) from public,anon;
grant execute on function public.prepare_payroll_period(date) to authenticated;
