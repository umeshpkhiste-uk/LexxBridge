-- Opening a notification clears it from the list, so advocates may delete
-- their own notifications.
create policy "advocate can delete own notifications"
  on public.notifications for delete to authenticated
  using ((select auth.uid()) = recipient_id);
