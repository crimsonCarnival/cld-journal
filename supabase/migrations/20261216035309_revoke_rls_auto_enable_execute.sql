-- public.rls_auto_enable() was created by the dashboard's "auto-enable RLS"
-- option when the hosted project was set up; it is not part of this repo's
-- schema. It is the SECURITY DEFINER function behind the `ensure_rls` event
-- trigger, which turns on RLS for every new table in `public`. The trigger is
-- useful defence in depth and stays.
--
-- Postgres granted EXECUTE on it to PUBLIC, anon and authenticated, so the
-- security advisor flags it as reachable at /rest/v1/rpc/rls_auto_enable.
-- Calling an event-trigger function directly fails, so this is hygiene rather
-- than an open hole. Event triggers do not check EXECUTE when they fire, so
-- revoking it does not affect the trigger.
--
-- The function exists only where the dashboard created it (not in the local
-- stack), hence the guard.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
