-- A phone's push token can only belong to whoever is signed in on it now.
-- The app upserted push_tokens directly, but RLS lets only a row's owner
-- update it: once a token was still held by a previous account on the same
-- phone (signed out without removing it, e.g. from the lock screen), the new
-- account's upsert failed silently, so it never got pushes there while the
-- previous account's alerts kept arriving on that phone. This moves the
-- token to the caller. Taking over a token only redirects the caller's own
-- notifications to that device; nothing of the previous owner's is exposed.
create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in';
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[^]]+\]$' then
    raise exception 'Invalid push token';
  end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, (select auth.uid()), p_platform, now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;
