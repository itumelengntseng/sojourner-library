-- Hardening (L47), from Supabase's security check. Behaviour is unchanged.
-- 1. A fixed search_path on the seven helper functions that had none, so a
--    caller's search_path can never point their unqualified names elsewhere.
alter function public.normalize_invite_code(text) set search_path = public;
alter function public.hash_invite_code(text) set search_path = public;
alter function public.loan_period_interval(text) set search_path = public;
alter function public._is_api_role() set search_path = public;
alter function public.loan_desk_borrow() set search_path = public;
alter function public.loan_desk_update() set search_path = public;
alter function public.return_expired_loans() set search_path = public;

-- 2. guard_reader_role() only ever runs as the readers table's trigger; nobody
--    needs to call it through the API. Triggers still fire without EXECUTE.
revoke execute on function public.guard_reader_role() from public, anon, authenticated;
