revoke all on table public.finance_review_audit from anon;
revoke update,delete,truncate,references,trigger on table public.finance_review_audit from authenticated;
grant select,insert on table public.finance_review_audit to authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
