-- DPDP Act §8(7) / §12: erase personal data once its purpose is served or the
-- account is deleted. 0062 gave advocates INSERT and SELECT on their own
-- verification document but no DELETE, so account deletion (and replacing a
-- document on resubmission) could not remove the Bar Council ID photo.
create policy "advocate can delete own verification document"
  on storage.objects for delete
  using (bucket_id = 'verification-documents' and (select auth.uid())::text = (storage.foldername(name))[1]);
