-- 0074 created these policies without `to authenticated`, so they also apply
-- to anon. is_community_member() is not executable by anon, so any anonymous
-- read of these tables fails with 401 (permission denied) instead of
-- returning no rows: the same failure that broke /api/health in 0090/0092.
-- The app only reads them signed in, so nothing is broken yet. `alter policy`
-- keeps each policy's using/with check unchanged.
alter policy "member or creator can read community" on public.communities to authenticated;
alter policy "member can read community roster" on public.community_members to authenticated;
alter policy "member can read community messages" on public.community_messages to authenticated;
alter policy "member can send community messages" on public.community_messages to authenticated;
