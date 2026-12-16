-- Account deletion (M7). The app first removes the user's stored files
-- through the Storage API (Supabase forbids deleting storage.objects rows in
-- SQL), then calls this. Deleting the auth user cascades to every table that
-- references it; tombstones carry no foreign key, so they are removed here.
--
-- SECURITY DEFINER is required: authenticated users cannot delete from
-- auth.users. The function only ever acts on auth.uid(), takes no arguments,
-- and is not callable by anon.

create function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- Refuse while files remain, so no object is left behind without an owner.
  if exists (
    select 1 from storage.objects
     where bucket_id = 'attachments'
       and (storage.foldername(name))[1] = uid::text
  ) then
    raise exception 'stored files remain' using errcode = 'P0001', hint = 'storage_not_empty';
  end if;

  delete from auth.users where id = uid;
  delete from public.sync_tombstones where user_id = uid;
end;
$$;

revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
