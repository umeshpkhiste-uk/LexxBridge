-- Retry push notifications that failed to send.
--
-- send-push claims a notification by setting pushed_at, and since this
-- change releases the claim (pushed_at back to null) when Expo's push
-- service fails. This job re-sends those every 2 minutes. send-push only
-- accepts notifications under 5 minutes old, so each failure gets about two
-- retries; after that it stays unpushed. The in-app notification itself is
-- never lost, only the phone alert.
--
-- Dead-letter list (pushes that never went out), for inspection:
--   select n.id, n.type, n.created_at from public.notifications n
--   where n.pushed_at is null and n.created_at < now() - interval '5 minutes'
--     and exists (select 1 from public.push_tokens t where t.user_id = n.recipient_id)
--   order by n.created_at desc;
--
-- No SECURITY DEFINER: cron runs jobs as the owner (postgres), which can
-- read the Vault secret the same way trg_push_notification does (0054).

create index if not exists notifications_unpushed_idx
  on public.notifications (created_at) where pushed_at is null;

select cron.schedule(
  'retry-failed-pushes',
  '*/2 * * * *',
  $$
  select net.http_post(
    url := 'https://ujrosfflqevkytburevc.supabase.co/functions/v1/send-push',
    body := jsonb_build_object('notification_id', n.id),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-internal-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'internal_function_secret')
    )
  )
  from public.notifications n
  where n.pushed_at is null
    and n.created_at between now() - interval '5 minutes' and now() - interval '1 minute'
    and exists (select 1 from public.push_tokens t where t.user_id = n.recipient_id)
  limit 50;
  $$
);
