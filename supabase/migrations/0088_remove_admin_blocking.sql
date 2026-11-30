-- Remove platform-level (admin) blocking entirely. Advocate-to-advocate
-- blocking (`blocks`, 0016) stays.
--
-- Before: every connection request, follow, new conversation and message ran
-- is_blocked_by_admin() for both people, and any signed-in user could ask
-- whether someone was admin-blocked (0075 noted this). Both go away.
--
-- Anyone currently in blocked_users is unblocked by this.
--
-- admin_list_profiles is SECURITY DEFINER, which apply_migration declines in
-- this environment (docs/RULES.md): run the whole file in the Supabase SQL
-- editor.

-- The four social-graph rules, as in 0048 minus the is_blocked_by_admin lines.

alter policy "advocate can send connection request" on public.connections
  with check (
    (select auth.uid()) = requester_id
    and not exists (
      select 1 from public.blocks
      where (blocker_id = requester_id and blocked_id = addressee_id)
         or (blocker_id = addressee_id and blocked_id = requester_id)
    )
  );

alter policy "advocate can follow others" on public.follows
  with check (
    (select auth.uid()) = follower_id
    and not exists (
      select 1 from public.blocks
      where (blocker_id = follower_id and blocked_id = following_id)
         or (blocker_id = following_id and blocked_id = follower_id)
    )
  );

alter policy "advocate can start conversation with a connection" on public.conversations
  with check (
    (select auth.uid()) in (participant_one_id, participant_two_id)
    and exists (
      select 1 from public.connections
      where status = 'accepted'
        and least(requester_id, addressee_id) = least(participant_one_id, participant_two_id)
        and greatest(requester_id, addressee_id) = greatest(participant_one_id, participant_two_id)
    )
    and not exists (
      select 1 from public.blocks
      where (blocker_id = participant_one_id and blocked_id = participant_two_id)
         or (blocker_id = participant_two_id and blocked_id = participant_one_id)
    )
  );

alter policy "advocate can send messages in own conversations" on public.messages
  with check (
    (select auth.uid()) = sender_id
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (select auth.uid()) in (c.participant_one_id, c.participant_two_id)
    )
  );

-- Admin directory without the blocked columns (return type changes, so drop
-- and recreate). Same as 0065 otherwise; the admins exclusion is gone because
-- admins have no profile since 0087.
drop function public.admin_list_profiles(text);

create function public.admin_list_profiles(search text default null)
returns table (
  id uuid,
  full_name text,
  email text,
  city text,
  state text,
  profile_photo_url text,
  verification_status verification_status,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin((select auth.uid())) then
    raise exception 'Only admins can list profiles';
  end if;
  return query
    select p.id, p.full_name, p.email, p.city, p.state, p.profile_photo_url, p.verification_status,
           p.created_at
    from public.advocate_profiles p
    where (search is null or p.full_name ilike '%' || search || '%' or p.email ilike '%' || search || '%')
    order by p.created_at desc;
end;
$$;

revoke all on function public.admin_list_profiles(text) from public;
grant execute on function public.admin_list_profiles(text) to authenticated;

-- No CASCADE: if any rule still used these, the drop fails and nothing changes.
drop function public.admin_block_user(uuid, text);
drop function public.admin_unblock_user(uuid);
drop function public.is_blocked_by_admin(uuid);
drop table public.blocked_users;
