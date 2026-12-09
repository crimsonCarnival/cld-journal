-- Private bucket for entry attachments. Object names are
-- "<user_id>/<attachment_id>/<filename>"; RLS checks the first path segment.
-- Reads go through authenticated requests or short-lived signed URLs; the
-- bucket is never public.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'attachments',
  'attachments',
  false,
  26214400, -- 25 MiB; enforced again client-side before upload (milestone 5)
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif',
    'application/pdf', 'text/plain', 'text/markdown'
  ]
)
on conflict (id) do nothing;

-- Upsert needs INSERT + SELECT + UPDATE; all four are scoped to the owner's folder.
create policy "attachments: owner can read"
  on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "attachments: owner can upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "attachments: owner can update"
  on storage.objects for update to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "attachments: owner can delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
