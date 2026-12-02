-- 0090 recreated these two SELECT policies without 0029's `to authenticated`,
-- so they also applied to anon. can_see_posts_of() is not executable by anon,
-- so anonymous reads of posts/comments failed with 401 (permission denied)
-- instead of returning no rows — this broke /api/health. Signed-in users were
-- unaffected.
alter policy "advocate can read own and connections' posts" on public.posts to authenticated;
alter policy "advocate can read comments on visible posts" on public.comments to authenticated;
