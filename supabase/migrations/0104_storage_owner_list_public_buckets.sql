-- The public buckets (post images, videos, attachments, profile photos) had
-- no SELECT policy on storage.objects. Public links don't need one, but
-- Storage's list() and remove() do, so they silently returned nothing:
-- "Delete my account" left the user's post media and profile photo online,
-- and a replaced profile photo was never removed. Owners may now see (and so
-- list and remove) the files in their own folder. Public viewing is unchanged.

create policy "owner can list own public files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('post-images', 'post-videos', 'post-attachments', 'profile-photos')
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );
